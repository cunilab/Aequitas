//! Chart of accounts, contacts, monthly periods and ledger settings under `/api/companies/:company`,
//! and the way in to the journal and report routes.
//!
//! Each request authenticates once (session, role, subscription), runs at most one guarded write
//! batch (`aequitas_store::batch`) and reads the record back. The company always comes from the
//! session: the URL company is only a hint and a body that names a company is rejected.

use crate::http::{
    actor_stmt, all, company_status_stmt, error, field, new_id, now_iso, past_due_stmt,
    settle_actor, subscription_allows, token_hash,
};
use aequitas_core::access::{
    CompanyAction, CustomerRole, Permission, has_permission, parse_customer_role, role_names_with,
};
use aequitas_core::routes::{BooksRoute, Resource, Verb};
use aequitas_core::{
    accounts as account_rules, closing, contacts as contact_rules, journal as journal_rules, ledger,
};
use aequitas_store::batch::{self, Actor, Param, Stmt};
use aequitas_store::{
    accounts, closing as periods, contacts, journal as journals, ledger as settings,
};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use wasm_bindgen::JsValue;
use worker::{D1Database, Env, Request, Response, Result};

pub(crate) struct Session {
    pub(crate) session_id: String,
    pub(crate) membership_id: String,
    pub(crate) identity_id: String,
    pub(crate) roles: Vec<CustomerRole>,
}

