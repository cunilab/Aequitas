//! Manual journals under `/api/companies/:company/journals`: draft, save, discard, post, reverse.
//! An opening balance set is one of them with `source_type` `opening`, dated on the cut-off date; the
//! sets are listed under `/api/companies/:company/opening-balances`.
//!
//! Money, sequence numbers and row versions are decimal strings in every request and response and
//! in every D1 bind and read (`CAST(.. AS TEXT)`), never JS numbers. Each write is one D1 batch of
//! guards and writes (`aequitas_store::journal`); a failed guard rolls everything back, so a failed
//! command never keeps a number. Every write carries an idempotency key (`journal_commands` for create,
//! save, discard and reverse, `post_receipts` for post): the same key with the same request returns the
//! first result again, with another request it is a conflict.
//!
//! D1 calls: 1 read batch that holds the authorization (session, roles, subscription) and what the command
//! reads (the key's earlier result, the journal with its lines and the references, in one snapshot), then
//! 1 write batch: 2 in all, 1 for a read or a refusal. A refused write adds 2: the key's result is read
//! again (a concurrent twin may have won) and the guards are evaluated (`*_check`) to name the refusal.
//! The database's own error text is only logged: it is not relied on to say why. A request that is
//! malformed is parsed and validated before any database call, and answered only once the caller is
//! known to be allowed, so a stranger never learns what is wrong with a request.

use crate::access::sha256_hex;
use crate::books::{
    Ctx, Session, authorize, denied, invalid_unprocessable, item, query, read, read_batch, send,
    text_of,
};
use crate::http::{error, error_at, field, new_id, now_iso};
use aequitas_core::access::{CompanyAction, Permission, role_names_with};
use aequitas_core::journal::{self as rules, LineInput, StoredEntry, StoredLine};
use aequitas_core::ledger::{self, Invalid};
use aequitas_core::routes::{BooksRoute, Verb};
use aequitas_store::batch::Stmt;
use aequitas_store::journal as store;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use worker::{D1Database, Request, Response, Result};

const BODY_MAX: usize = 128 * 1024;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LineBody {
    account_id: String,
    #[serde(default)]
    contact_id: Option<String>,
    debit: String,
    credit: String,
    #[serde(default)]
    memo: Option<String>,
    #[serde(default)]
    document_ref: Option<String>,
    #[serde(default)]
    document_date: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewBody {
    /// `manual` (the default) or `opening`. A draft keeps the one it was made with.
    #[serde(default)]
    source_type: Option<String>,
    entry_date: String,
    #[serde(default)]
    document_date: Option<String>,
    #[serde(default)]
    memo: Option<String>,
    lines: Vec<LineBody>,
    idempotency_key: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SaveBody {
    entry_date: String,
    #[serde(default)]
    document_date: Option<String>,
    #[serde(default)]
    memo: Option<String>,
    /// Absent for a reversal draft, whose lines come from the original.
    #[serde(default)]
    lines: Option<Vec<LineBody>>,
    #[serde(deserialize_with = "crate::books::version")]
    expected_version: i64,
    idempotency_key: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DiscardBody {
    #[serde(deserialize_with = "crate::books::version")]
    expected_version: i64,
    reason: String,
    idempotency_key: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PostBody {
    #[serde(deserialize_with = "crate::books::version")]
    expected_version: i64,
    idempotency_key: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReverseBody {
    entry_date: String,
    #[serde(default)]
    memo: Option<String>,
    idempotency_key: String,
}

/// A journal as stored: the shape that is snapshotted and hashed.
struct OwnedLine {
    line_no: i64,
    account_id: String,
    contact_id: Option<String>,
    debit: String,
    credit: String,
    memo: String,
    account_code: String,
    account_name: String,
    contact_name: Option<String>,
    document_ref: Option<String>,
    document_date: Option<String>,
}

struct Entry {
    id: String,
    entry_date: String,
    document_date: Option<String>,
    memo: String,
    source_type: String,
    source_id: Option<String>,
    reversal_of: Option<String>,
    lines: Vec<OwnedLine>,
}

impl Entry {
    fn view(&self) -> StoredEntry<'_> {
        StoredEntry {
            entry_id: &self.id,
            entry_date: &self.entry_date,
            document_date: self.document_date.as_deref(),
            memo: &self.memo,
            source_type: &self.source_type,
            source_id: self.source_id.as_deref(),
            reversal_of: self.reversal_of.as_deref(),
            lines: self
                .lines
                .iter()
                .map(|line| StoredLine {
                    line_no: line.line_no,
                    account_id: &line.account_id,
                    contact_id: line.contact_id.as_deref(),
                    debit: &line.debit,
                    credit: &line.credit,
                    memo: &line.memo,
                    account_code: &line.account_code,
                    account_name: &line.account_name,
                    contact_name: line.contact_name.as_deref(),
                    document_ref: line.document_ref.as_deref(),
                    document_date: line.document_date.as_deref(),
                })
                .collect(),
        }
    }

    fn snapshot(&self, status: &str) -> String {
        rules::snapshot(status, &self.view(), None)
    }

    fn from_rows(header: &Value, lines: &[Value]) -> Entry {
        Entry {
            id: text_of(header, "id"),
            entry_date: text_of(header, "entry_date"),
            document_date: field(header, "document_date"),
            memo: text_of(header, "memo"),
            source_type: text_of(header, "source_type"),
            source_id: field(header, "source_id"),
            reversal_of: field(header, "reversal_of_entry_id"),
            lines: lines
                .iter()
                .map(|line| OwnedLine {
                    line_no: line.get("line_no").and_then(Value::as_i64).unwrap_or(0),
                    account_id: text_of(line, "account_id"),
                    contact_id: field(line, "contact_id"),
                    debit: text_of(line, "debit"),
                    credit: text_of(line, "credit"),
                    memo: text_of(line, "memo"),
                    account_code: text_of(line, "account_code"),
                    account_name: text_of(line, "account_name"),
                    contact_name: field(line, "contact_name"),
                    document_ref: field(line, "document_ref"),
                    document_date: field(line, "document_date"),
                })
                .collect(),
        }
    }
}

fn str_of<'a>(row: &'a Value, name: &str) -> Option<&'a str> {
    row.get(name)?.as_str()
}

/// The API shape of a journal row: booleans, the number from the sequence, nothing numeric but counts.
fn present(mut row: Value) -> Value {
    let seq = field(&row, "ledger_seq");
    row["number"] = seq
        .as_deref()
        .map_or(Value::Null, |seq| json!(rules::number(seq)));
    if let Some(seq) = field(&row, "reversal_seq") {
        row["reversal_number"] = json!(rules::number(&seq));
    }
    row["self_posted"] = match row.get("self_posted").and_then(Value::as_i64) {
        Some(flag) => json!(flag == 1),
        None => Value::Null,
    };
    row
}

/// The write's result as the batch's last statement returns it, rebuilt from a journal read. A replay
/// of a post answers with exactly this, so it matches the first answer field for field.
fn entry_result(row: &Value) -> Value {
    let mut result = serde_json::Map::new();
    for name in [
        "id",
        "status",
        "row_version",
        "ledger_seq",
        "posted_at",
        "self_posted",
    ] {
        result.insert(
            name.to_string(),
            row.get(name).cloned().unwrap_or(Value::Null),
        );
    }
    Value::Object(result)
}

/// A guard of a batch that refuses, as the status and code to answer with.
fn refusal(guard: &str, creator: bool) -> Option<(u16, &'static str)> {
    match guard {
        "auth" => Some((403, "forbidden")),
        "author" => Some((403, "not_author")),
        "draft" | "revision" => Some((409, "conflict")),
        "version-limit" => Some((422, "version_exhausted")),
        "counter-limit" => Some((422, "ledger_exhausted")),
        "period" => Some((422, "period_locked")),
        "maker" if creator => Some((403, "maker_checker")),
        "maker" => Some((409, "conflict")),
        "balance" => Some((422, "unbalanced")),
        "references" => Some((422, "reference_changed")),
        "original" => Some((422, "cannot_reverse")),
        "opening" => Some((409, "opening_exists")),
        "opening-date" => Some((422, "opening_date")),
        "cutoff" => Some((422, "before_cutoff")),
        "reversal" => Some((409, "already_reversed")),
        _ => None,
    }
}

/// The first guard that is not 1 in a check row, in `order`, as the response to send.
fn refused_by(row: &Value, order: &[&str], creator: bool) -> Option<Result<Response>> {
    order
        .iter()
        .filter(|name| row.get(**name).and_then(Value::as_i64) != Some(1))
        .find_map(|name| refusal(name, creator))
        .map(|(status, code)| error(status, code))
}

/// What a failed batch needs to be explained: the key it ran under, the request it carried, the query that
/// evaluates its guards now, and the order those guards are named in.
struct Failed<'a> {
    text: &'a str,
    key: &'a str,
    action: &'a str,
    request_hash: &'a str,
    status: u16,
    check: Stmt,
    order: &'a [&'a str],
}

/// The header row and the lines row set of the read batch, from position `at`.
fn journal_of(sets: &mut Vec<Vec<Value>>, at: usize) -> (Option<Value>, Vec<Value>) {
    let mut tail = sets.split_off(at);
    let lines = if tail.len() > 1 {
        std::mem::take(&mut tail[1])
    } else {
        Vec::new()
    };
    (tail.first_mut().and_then(|rows| rows.pop()), lines)
}

/// The one row of the last read set, or none.
fn last_row(sets: &mut Vec<Vec<Value>>) -> Option<Value> {
    sets.pop().and_then(|mut rows| rows.pop())
}

pub(crate) async fn parse<T: serde::de::DeserializeOwned>(
    req: &mut Request,
) -> std::result::Result<T, Result<Response>> {
    let Ok(raw) = req.text().await else {
        return Err(error(400, "invalid_request"));
    };
    if raw.len() > BODY_MAX {
        return Err(error(413, "body_too_large"));
    }
    serde_json::from_str(&raw).map_err(|_| error(400, "invalid_request"))
}

/// The digest of a request: its action and the parts that make it what it is.
async fn request_hash(action: &str, parts: Vec<String>) -> Result<String> {
    let parts: Vec<&str> = parts.iter().map(String::as_str).collect();
    sha256_hex(rules::request_canonical(action, &parts).as_bytes()).await
}