pub(crate) enum Denied {
    SignedOut(&'static str),
    NotFound,
    Forbidden,
}

pub(crate) fn denied(reason: Denied) -> Result<Response> {
    match reason {
        Denied::SignedOut(code) => error(401, code),
        Denied::NotFound => error(404, "not_found"),
        Denied::Forbidden => error(403, "forbidden"),
    }
}

/// The signed-in member of this company, allowed `permission` under the subscription. The session, the
/// member's roles, the company's status and its past-due event are read in one D1 call, together with
/// `reads` (what the request itself needs, answered in the same snapshot, in the order given). Those are
/// read even for a caller who is then refused: the answer is only used for one who is allowed.
pub(crate) async fn authorize(
    req: &Request,
    db: &D1Database,
    company_id: &str,
    permission: Permission,
    action: CompanyAction,
    reads: Vec<Stmt>,
) -> Result<std::result::Result<(Session, Vec<Vec<Value>>), Denied>> {
    let Some(hash) = token_hash(req).await? else {
        return Ok(Err(Denied::SignedOut("signed_out")));
    };
    let mut statements = vec![
        actor_stmt(&hash),
        batch::stmt(
            "SELECT r.role AS role
             FROM sessions s
             JOIN session_contexts c ON c.session_id = s.id AND c.active = 1 AND c.revoked_at IS NULL
             JOIN membership_roles r ON r.company_id = c.company_id AND r.membership_id = c.membership_id AND r.status = 'active'
             WHERE s.token_hash = ?1",
            vec![hash.as_str().into()],
        ),
        company_status_stmt(company_id),
        past_due_stmt(company_id),
    ];
    statements.extend(reads);
    let mut sets = read_batch(db, statements).await?;
    let reads = sets.split_off(4);
    let past_due = sets.pop().and_then(|mut rows| rows.pop());
    let company = sets.pop().and_then(|mut rows| rows.pop());
    let roles = sets.pop().unwrap_or_default();
    let actor = sets.pop().and_then(|mut rows| rows.pop());
    let Some(actor) = settle_actor(db, actor).await? else {
        return Ok(Err(Denied::SignedOut("signed_out")));
    };
    match field(&actor, "status").as_deref() {
        Some("active") => {}
        Some("replaced") => return Ok(Err(Denied::SignedOut("other_device"))),
        _ => return Ok(Err(Denied::SignedOut("signed_out"))),
    }
    // Operators and support contexts hold no membership here, so they are "not found" too.
    if field(&actor, "company_id").as_deref() != Some(company_id)
        || field(&actor, "kind").as_deref() != Some("customer")
    {
        return Ok(Err(Denied::NotFound));
    }
    let roles: Vec<CustomerRole> = roles
        .iter()
        .filter_map(|row| field(row, "role"))
        .filter_map(|name| parse_customer_role(&name))
        .collect();
    if !has_permission(&roles, permission)
        || !subscription_allows(company.as_ref(), past_due.as_ref(), action)
    {
        return Ok(Err(Denied::Forbidden));
    }
    Ok(Ok((
        Session {
            session_id: field(&actor, "session_id").unwrap_or_default(),
            membership_id: field(&actor, "membership_id").unwrap_or_default(),
            identity_id: field(&actor, "identity_id").unwrap_or_default(),
            roles,
        },
        reads,
    )))
}

fn js(param: &Param) -> JsValue {
    match param {
        Param::Text(text) => JsValue::from_str(text),
        // A JS number holds an integer exactly only up to 2^53. Beyond that the value goes as decimal
        // text and SQL turns it back with CAST(? AS INTEGER): no i64 is ever rounded through a float.
        Param::Int(number) if number.unsigned_abs() <= (1 << 53) => {
            JsValue::from_f64(*number as f64)
        }
        Param::Int(number) => JsValue::from_str(&number.to_string()),
        Param::Null => JsValue::NULL,
    }
}

pub(crate) fn prepare(db: &D1Database, stmt: &Stmt) -> Result<worker::D1PreparedStatement> {
    let binds: Vec<JsValue> = stmt.params.iter().map(js).collect();
    db.prepare(&stmt.sql).bind(&binds)
}

pub(crate) async fn read(db: &D1Database, stmt: &Stmt) -> Result<Vec<Value>> {
    let binds: Vec<JsValue> = stmt.params.iter().map(js).collect();
    all(db, &stmt.sql, &binds).await
}

/// Several reads in one D1 call. D1 runs a batch as one transaction, so the results are one snapshot:
/// a header and its lines (or a receipt and its entry) never come from different moments.
pub(crate) async fn read_batch(db: &D1Database, statements: Vec<Stmt>) -> Result<Vec<Vec<Value>>> {
    let prepared = statements
        .iter()
        .map(|stmt| prepare(db, stmt))
        .collect::<Result<Vec<_>>>()?;
    db.batch(prepared)
        .await?
        .into_iter()
        .map(|result| result.results::<Value>())
        .collect()
}

enum Outcome {
    Written,
    NothingWritten,
    Duplicate(&'static str),
    /// A value the database refuses for this record.
    Invalid(&'static str),
}

/// Run the guarded batch. `NothingWritten` means the first statement changed no row.
async fn commit(db: &D1Database, statements: Vec<Stmt>) -> Result<Outcome> {
    let prepared = statements
        .iter()
        .map(|stmt| prepare(db, stmt))
        .collect::<Result<Vec<_>>>()?;
    match db.batch(prepared).await {
        Ok(results) => {
            let changed = results
                .first()
                .and_then(|result| result.meta().ok().flatten())
                .and_then(|meta| meta.changes)
                .unwrap_or(0);
            Ok(if changed == 1 {
                Outcome::Written
            } else {
                Outcome::NothingWritten
            })
        }
        Err(failure) => {
            let text = failure.to_string();
            if text.contains("accounts.company_id, accounts.code") {
                Ok(Outcome::Duplicate("code_taken"))
            } else if text.contains("periods.company_id, periods.period_year") {
                Ok(Outcome::Duplicate("period_exists"))
            } else if text.contains("used by a posted journal") {
                Ok(Outcome::Duplicate("account_in_use"))
            } else if text.contains("accounts_statement_line") {
                Ok(Outcome::Invalid("invalid_statement_line"))
            } else {
                Err(failure)
            }
        }
    }
}

/// Parsed with serde_json so `deny_unknown_fields` holds: a body that names a company, or a field
/// that cannot change, is refused.
pub(crate) async fn body<T: DeserializeOwned>(req: &mut Request) -> Option<T> {
    serde_json::from_str(&req.text().await.ok()?).ok()
}

pub(crate) fn query(req: &Request, name: &str) -> Option<String> {
    req.url()
        .ok()?
        .query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}

/// A journal rule that failed on well-formed JSON: 422, not 400.
pub(crate) fn invalid_unprocessable(rule: ledger::Invalid) -> Result<Response> {
    error(422, rule.0)
}

/// Run a batch of guards and writes. `Ok(row)` is the first row the last statement (a SELECT)
/// returned; `Err(text)` is the database's refusal, which names the guard that failed.
pub(crate) async fn send(
    db: &D1Database,
    statements: Vec<Stmt>,
) -> Result<std::result::Result<Option<Value>, String>> {
    let prepared = statements
        .iter()
        .map(|stmt| prepare(db, stmt))
        .collect::<Result<Vec<_>>>()?;
    match db.batch(prepared).await {
        Ok(results) => Ok(Ok(match results.last() {
            Some(last) => last.results::<Value>()?.into_iter().next(),
            None => None,
        })),
        Err(failure) => Ok(Err(failure.to_string())),
    }
}

pub(crate) fn invalid(rule: ledger::Invalid) -> Result<Response> {
    error(400, rule.0)
}

pub(crate) fn item(row: Option<Value>) -> Result<Response> {
    match row {
        Some(row) => Response::from_json(&json!({ "item": row })),
        None => error(404, "not_found"),
    }
}

/// An account row stores the chosen statement line, NULL for the default: the API always answers the
/// line the account is on. Any other row is returned as it is.
pub(crate) fn with_line(mut row: Value) -> Value {
    if row.get("statement_line").is_some() {
        let line = account_rules::Kind::parse(&text_of(&row, "kind"))
            .zip(account_rules::Control::parse(&text_of(
                &row,
                "control_subledger",
            )))
            .and_then(|(kind, control)| {
                let stored = field(&row, "statement_line");
                account_rules::effective_line(
                    stored.as_deref(),
                    &text_of(&row, "id"),
                    kind,
                    control,
                )
            });
        row["statement_line"] = json!(line);
    }
    row
}

/// `limit + 1` rows were read: the extra row only says there is another page.
pub(crate) fn page(mut rows: Vec<Value>, limit: usize) -> (Vec<Value>, bool) {
    let more = rows.len() > limit;
    rows.truncate(limit);
    (rows, more)
}

pub(crate) fn text_of(row: &Value, name: &str) -> String {
    field(row, name).unwrap_or_default()
}

pub async fn handle(
    req: &mut Request,
    env: &Env,
    company_id: &str,
    route: BooksRoute,
) -> Result<Response> {
    let db = env.d1("DB")?;
    if matches!(
        route.resource,
        Resource::TrialBalance | Resource::Ledger | Resource::Statements
    ) {
        return crate::reporting::handle(req, &db, company_id, route.resource).await;
    }
    // The notes of a range: read and save here, their history below like any record's.
    if route.resource == Resource::StatementNotes && route.verb != Verb::History {
        let id = route.id.unwrap_or_default();
        return crate::reporting::notes::handle(req, &db, company_id, &id, route.verb).await;
    }
    if route.resource == Resource::Opening {
        return crate::journals::openings(req, &db, company_id).await;
    }
    let permission = ledger::route_permission(&route);
    let reading = matches!(route.verb, Verb::List | Verb::Get | Verb::History);
    let action = if reading {
        CompanyAction::BooksRead
    } else {
        CompanyAction::Write
    };
    if route.resource == Resource::Journal && route.verb != Verb::History {
        return crate::journals::handle(req, &db, company_id, route, permission, action).await;
    }
    let session = match authorize(req, &db, company_id, permission, action, Vec::new()).await? {
        Ok((session, _)) => session,
        Err(reason) => return denied(reason),
    };
    let ctx = Ctx {
        db: &db,
        company_id,
        role_names: role_names_with(permission),
        now: now_iso(),
        session,
    };
    let id = route.id.clone().unwrap_or_default();
    match (route.resource, route.verb) {
        (Resource::Account, Verb::List) => ctx.list_accounts(req).await,
        (Resource::Account, Verb::Get) => {
            let row = read(&db, &accounts::get(company_id, &id)).await?.pop();
            item(row.map(with_line))
        }
        (Resource::Account, Verb::History) => {
            ctx.history(
                req,
                |before, limit| accounts::history_page(company_id, &id, before, limit),
                limit(req),
            )
            .await
        }
        (Resource::Account, Verb::Create) => ctx.create_account(req).await,
        (Resource::Account, Verb::Update) => ctx.edit_account(req, &id).await,
        (Resource::Account, Verb::Archive) => ctx.archive_account(req, &id, true).await,
        (Resource::Account, Verb::Reactivate) => ctx.archive_account(req, &id, false).await,
        (Resource::Contact, Verb::List) => ctx.list_contacts(req).await,
        (Resource::Contact, Verb::Get) => {
            item(read(&db, &contacts::get(company_id, &id)).await?.pop())
        }
        (Resource::Contact, Verb::History) => {
            ctx.history(
                req,
                |before, limit| contacts::history_page(company_id, &id, before, limit),
                limit(req),
            )
            .await
        }
        (Resource::Contact, Verb::Create) => ctx.create_contact(req).await,
        (Resource::Contact, Verb::Update) => ctx.edit_contact(req, &id).await,
        (Resource::Contact, Verb::Archive) => ctx.archive_contact(req, &id, true).await,
        (Resource::Contact, Verb::Reactivate) => ctx.archive_contact(req, &id, false).await,
        (Resource::Period, Verb::List) => ctx.list_periods(req).await,
        (Resource::Period, Verb::History) => match closing::parse_period(&id) {
            Ok((year, month)) => {
                ctx.history(
                    req,
                    |before, limit| periods::history_page(company_id, year, month, before, limit),
                    limit(req),
                )
                .await
            }
            Err(rule) => invalid(rule),
        },
        (Resource::Period, Verb::Create) => ctx.create_period(req).await,
        (Resource::Period, Verb::Lock) => ctx.lock_period(req, &id, true).await,
        (Resource::Period, Verb::Reopen) => ctx.lock_period(req, &id, false).await,
        (Resource::Settings, Verb::Get) => ctx.get_settings().await,
        (Resource::Settings, Verb::History) => {
            ctx.history(
                req,
                |before, limit| settings::history_page(company_id, before, limit),
                limit(req),
            )
            .await
        }
        (Resource::Settings, Verb::Update) => ctx.set_solo(req).await,
        (Resource::Settings, Verb::Emkm) => ctx.set_emkm(req).await,
        (Resource::StatementNotes, Verb::History) => match crate::reporting::notes::months(&id) {
            Ok(months) => {
                ctx.history(
                    req,
                    |before, limit| {
                        aequitas_store::reporting::notes::history_page(
                            company_id, months, before, limit,
                        )
                    },
                    limit(req),
                )
                .await
            }
            Err((status, code)) => error(status, code),
        },
        (Resource::Journal, Verb::History) => {
            ctx.history(
                req,
                |before, limit| journals::history_page(company_id, &id, before, limit),
                limit(req),
            )
            .await
        }
        _ => error(404, "not_found"),
    }
}

pub(crate) fn limit(req: &Request) -> usize {
    ledger::page_limit(query(req, "limit").as_deref())
}

pub(crate) fn before(req: &Request) -> Option<i64> {
    query(req, "before").and_then(|value| aequitas_core::journal::amount(&value).ok())
}

pub(crate) struct Ctx<'a> {
    pub(crate) db: &'a D1Database,
    pub(crate) company_id: &'a str,
    pub(crate) role_names: Vec<&'static str>,
    pub(crate) now: String,
    pub(crate) session: Session,
}

/// The row version a string of digits names.
pub(crate) fn version_text(raw: &str) -> Option<i64> {
    aequitas_core::journal::amount(raw).ok()
}

/// A row version as a JSON string of digits (never a JSON number, which a client may round).
pub(crate) fn version<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> std::result::Result<i64, D::Error> {
    let text = String::deserialize(deserializer)?;
    aequitas_core::journal::amount(&text).map_err(|rule| serde::de::Error::custom(rule.0))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewAccountBody {
    code: String,
    name: String,
    kind: String,
    control: Option<String>,
    parent_id: Option<String>,
    statement_line: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EditAccountBody {
    code: String,
    name: String,
    /// Left out: unchanged. `null`: the default line.
    #[serde(default, deserialize_with = "present")]
    statement_line: Option<Option<String>>,
    #[serde(deserialize_with = "version")]
    expected_version: i64,
    reason: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StatusBody {
    #[serde(deserialize_with = "version")]
    expected_version: i64,
    reason: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewContactBody {
    name: String,
    kind: String,
    address: Option<String>,
    email: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EditContactBody {
    name: String,
    kind: String,
    address: Option<String>,
    email: Option<String>,
    #[serde(deserialize_with = "version")]
    expected_version: i64,
    reason: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewPeriodBody {
    year: i64,
    month: i64,
}

/// Tells a field sent as `null` from one left out.
fn present<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> std::result::Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(deserializer).map(Some)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EmkmBody {
    /// Required, since `null` withdraws.
    #[serde(deserialize_with = "Option::deserialize")]
    emkm_from: Option<String>,
    #[serde(deserialize_with = "version")]
    expected_version: i64,
    reason: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SoloBody {
    solo_override: bool,
    #[serde(deserialize_with = "version")]
    expected_version: i64,
    reason: String,
}

fn optional_reason(value: Option<&str>) -> std::result::Result<Option<String>, ledger::Invalid> {
    match value.map(str::trim) {
        None | Some("") => Ok(None),
        Some(reason) => ledger::reason(reason).map(Some),
    }
}

impl Ctx<'_> {
    pub(crate) fn actor(&self) -> Actor<'_> {
        Actor {
            company_id: self.company_id,
            session_id: &self.session.session_id,
            membership_id: &self.session.membership_id,
            identity_id: &self.session.identity_id,
            now: &self.now,
            roles: &self.role_names,
        }
    }

    /// After a batch that wrote nothing: say why. The guard says whether the permission, session or
    /// subscription was lost (403); otherwise the record is missing (404) or its version moved (409).
    async fn why_nothing(&self, lookup: Stmt, taken: &str) -> Result<Response> {
        let guard = read(self.db, &batch::guard_check(&self.actor())).await?;
        if guard
            .first()
            .and_then(|row| row.get("ok"))
            .and_then(Value::as_i64)
            != Some(1)
        {
            return error(403, "forbidden");
        }
        if read(self.db, &lookup).await?.is_empty() {
            return error(404, "not_found");
        }
        error(409, taken)
    }

    async fn saved(&self, outcome: Outcome, lookup: Stmt, status: u16) -> Result<Response> {
        match outcome {
            Outcome::Written => {
                let row = read(self.db, &lookup).await?.pop();
                Ok(item(row.map(with_line))?.with_status(status))
            }
            Outcome::Duplicate(code) => error(409, code),
            Outcome::Invalid(code) => error(400, code),
            Outcome::NothingWritten => self.why_nothing(lookup, "conflict").await,
        }
    }

    /// One page of a record's revisions. `page_of(before, limit)` builds the page statement. A page with
    /// nothing on it means the record is not here, unless a cursor was sent: then the first revision is read
    /// to tell a record whose history ends from one that does not exist (or is another company's).
    pub(crate) async fn history(
        &self,
        req: &Request,
        page_of: impl Fn(Option<i64>, usize) -> Stmt,
        limit: usize,
    ) -> Result<Response> {
        // A cursor that is not a digit string that fits i64 is a bad request, not "the first page".
        if query(req, "before").is_some() && before(req).is_none() {
            return error(400, "invalid_request");
        }
        let (rows, more) = page(read(self.db, &page_of(before(req), limit)).await?, limit);
        if rows.is_empty()
            && (before(req).is_none() || read(self.db, &page_of(None, 1)).await?.is_empty())
        {
            return error(404, "not_found");
        }
        let next = if more {
            rows.last().and_then(|row| row.get("version").cloned())
        } else {
            None
        };
        let items: Vec<Value> = rows
            .into_iter()
            .map(|mut row| {
                let snapshot = field(&row, "snapshot")
                    .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
                row["snapshot"] = snapshot.unwrap_or(Value::Null);
                row
            })
            .collect();
        Response::from_json(&json!({ "items": items, "next_before": next }))
    }

    async fn list_accounts(&self, req: &Request) -> Result<Response> {
        let limit = limit(req);
        let after = query(req, "after");
        let rows = read(
            self.db,
            &accounts::list(self.company_id, after.as_deref(), limit),
        )
        .await?;
        let (items, more) = page(rows.into_iter().map(with_line).collect(), limit);
        let next = if more {
            items.last().map(|row| text_of(row, "code"))
        } else {
            None
        };
        Response::from_json(&json!({ "items": items, "next": next }))
    }

    async fn create_account(&self, req: &mut Request) -> Result<Response> {
        let Some(input) = body::<NewAccountBody>(req).await else {
            return error(400, "invalid_request");
        };
        let parent = match input.parent_id.as_deref() {
            None => None,
            Some(parent_id) => {
                let Some(row) = read(self.db, &accounts::get(self.company_id, parent_id))
                    .await?
                    .pop()
                else {
                    return error(404, "not_found");
                };
                let kind = account_rules::Kind::parse(&text_of(&row, "kind"));
                kind.map(|kind| account_rules::ParentInfo {
                    kind,
                    active: text_of(&row, "status") == "active",
                })
            }
        };
        if input.parent_id.is_some() && parent.is_none() {
            return error(404, "not_found");
        }
        let mut new = match account_rules::new_account(
            &input.code,
            &input.name,
            &input.kind,
            input.control.as_deref(),
            parent,
        ) {
            Ok(new) => new,
            Err(rule) => return invalid(rule),
        };
        if let Some(line) = input.statement_line.as_deref() {
            new.statement_line = match account_rules::statement_line(line, new.kind) {
                Ok(line) => Some(line),
                Err(rule) => return invalid(rule),
            };
        }
        let id = new_id().await?;
        let ids = accounts::Ids {
            id: &id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(
            self.db,
            accounts::insert(&self.actor(), &ids, &new, input.parent_id.as_deref()),
        )
        .await?;
        self.saved(outcome, accounts::get(self.company_id, &id), 201)
            .await
    }

    async fn edit_account(&self, req: &mut Request, id: &str) -> Result<Response> {
        let Some(input) = body::<EditAccountBody>(req).await else {
            return error(400, "invalid_request");
        };
        let (code, name, reason) = match (
            account_rules::code(&input.code),
            account_rules::name(&input.name),
            optional_reason(input.reason.as_deref()),
        ) {
            (Ok(code), Ok(name), Ok(reason)) => (code, name, reason),
            (Err(rule), _, _) | (_, Err(rule), _) | (_, _, Err(rule)) => return invalid(rule),
        };
        let ids = accounts::Ids {
            id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(
            self.db,
            accounts::edit(
                &self.actor(),
                &ids,
                &code,
                &name,
                input.statement_line.as_ref().map(Option::as_deref),
                input.expected_version,
                reason.as_deref(),
            ),
        )
        .await?;
        self.saved(outcome, accounts::get(self.company_id, id), 200)
            .await
    }

    async fn archive_account(
        &self,
        req: &mut Request,
        id: &str,
        archive: bool,
    ) -> Result<Response> {
        let Some(input) = body::<StatusBody>(req).await else {
            return error(400, "invalid_request");
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let ids = accounts::Ids {
            id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(
            self.db,
            accounts::set_archived(
                &self.actor(),
                &ids,
                archive,
                input.expected_version,
                &reason,
            ),
        )
        .await?;
        self.saved(outcome, accounts::get(self.company_id, id), 200)
            .await
    }

    async fn list_contacts(&self, req: &Request) -> Result<Response> {
        let limit = limit(req);
        let after = query(req, "after_name").zip(query(req, "after_id"));
        let after = after
            .as_ref()
            .map(|(name, id)| (name.as_str(), id.as_str()));
        let search = match ledger::text(
            &query(req, "q").unwrap_or_default(),
            0,
            120,
            "invalid_request",
        ) {
            Ok(search) => search,
            Err(rule) => return invalid(rule),
        };
        let rows = read(
            self.db,
            &contacts::list(self.company_id, after, &search, limit),
        )
        .await?;
        let (items, more) = page(rows, limit);
        let next = if more {
            items
                .last()
                .map(|row| json!({ "name": text_of(row, "name"), "id": text_of(row, "id") }))
        } else {
            None
        };
        Response::from_json(&json!({ "items": items, "next": next }))
    }

    async fn create_contact(&self, req: &mut Request) -> Result<Response> {
        let Some(input) = body::<NewContactBody>(req).await else {
            return error(400, "invalid_request");
        };
        let fields = match contact_rules::validate(
            &input.name,
            &input.kind,
            input.address.as_deref(),
            input.email.as_deref(),
        ) {
            Ok(fields) => fields,
            Err(rule) => return invalid(rule),
        };
        let id = new_id().await?;
        let ids = contacts::Ids {
            id: &id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(self.db, contacts::insert(&self.actor(), &ids, &fields)).await?;
        self.saved(outcome, contacts::get(self.company_id, &id), 201)
            .await
    }

    async fn edit_contact(&self, req: &mut Request, id: &str) -> Result<Response> {
        let Some(input) = body::<EditContactBody>(req).await else {
            return error(400, "invalid_request");
        };
        let fields = match contact_rules::validate(
            &input.name,
            &input.kind,
            input.address.as_deref(),
            input.email.as_deref(),
        ) {
            Ok(fields) => fields,
            Err(rule) => return invalid(rule),
        };
        let reason = match optional_reason(input.reason.as_deref()) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let ids = contacts::Ids {
            id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(
            self.db,
            contacts::edit(
                &self.actor(),
                &ids,
                &fields,
                input.expected_version,
                reason.as_deref(),
            ),
        )
        .await?;
        self.saved(outcome, contacts::get(self.company_id, id), 200)
            .await
    }

    async fn archive_contact(
        &self,
        req: &mut Request,
        id: &str,
        archive: bool,
    ) -> Result<Response> {
        let Some(input) = body::<StatusBody>(req).await else {
            return error(400, "invalid_request");
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let ids = contacts::Ids {
            id,
            audit_id: &new_id().await?,
        };
        let outcome = commit(
            self.db,
            contacts::set_archived(
                &self.actor(),
                &ids,
                archive,
                input.expected_version,
                &reason,
            ),
        )
        .await?;
        self.saved(outcome, contacts::get(self.company_id, id), 200)
            .await
    }

    async fn list_periods(&self, req: &Request) -> Result<Response> {
        let limit = limit(req);
        let after = match query(req, "after") {
            None => None,
            Some(raw) => match closing::parse_period(&raw) {
                Ok(found) => Some(found),
                Err(rule) => return invalid(rule),
            },
        };
        let rows = read(self.db, &periods::list(self.company_id, after, limit)).await?;
        let (items, more) = page(rows, limit);
        let next = if more {
            items.last().map(|row| text_of(row, "id"))
        } else {
            None
        };
        Response::from_json(&json!({ "items": items, "next": next }))
    }

    async fn create_period(&self, req: &mut Request) -> Result<Response> {
        let Some(input) = body::<NewPeriodBody>(req).await else {
            return error(400, "invalid_request");
        };
        let Ok(year) = i32::try_from(input.year) else {
            return error(400, "invalid_period");
        };
        let (year, month) = match closing::period(year, input.month) {
            Ok(found) => found,
            Err(rule) => return invalid(rule),
        };
        let period_id = closing::period_id(year, month);
        let ids = periods::Ids {
            audit_id: &new_id().await?,
            period_id: &period_id,
        };
        let outcome = commit(self.db, periods::insert(&self.actor(), &ids, year, month)).await?;
        let lookup = periods::get(self.company_id, year, month);
        // A month that already has a row (a first journal opens it) is skipped by the database: say so.
        if matches!(outcome, Outcome::NothingWritten) {
            return self.why_nothing(lookup, "period_exists").await;
        }
        self.saved(outcome, lookup, 201).await
    }

    async fn lock_period(&self, req: &mut Request, id: &str, lock: bool) -> Result<Response> {
        let (year, month) = match closing::parse_period(id) {
            Ok(found) => found,
            Err(rule) => return invalid(rule),
        };
        let Some(input) = body::<StatusBody>(req).await else {
            return error(400, "invalid_request");
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let ids = periods::Ids {
            audit_id: &new_id().await?,
            period_id: id,
        };
        let outcome = commit(
            self.db,
            periods::set_locked(
                &self.actor(),
                &ids,
                year,
                month,
                lock,
                input.expected_version,
                &reason,
            ),
        )
        .await?;
        self.saved(outcome, periods::get(self.company_id, year, month), 200)
            .await
    }

    async fn get_settings(&self) -> Result<Response> {
        item(
            read(self.db, &settings::get(self.company_id))
                .await?
                .pop()
                .map(flag),
        )
    }

    async fn set_solo(&self, req: &mut Request) -> Result<Response> {
        let Some(input) = body::<SoloBody>(req).await else {
            return error(400, "invalid_request");
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let audit_id = new_id().await?;
        let outcome = commit(
            self.db,
            settings::set_solo(
                &self.actor(),
                &audit_id,
                input.solo_override,
                input.expected_version,
                &reason,
            ),
        )
        .await?;
        self.settings_saved(outcome).await
    }

    async fn set_emkm(&self, req: &mut Request) -> Result<Response> {
        let Some(input) = body::<EmkmBody>(req).await else {
            return error(400, "invalid_request");
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid(rule),
        };
        let from = input.emkm_from.as_deref();
        if from.is_some_and(|from| !journal_rules::civil_date(from).is_ok_and(|day| day.2 == 1)) {
            return error(400, "invalid_date");
        }
        let audit_id = new_id().await?;
        let outcome = commit(
            self.db,
            settings::set_emkm(
                &self.actor(),
                &audit_id,
                from,
                input.expected_version,
                &reason,
            ),
        )
        .await?;
        self.settings_saved(outcome).await
    }

    async fn settings_saved(&self, outcome: Outcome) -> Result<Response> {
        match outcome {
            Outcome::Written => item(
                read(self.db, &settings::get(self.company_id))
                    .await?
                    .pop()
                    .map(flag),
            ),
            Outcome::Duplicate(code) => error(409, code),
            Outcome::Invalid(code) => error(400, code),
            Outcome::NothingWritten => {
                self.why_nothing(settings::get(self.company_id), "conflict")
                    .await
            }
        }
    }
}

/// `solo_override` is stored as 0 or 1. The API sends a boolean.
fn flag(mut row: Value) -> Value {
    row["solo_override"] = json!(row.get("solo_override").and_then(Value::as_i64) == Some(1));
    row
}