/// Validate the lines of a request and name what must be read to resolve them.
fn check_lines(
    company_id: &str,
    inputs: Vec<LineBody>,
) -> std::result::Result<(Vec<rules::Line>, Stmt), Result<Response>> {
    let line_inputs: Vec<LineInput> = inputs
        .into_iter()
        .map(|line| LineInput {
            account_id: line.account_id,
            contact_id: line.contact_id,
            debit: line.debit,
            credit: line.credit,
            memo: line.memo,
            document_ref: line.document_ref,
            document_date: line.document_date,
        })
        .collect();
    let lines = match rules::lines(&line_inputs) {
        Ok(lines) => lines,
        Err((rule, None)) => return Err(invalid_unprocessable(rule)),
        Err((rule, Some(line))) => return Err(error_at(422, rule.0, line)),
    };
    let mut accounts: Vec<&str> = lines.iter().map(|line| line.account_id.as_str()).collect();
    accounts.sort_unstable();
    accounts.dedup();
    let mut contacts: Vec<&str> = lines
        .iter()
        .filter_map(|line| line.contact_id.as_deref())
        .collect();
    contacts.sort_unstable();
    contacts.dedup();
    let references = store::references(
        company_id,
        &json!(accounts).to_string(),
        &json!(contacts).to_string(),
    );
    Ok((lines, references))
}

struct Create {
    opening: bool,
    key: String,
    header: rules::Header,
    lines: Vec<rules::Line>,
    references: Stmt,
    request_hash: String,
}

struct Save {
    id: String,
    expected_version: i64,
    key: String,
    header: rules::Header,
    checked: Option<(Vec<rules::Line>, Stmt)>,
    request_hash: String,
}

struct Discard {
    id: String,
    expected_version: i64,
    reason: String,
    key: String,
    request_hash: String,
}

struct Post {
    id: String,
    version: i64,
    key: String,
}

struct Reverse {
    id: String,
    key: String,
    header: rules::Header,
    memo_given: Option<String>,
    request_hash: String,
}

/// A journal request that is understood: parsed, validated and digested, with no database used yet.
enum Command {
    List {
        status: String,
        after: Option<(String, String)>,
        limit: usize,
    },
    Get(String),
    Create(Create),
    Save(Save),
    Discard(Discard),
    Post(Post),
    Reverse(Reverse),
}

fn idem(raw: &str) -> std::result::Result<String, Result<Response>> {
    rules::idempotency_key(raw)
        .map(str::to_string)
        .map_err(invalid_unprocessable)
}

impl Command {
    /// Parse and validate. `Err` is the answer owed to a caller who turns out to be allowed (a failure of
    /// the Worker itself is an `Err` that holds the error).
    async fn prepare(
        req: &mut Request,
        company_id: &str,
        verb: Verb,
        id: &str,
    ) -> std::result::Result<Command, Result<Response>> {
        let id = id.to_string();
        Ok(match verb {
            Verb::List => {
                let status = query(req, "status").unwrap_or_else(|| "posted".to_string());
                if !matches!(status.as_str(), "draft" | "posted" | "discarded") {
                    return Err(error(400, "invalid_request"));
                }
                let after = query(req, "after_date").zip(query(req, "after_id"));
                if after
                    .as_ref()
                    .is_some_and(|(date, _)| rules::civil_date(date).is_err())
                {
                    return Err(error(400, "invalid_request"));
                }
                Command::List {
                    status,
                    after,
                    limit: crate::books::limit(req),
                }
            }
            Verb::Get => Command::Get(id),
            Verb::Create => {
                let input = parse::<NewBody>(req).await?;
                let key = idem(&input.idempotency_key)?;
                let opening = match input.source_type.as_deref() {
                    None | Some("manual") => false,
                    Some("opening") => true,
                    Some(_) => return Err(error(400, "invalid_request")),
                };
                let mut header = rules::header(
                    &input.entry_date,
                    input.document_date.as_deref(),
                    input.memo.as_deref(),
                )
                .map_err(invalid_unprocessable)?;
                if opening && header.memo.is_empty() {
                    let cut_off =
                        rules::civil_date(&header.entry_date).map_err(invalid_unprocessable)?;
                    header.memo = rules::opening_memo(cut_off);
                }
                let (lines, references) = check_lines(company_id, input.lines)?;
                let parts = rules::request_parts(&header, &lines, opening);
                let request_hash = request_hash("journal_create", parts).await.map_err(Err)?;
                Command::Create(Create {
                    opening,
                    key,
                    header,
                    lines,
                    references,
                    request_hash,
                })
            }
            Verb::Save => {
                let input = parse::<SaveBody>(req).await?;
                let key = idem(&input.idempotency_key)?;
                let header = rules::header(
                    &input.entry_date,
                    input.document_date.as_deref(),
                    input.memo.as_deref(),
                )
                .map_err(invalid_unprocessable)?;
                let checked = match input.lines {
                    Some(lines) => Some(check_lines(company_id, lines)?),
                    None => None,
                };
                let mut parts = vec![id.clone(), input.expected_version.to_string()];
                parts.extend(rules::request_parts(
                    &header,
                    checked.as_ref().map_or(&[], |(lines, _)| lines.as_slice()),
                    false,
                ));
                parts.push(if checked.is_some() { "lines" } else { "none" }.to_string());
                let request_hash = request_hash("journal_save", parts).await.map_err(Err)?;
                Command::Save(Save {
                    id,
                    expected_version: input.expected_version,
                    key,
                    header,
                    checked,
                    request_hash,
                })
            }
            Verb::Discard => {
                let input = parse::<DiscardBody>(req).await?;
                let key = idem(&input.idempotency_key)?;
                let reason = ledger::reason(&input.reason).map_err(invalid_unprocessable)?;
                let request_hash = request_hash(
                    "journal_discard",
                    vec![
                        id.clone(),
                        input.expected_version.to_string(),
                        reason.clone(),
                    ],
                )
                .await
                .map_err(Err)?;
                Command::Discard(Discard {
                    id,
                    expected_version: input.expected_version,
                    reason,
                    key,
                    request_hash,
                })
            }
            Verb::Post => {
                let input = parse::<PostBody>(req).await?;
                Command::Post(Post {
                    id,
                    version: input.expected_version,
                    key: idem(&input.idempotency_key)?,
                })
            }
            Verb::Reverse => {
                let input = parse::<ReverseBody>(req).await?;
                let key = idem(&input.idempotency_key)?;
                let header = rules::header(&input.entry_date, None, input.memo.as_deref())
                    .map_err(invalid_unprocessable)?;
                let request_hash = request_hash(
                    "journal_reverse",
                    vec![id.clone(), header.entry_date.clone(), header.memo.clone()],
                )
                .await
                .map_err(Err)?;
                Command::Reverse(Reverse {
                    id,
                    key,
                    header,
                    memo_given: input.memo,
                    request_hash,
                })
            }
            _ => return Err(error(404, "not_found")),
        })
    }

    /// What the command reads, in the order `finish` takes the answers back. One snapshot, taken together
    /// with the authorization.
    fn reads(&self, company_id: &str) -> Vec<Stmt> {
        match self {
            Command::List {
                status,
                after,
                limit,
            } => vec![store::list(
                company_id,
                status,
                after
                    .as_ref()
                    .map(|(date, id)| (date.as_str(), id.as_str())),
                *limit,
            )],
            Command::Get(id) => vec![store::get(company_id, id), store::lines(company_id, id)],
            Command::Create(c) => vec![store::command(company_id, &c.key), c.references.clone()],
            Command::Save(c) => {
                let mut reads = vec![
                    store::command(company_id, &c.key),
                    store::get(company_id, &c.id),
                    store::lines(company_id, &c.id),
                ];
                reads.extend(c.checked.as_ref().map(|(_, references)| references.clone()));
                reads
            }
            Command::Discard(c) => vec![
                store::command(company_id, &c.key),
                store::get(company_id, &c.id),
                store::lines(company_id, &c.id),
            ],
            Command::Post(c) => vec![
                store::command(company_id, &c.key),
                store::receipt(company_id, &c.key),
                store::get(company_id, &c.id),
                store::line_totals(company_id, &c.id),
                aequitas_store::ledger::get(company_id),
            ],
            Command::Reverse(c) => vec![
                store::command(company_id, &c.key),
                store::get(company_id, &c.id),
                store::lines(company_id, &c.id),
            ],
        }
    }
}

/// One journal request. The caller is authorized and the command's reads are taken in one D1 call; the
/// command then decides and, when it writes, writes in one more.
pub(crate) async fn handle(
    req: &mut Request,
    db: &D1Database,
    company_id: &str,
    route: BooksRoute,
    permission: Permission,
    action: CompanyAction,
) -> Result<Response> {
    let id = route.id.clone().unwrap_or_default();
    let command = match Command::prepare(req, company_id, route.verb, &id).await {
        Ok(command) => command,
        Err(refusal) => {
            return match authorize(req, db, company_id, permission, action, Vec::new()).await? {
                Ok(_) => refusal,
                Err(reason) => denied(reason),
            };
        }
    };
    let (session, sets): (Session, _) = match authorize(
        req,
        db,
        company_id,
        permission,
        action,
        command.reads(company_id),
    )
    .await?
    {
        Ok(found) => found,
        Err(reason) => return denied(reason),
    };
    let ctx = Ctx {
        db,
        company_id,
        role_names: role_names_with(permission),
        now: now_iso(),
        session,
    };
    match command {
        Command::List { limit, .. } => ctx.list_journals(sets, limit),
        Command::Get(_) => ctx.get_journal(sets),
        Command::Create(c) => ctx.create_journal(c, sets).await,
        Command::Save(c) => ctx.save_journal(c, sets).await,
        Command::Discard(c) => ctx.discard_journal(c, sets).await,
        Command::Post(c) => ctx.post_journal(c, sets).await,
        Command::Reverse(c) => ctx.reverse_journal(c, sets).await,
    }
}

impl Ctx<'_> {
    /// Run the batch. `Ok(Err(text))` is the database's refusal, `Ok(Ok(row))` the entry it returned.
    async fn run(
        &self,
        statements: Vec<Stmt>,
    ) -> Result<std::result::Result<Option<Value>, String>> {
        send(self.db, statements).await
    }

    fn written(&self, row: Option<Value>, status: u16) -> Result<Response> {
        Ok(item(row.map(present))?.with_status(status))
    }

    fn list_journals(&self, mut sets: Vec<Vec<Value>>, limit: usize) -> Result<Response> {
        let rows = sets.pop().unwrap_or_default();
        let (rows, more) = crate::books::page(rows, limit);
        let next = if more {
            rows.last()
                .map(|row| json!({ "date": text_of(row, "entry_date"), "id": text_of(row, "id") }))
        } else {
            None
        };
        let items: Vec<Value> = rows.into_iter().map(present).collect();
        Response::from_json(&json!({ "items": items, "next": next }))
    }

    fn get_journal(&self, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let (header, lines) = journal_of(&mut sets, 0);
        let Some(header) = header else {
            return error(404, "not_found");
        };
        let mut row = present(header);
        row["lines"] = Value::Array(lines);
        Response::from_json(&json!({ "item": row }))
    }

    /// The lines to save and to snapshot, from the accounts and contacts the read batch returned.
    /// `cut_off` is the date of an opening set, `None` for a manual journal. `Err` is the response to
    /// send, and names the first line that is refused.
    fn resolve_lines(
        lines: &[rules::Line],
        found: &[Value],
        cut_off: Option<&str>,
    ) -> std::result::Result<(Vec<OwnedLine>, Value), Result<Response>> {
        let by_id: HashMap<(&str, &str), &Value> = found
            .iter()
            .filter_map(|row| Some(((str_of(row, "kind")?, str_of(row, "id")?), row)))
            .collect();
        let lookup = |kind: &str, id: &str| by_id.get(&(kind, id)).copied();
        let mut owned = Vec::with_capacity(lines.len());
        let mut batch_lines = Vec::with_capacity(lines.len());
        // An opening set holds each account once, and each document of a contact once.
        let mut seen = HashSet::new();
        for (index, line) in lines.iter().enumerate() {
            let refuse = |status, code| Err(error_at(status, code, index + 1));
            // A missing account or contact and another company's are the same: not found.
            let Some(account) = lookup("account", &line.account_id) else {
                return refuse(404, "not_found");
            };
            let contact = match line.contact_id.as_deref() {
                Some(id) => match lookup("contact", id) {
                    Some(contact) => Some(contact),
                    None => return refuse(404, "not_found"),
                },
                None => None,
            };
            if text_of(account, "status") != "active" {
                return refuse(422, "account_inactive");
            }
            if account.get("is_group").and_then(Value::as_i64) == Some(1) {
                return refuse(422, "account_is_group");
            }
            if let Err(Invalid(code)) =
                rules::line_fits(line, &text_of(account, "control"), cut_off)
            {
                return refuse(422, code);
            }
            if contact.is_some_and(|contact| text_of(contact, "status") != "active") {
                return refuse(422, "contact_inactive");
            }
            if cut_off.is_some()
                && !seen.insert((&line.account_id, &line.contact_id, &line.document_ref))
            {
                return refuse(
                    422,
                    if line.document_ref.is_some() {
                        "document_duplicate"
                    } else {
                        "account_duplicate"
                    },
                );
            }
            batch_lines.push(json!({
                "account_id": line.account_id,
                "account_version": text_of(account, "version"),
                "contact_id": line.contact_id,
                "contact_version": contact.map(|contact| text_of(contact, "version")),
                "debit": line.debit.to_string(),
                "credit": line.credit.to_string(),
                "memo": line.memo,
                "document_ref": line.document_ref,
                "document_date": line.document_date,
            }));
            owned.push(OwnedLine {
                line_no: index as i64 + 1,
                account_id: line.account_id.clone(),
                contact_id: line.contact_id.clone(),
                debit: line.debit.to_string(),
                credit: line.credit.to_string(),
                memo: line.memo.clone(),
                account_code: text_of(account, "code"),
                account_name: text_of(account, "name"),
                contact_name: contact.map(|contact| text_of(contact, "name")),
                document_ref: line.document_ref.clone(),
                document_date: line.document_date.clone(),
            });
        }
        Ok((owned, Value::Array(batch_lines)))
    }

    /// The digest of the content a draft revision saves.
    async fn content_hash(&self, entry: &Entry, version: i64) -> Result<String> {
        let text = rules::post_canonical(self.company_id, &version.to_string(), &entry.view());
        sha256_hex(text.as_bytes()).await
    }

    /// An earlier command under this key: the same request returns its stored result, anything else is a
    /// conflict. `None` when the key is new.
    fn replay_command(
        stored: Option<&Value>,
        action: &str,
        request_hash: &str,
        status: u16,
    ) -> Option<Result<Response>> {
        let stored = stored?;
        if text_of(stored, "action") != action || text_of(stored, "payload_hash") != request_hash {
            return Some(error(409, "idempotency_conflict"));
        }
        let result = serde_json::from_str::<Value>(&text_of(stored, "result_json")).ok()?;
        Some(item(Some(present(result))).map(|response| response.with_status(status)))
    }

    /// A batch refused or failed: say why, in this order. (1) A twin of this command with the same key may
    /// have won a moment ago: its stored result is the answer. (2) The guards, evaluated now, name the
    /// refusal. (3) Anything else is the server's fault: the database's text goes to the private log only.
    async fn explain(&self, failed: Failed<'_>) -> Result<Response> {
        let twin = read(self.db, &store::command(self.company_id, failed.key))
            .await?
            .pop();
        if let Some(response) = Self::replay_command(
            twin.as_ref(),
            failed.action,
            failed.request_hash,
            failed.status,
        ) {
            return response;
        }
        if let Some(row) = read(self.db, &failed.check).await?.pop()
            && let Some(response) = refused_by(&row, failed.order, false)
        {
            return response;
        }
        worker::console_log!("journal batch failed: {}", failed.text);
        error(500, "server_error")
    }

    async fn create_journal(&self, c: Create, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let Create {
            opening,
            key,
            header,
            lines,
            request_hash,
            ..
        } = c;
        let found = sets.pop().unwrap_or_default();
        if let Some(response) =
            Self::replay_command(last_row(&mut sets).as_ref(), "create", &request_hash, 201)
        {
            return response;
        }
        let cut_off = opening.then_some(header.entry_date.as_str());
        let (owned, json_lines) = match Self::resolve_lines(&lines, &found, cut_off) {
            Ok(resolved) => resolved,
            Err(response) => return response,
        };
        let (entry_id, command) = (new_id().await?, new_id().await?);
        let entry = Entry {
            id: entry_id.clone(),
            entry_date: header.entry_date.clone(),
            document_date: header.document_date.clone(),
            memo: header.memo.clone(),
            source_type: if opening { "opening" } else { "manual" }.into(),
            source_id: opening.then(|| entry_id.clone()),
            reversal_of: None,
            lines: owned,
        };
        let content_hash = self.content_hash(&entry, 1).await?;
        let json_text = json_lines.to_string();
        let ids = store::Ids {
            command: &command,
            entry: &entry_id,
        };
        let new_lines = store::Lines {
            json: &json_text,
            count: lines.len() as i64,
        };
        let snapshot = entry.snapshot("draft");
        let create = if opening {
            store::create_opening
        } else {
            store::create_draft
        };
        let statements = create(
            &self.actor(),
            &ids,
            &store_header(&header),
            &new_lines,
            &store::Saved {
                snapshot: &snapshot,
                content_hash: &content_hash,
                key: store::Key {
                    key: &key,
                    request_hash: &request_hash,
                },
            },
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 201),
            Err(text) => {
                self.explain(Failed {
                    text: &text,
                    key: &key,
                    action: "create",
                    request_hash: &request_hash,
                    status: 201,
                    check: store::create_check(&self.actor(), &new_lines),
                    order: &store::CREATE_ORDER,
                })
                .await
            }
        }
    }

    /// The draft this actor may change: the response that says why not, or `None`.
    fn own_draft(&self, header: &Value, expected_version: i64) -> Option<Result<Response>> {
        if text_of(header, "drafted_by") != self.session.identity_id {
            return Some(error(403, "not_author"));
        }
        if text_of(header, "status") != "draft"
            || text_of(header, "row_version") != expected_version.to_string()
        {
            return Some(error(409, "conflict"));
        }
        None
    }

    async fn save_journal(&self, c: Save, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let Save {
            id,
            expected_version,
            key,
            header,
            checked,
            request_hash,
        } = c;
        let id = id.as_str();
        let found = if checked.is_some() {
            sets.pop().unwrap_or_default()
        } else {
            Vec::new()
        };
        let (current, stored_lines) = journal_of(&mut sets, 1);
        if let Some(response) =
            Self::replay_command(last_row(&mut sets).as_ref(), "save", &request_hash, 200)
        {
            return response;
        }
        let Some(current) = current else {
            return error(404, "not_found");
        };
        if let Some(response) = self.own_draft(&current, expected_version) {
            return response;
        }
        let source_type = text_of(&current, "source_type");
        let reversal = source_type == "reversal";
        let opening = source_type == "opening";
        let (entry, json_text, count) = match (&checked, reversal) {
            (Some(_), true) => return error(422, "reversal_lines_fixed"),
            (None, false) => return error(400, "invalid_request"),
            (None, true) => {
                if moves_off_the_cut_off(
                    field(&current, "original_source_type"),
                    field(&current, "original_entry_date"),
                    &header.entry_date,
                ) {
                    return error(422, "opening_reversal_date");
                }
                let mut entry = Entry::from_rows(&current, &stored_lines);
                entry.entry_date = header.entry_date.clone();
                entry.document_date = header.document_date.clone();
                entry.memo = header.memo.clone();
                (entry, None, 0)
            }
            (Some((lines, _)), false) => {
                let cut_off = opening.then_some(header.entry_date.as_str());
                let (owned, json_lines) = match Self::resolve_lines(lines, &found, cut_off) {
                    Ok(resolved) => resolved,
                    Err(response) => return response,
                };
                let entry = Entry {
                    id: id.to_string(),
                    entry_date: header.entry_date.clone(),
                    document_date: header.document_date.clone(),
                    memo: header.memo.clone(),
                    source_type: source_type.clone(),
                    source_id: opening.then(|| id.to_string()),
                    reversal_of: None,
                    lines: owned,
                };
                (entry, Some(json_lines.to_string()), lines.len() as i64)
            }
        };
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let content_hash = self
            .content_hash(&entry, expected_version.saturating_add(1))
            .await?;
        let snapshot = entry.snapshot("draft");
        let new_lines = json_text
            .as_deref()
            .map(|json| store::Lines { json, count });
        let statements = store::save_draft(
            &self.actor(),
            &ids,
            expected_version,
            &store_header(&header),
            new_lines.as_ref(),
            &store::Saved {
                snapshot: &snapshot,
                content_hash: &content_hash,
                key: store::Key {
                    key: &key,
                    request_hash: &request_hash,
                },
            },
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => {
                self.explain(Failed {
                    text: &text,
                    key: &key,
                    action: "save",
                    request_hash: &request_hash,
                    status: 200,
                    check: store::draft_check(
                        &self.actor(),
                        id,
                        expected_version,
                        new_lines.as_ref(),
                    ),
                    order: &store::DRAFT_ORDER,
                })
                .await
            }
        }
    }

    async fn discard_journal(&self, c: Discard, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let Discard {
            id,
            expected_version,
            reason,
            key,
            request_hash,
        } = c;
        let id = id.as_str();
        let (current, lines) = journal_of(&mut sets, 1);
        if let Some(response) =
            Self::replay_command(last_row(&mut sets).as_ref(), "discard", &request_hash, 200)
        {
            return response;
        }
        let Some(current) = current else {
            return error(404, "not_found");
        };
        if let Some(response) = self.own_draft(&current, expected_version) {
            return response;
        }
        let snapshot = Entry::from_rows(&current, &lines).snapshot("discarded");
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let statements = store::discard_draft(
            &self.actor(),
            &ids,
            expected_version,
            &reason,
            &store::Saved {
                snapshot: &snapshot,
                content_hash: "",
                key: store::Key {
                    key: &key,
                    request_hash: &request_hash,
                },
            },
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => {
                self.explain(Failed {
                    text: &text,
                    key: &key,
                    action: "discard",
                    request_hash: &request_hash,
                    status: 200,
                    check: store::draft_check(&self.actor(), id, expected_version, None),
                    order: &store::DRAFT_ORDER,
                })
                .await
            }
        }
    }

    /// An earlier post under this key: the same entry and version answer with the result again (a posted
    /// journal never changes, so it is the first answer field for field), anything else conflicts.
    fn replay_post(
        receipt: &Value,
        header: Option<&Value>,
        id: &str,
        version: i64,
    ) -> Result<Response> {
        if text_of(receipt, "entry_id") != id
            || text_of(receipt, "expected_version") != version.to_string()
        {
            return error(409, "idempotency_conflict");
        }
        match header {
            Some(header) => Ok(item(Some(present(entry_result(header))))?.with_status(200)),
            None => error(404, "not_found"),
        }
    }

    async fn post_journal(&self, c: Post, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let Post { id, version, key } = c;
        let id = id.as_str();
        // One snapshot: if a post landed under this key the receipt and the posted journal are both in it,
        // so "not a draft and no receipt" is a real conflict, never a post that landed between two reads.
        let settings = last_row(&mut sets);
        let (header, totals) = journal_of(&mut sets, 2);
        if let Some(receipt) = last_row(&mut sets) {
            return Self::replay_post(&receipt, header.as_ref(), id, version);
        }
        // The key belongs to a create, save, discard or reversal: one key is one command.
        if last_row(&mut sets).is_some() {
            return error(409, "idempotency_conflict");
        }
        let Some(header) = header else {
            return error(404, "not_found");
        };
        if text_of(&header, "status") != "draft"
            || text_of(&header, "row_version") != version.to_string()
        {
            return error(409, "conflict");
        }
        let totals = totals.first();
        let sum = |name: &str| {
            totals
                .map(|row| text_of(row, name))
                .and_then(|text| text.parse::<i128>().ok())
                .unwrap_or(0)
        };
        let count = totals
            .and_then(|row| row.get("line_count").and_then(Value::as_u64))
            .unwrap_or(0) as usize;
        if let Err(rule) = rules::postable_totals(count, sum("debit"), sum("credit")) {
            return invalid_unprocessable(rule);
        }
        let Some(settings) = settings else {
            return error(404, "not_found");
        };
        let solo = settings.get("solo_override").and_then(Value::as_i64) == Some(1);
        let settings_version: i64 = text_of(&settings, "row_version").parse().unwrap_or(0);
        let creator = text_of(&header, "drafted_by") == self.session.identity_id;
        let decision = rules::post_decision(&self.session.roles, creator, solo);
        if !decision.allowed {
            return error(
                403,
                if creator {
                    "maker_checker"
                } else {
                    "forbidden"
                },
            );
        }
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let draft_roles = role_names_with(Permission::DraftCreate);
        let post = store::PostCommand {
            ids: &ids,
            version,
            settings_version,
            key: &key,
            draft_roles: &draft_roles,
        };
        match self.run(store::post(&self.actor(), &post)).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => self.explain_post(&text, id, version, &post, creator).await,
        }
    }

    /// A post that failed: a twin under the same key may have won (its receipt says so), otherwise the
    /// guards name the refusal. One read batch, so the receipt and the journal agree.
    async fn explain_post(
        &self,
        text: &str,
        id: &str,
        version: i64,
        post: &store::PostCommand<'_>,
        creator: bool,
    ) -> Result<Response> {
        let mut sets = read_batch(
            self.db,
            vec![
                store::command(self.company_id, post.key),
                store::receipt(self.company_id, post.key),
                store::get(self.company_id, id),
                store::post_check(&self.actor(), post),
            ],
        )
        .await?;
        let check = last_row(&mut sets);
        let header = last_row(&mut sets);
        if let Some(receipt) = last_row(&mut sets) {
            return Self::replay_post(&receipt, header.as_ref(), id, version);
        }
        if last_row(&mut sets).is_some() {
            return error(409, "idempotency_conflict");
        }
        if let Some(row) = check
            && let Some(response) = refused_by(&row, &store::POST_ORDER, creator)
        {
            return response;
        }
        worker::console_log!("journal post failed: {text}");
        error(500, "server_error")
    }

    async fn reverse_journal(&self, c: Reverse, mut sets: Vec<Vec<Value>>) -> Result<Response> {
        let Reverse {
            id,
            key,
            header,
            memo_given,
            request_hash,
        } = c;
        let id = id.as_str();
        let (original, lines) = journal_of(&mut sets, 1);
        if let Some(response) =
            Self::replay_command(last_row(&mut sets).as_ref(), "reverse", &request_hash, 201)
        {
            return response;
        }
        let Some(original) = original else {
            return error(404, "not_found");
        };
        let has_reversal = field(&original, "reversal_id").is_some();
        if let Err(Invalid(code)) = rules::can_reverse(
            &text_of(&original, "status"),
            &text_of(&original, "source_type"),
            has_reversal,
        ) {
            return error(
                if code == "cannot_reverse_reversal" {
                    422
                } else {
                    409
                },
                code,
            );
        }
        if moves_off_the_cut_off(
            field(&original, "source_type"),
            field(&original, "entry_date"),
            &header.entry_date,
        ) {
            return error(422, "opening_reversal_date");
        }
        let number = rules::number(&text_of(&original, "ledger_seq"));
        let memo = match memo_given.as_deref().map(str::trim) {
            None | Some("") => rules::reversal_memo(&number),
            Some(_) => header.memo.clone(),
        };
        let command = new_id().await?;
        let entry_id = new_id().await?;
        let mut entry = Entry::from_rows(&original, &lines);
        for line in &mut entry.lines {
            std::mem::swap(&mut line.debit, &mut line.credit);
        }
        entry.id = entry_id.clone();
        entry.entry_date = header.entry_date.clone();
        entry.document_date = None;
        entry.memo = memo.clone();
        entry.source_type = "reversal".into();
        entry.source_id = Some(id.to_string());
        entry.reversal_of = Some(id.to_string());
        let content_hash = self.content_hash(&entry, 1).await?;
        let snapshot = entry.snapshot("draft");
        let ids = store::Ids {
            command: &command,
            entry: &entry_id,
        };
        let statements = store::create_reversal(
            &self.actor(),
            &ids,
            &store::NewReversal {
                original: id,
                entry_date: &header.entry_date,
                period_year: i64::from(header.period_year),
                period_month: i64::from(header.period_month),
                memo: &memo,
            },
            &store::Saved {
                snapshot: &snapshot,
                content_hash: &content_hash,
                key: store::Key {
                    key: &key,
                    request_hash: &request_hash,
                },
            },
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 201),
            Err(text) => {
                self.explain(Failed {
                    text: &text,
                    key: &key,
                    action: "reverse",
                    request_hash: &request_hash,
                    status: 201,
                    check: store::reversal_check(&self.actor(), id),
                    order: &store::REVERSAL_ORDER,
                })
                .await
            }
        }
    }
}

/// The reversal of an opening set nets it to zero on every day only when it carries the set's date.
fn moves_off_the_cut_off(
    original_type: Option<String>,
    original_date: Option<String>,
    date: &str,
) -> bool {
    original_type.as_deref() == Some("opening") && original_date.as_deref() != Some(date)
}

/// The opening sets: the drafts and posted ones with their reversals, the id of the active set, and the
/// first date a new cut-off may not reach (a hint for the form). One D1 call.
pub(crate) async fn openings(req: &Request, db: &D1Database, company_id: &str) -> Result<Response> {
    let reads = vec![
        store::opening_sets(company_id),
        store::active_opening(company_id),
        store::first_blocking_date(company_id),
    ];
    let mut sets = match authorize(
        req,
        db,
        company_id,
        Permission::BooksRead,
        CompanyAction::BooksRead,
        reads,
    )
    .await?
    {
        Ok((_, sets)) => sets,
        Err(reason) => return denied(reason),
    };
    let first = last_row(&mut sets);
    let active = last_row(&mut sets);
    let items: Vec<Value> = sets
        .pop()
        .unwrap_or_default()
        .into_iter()
        .map(present)
        .collect();
    Response::from_json(&json!({
        "items": items,
        "active_id": active.and_then(|row| field(&row, "id")),
        "first_entry_date": first.and_then(|row| field(&row, "entry_date")),
    }))
}

fn store_header(header: &rules::Header) -> store::Header<'_> {
    store::Header {
        entry_date: &header.entry_date,
        document_date: header.document_date.as_deref(),
        period_year: i64::from(header.period_year),
        period_month: i64::from(header.period_month),
        memo: &header.memo,
    }
}
