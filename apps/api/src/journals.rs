//! Manual journals under `/api/companies/:company/journals`: draft, save, discard, post, reverse.
//!
//! Money, sequence numbers and row versions are decimal strings in every request and response and
//! in every D1 bind and read (`CAST(.. AS TEXT)`), never JS numbers. Each write is one D1 batch of
//! guards and writes (`aequitas_store::journal`); a failed guard names itself and rolls everything
//! back, so a failed command never keeps a number. D1 calls: 4 for authorization, then 1-4 reads,
//! then the batch (a post is 9; a refused post adds 1-2 to say why).

use crate::access::sha256_hex;
use crate::books::{Ctx, invalid_unprocessable, item, query, read, send, text_of};
use crate::http::{error, field, new_id};
use aequitas_core::access::{Permission, role_names_with};
use aequitas_core::journal::{self as rules, LineInput, Posted, StoredEntry, StoredLine};
use aequitas_core::ledger::{self, Invalid};
use aequitas_store::batch::Stmt;
use aequitas_store::journal as store;
use serde::Deserialize;
use serde_json::{Value, json};
use worker::{Request, Response, Result};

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
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewBody {
    entry_date: String,
    #[serde(default)]
    document_date: Option<String>,
    #[serde(default)]
    memo: Option<String>,
    lines: Vec<LineBody>,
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
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DiscardBody {
    #[serde(deserialize_with = "crate::books::version")]
    expected_version: i64,
    reason: String,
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
                })
                .collect(),
        }
    }

    fn snapshot(&self, status: &str, posted: Option<&Posted>) -> String {
        rules::snapshot(status, &self.view(), posted)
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
                })
                .collect(),
        }
    }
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

/// The D1 error of a refused batch: the status and code to answer with. `None` is not a known refusal.
fn refusal(text: &str, creator: bool) -> Option<(u16, &'static str)> {
    if let Some(tail) = text.split("guard:").nth(1) {
        let name: String = tail
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
            .collect();
        return match name.as_str() {
            "auth" => Some((403, "forbidden")),
            "author" => Some((403, "not_author")),
            "draft" | "lines" => Some((409, "conflict")),
            "period" => Some((422, "period_locked")),
            "maker" if creator => Some((403, "maker_checker")),
            "maker" => Some((409, "conflict")),
            "balance" => Some((422, "unbalanced")),
            "references" => Some((422, "reference_changed")),
            "original" => Some((422, "cannot_reverse")),
            "reversal" => Some((409, "already_reversed")),
            _ => None,
        };
    }
    if text.contains("post_receipts") || text.contains("immutable history") {
        return Some((409, "idempotency_conflict"));
    }
    if text.contains("unusable account or contact") {
        return Some((422, "control_account"));
    }
    if text.contains("the period is locked") {
        return Some((422, "period_locked"));
    }
    None
}

impl Ctx<'_> {
    /// Run the batch. `Ok(Err(text))` is the database's refusal, `Ok(Ok(row))` the entry it returned.
    async fn run(
        &self,
        statements: Vec<Stmt>,
    ) -> Result<std::result::Result<Option<Value>, String>> {
        send(self.db, statements).await
    }

    async fn deny(&self, text: &str, creator: bool) -> Result<Response> {
        match refusal(text, creator) {
            Some((status, code)) => error(status, code),
            None => Err(worker::Error::RustError(text.to_string())),
        }
    }

    async fn parse<T: serde::de::DeserializeOwned>(
        &self,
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

    fn written(&self, row: Option<Value>, status: u16) -> Result<Response> {
        Ok(item(row.map(present))?.with_status(status))
    }

    /// Header and lines of one journal: 2 D1 reads.
    async fn load_journal(&self, id: &str) -> Result<Option<(Value, Vec<Value>)>> {
        let Some(header) = read(self.db, &store::get(self.company_id, id)).await?.pop() else {
            return Ok(None);
        };
        let lines = read(self.db, &store::lines(self.company_id, id)).await?;
        Ok(Some((header, lines)))
    }

    pub(crate) async fn list_journals(&self, req: &Request) -> Result<Response> {
        let limit = crate::books::limit(req);
        let status = query(req, "status").unwrap_or_else(|| "posted".to_string());
        if !matches!(status.as_str(), "draft" | "posted" | "discarded") {
            return error(400, "invalid_request");
        }
        let after = query(req, "after_date").zip(query(req, "after_id"));
        let after = after
            .as_ref()
            .map(|(date, id)| (date.as_str(), id.as_str()));
        if after.is_some_and(|(date, _)| rules::civil_date(date).is_err()) {
            return error(400, "invalid_request");
        }
        let rows = read(
            self.db,
            &store::list(self.company_id, &status, after, limit),
        )
        .await?;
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

    pub(crate) async fn get_journal(&self, id: &str) -> Result<Response> {
        let Some((header, lines)) = self.load_journal(id).await? else {
            return error(404, "not_found");
        };
        let mut row = present(header);
        row["lines"] = Value::Array(lines);
        Response::from_json(&json!({ "item": row }))
    }

    /// Check the lines against the company's accounts and contacts and return the batch's line list and
    /// the lines to snapshot. `Err` is the response to send.
    async fn resolve_lines(
        &self,
        inputs: &[LineBody],
    ) -> std::result::Result<(Vec<rules::Line>, Vec<OwnedLine>, Value), Result<Response>> {
        let line_inputs: Vec<LineInput> = inputs
            .iter()
            .map(|line| LineInput {
                account_id: line.account_id.clone(),
                contact_id: line.contact_id.clone(),
                debit: line.debit.clone(),
                credit: line.credit.clone(),
                memo: line.memo.clone(),
            })
            .collect();
        let lines = match rules::lines(&line_inputs) {
            Ok(lines) => lines,
            Err(rule) => return Err(invalid_unprocessable(rule)),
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
        let found = if lines.is_empty() {
            Vec::new()
        } else {
            match read(
                self.db,
                &store::references(
                    self.company_id,
                    &json!(accounts).to_string(),
                    &json!(contacts).to_string(),
                ),
            )
            .await
            {
                Ok(rows) => rows,
                Err(failure) => return Err(Err(failure)),
            }
        };
        let lookup = |kind: &str, id: &str| {
            found
                .iter()
                .find(|row| text_of(row, "kind") == kind && text_of(row, "id") == id)
        };
        let mut owned = Vec::with_capacity(lines.len());
        let mut batch_lines = Vec::with_capacity(lines.len());
        for (index, line) in lines.iter().enumerate() {
            // A missing account or contact and another company's are the same: not found.
            let Some(account) = lookup("account", &line.account_id) else {
                return Err(error(404, "not_found"));
            };
            let contact = match line.contact_id.as_deref() {
                Some(id) => match lookup("contact", id) {
                    Some(contact) => Some(contact),
                    None => return Err(error(404, "not_found")),
                },
                None => None,
            };
            if text_of(account, "status") != "active" {
                return Err(error(422, "account_inactive"));
            }
            if account.get("is_group").and_then(Value::as_i64) == Some(1) {
                return Err(error(422, "account_is_group"));
            }
            // Receivable and payable control accounts are filled by documents, not by hand.
            if text_of(account, "control") != "none" {
                return Err(error(422, "control_account"));
            }
            if contact.is_some_and(|contact| text_of(contact, "status") != "active") {
                return Err(error(422, "contact_inactive"));
            }
            batch_lines.push(json!({
                "account_id": line.account_id,
                "account_version": text_of(account, "version"),
                "contact_id": line.contact_id,
                "contact_version": contact.map(|contact| text_of(contact, "version")),
                "debit": line.debit.to_string(),
                "credit": line.credit.to_string(),
                "memo": line.memo,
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
            });
        }
        Ok((lines, owned, Value::Array(batch_lines)))
    }

    pub(crate) async fn create_journal(&self, req: &mut Request) -> Result<Response> {
        let input = match self.parse::<NewBody>(req).await {
            Ok(input) => input,
            Err(response) => return response,
        };
        let header = match rules::header(
            &input.entry_date,
            input.document_date.as_deref(),
            input.memo.as_deref(),
        ) {
            Ok(header) => header,
            Err(rule) => return invalid_unprocessable(rule),
        };
        let (lines, owned, json_lines) = match self.resolve_lines(&input.lines).await {
            Ok(found) => found,
            Err(response) => return response,
        };
        let (entry_id, command) = (new_id().await?, new_id().await?);
        let entry = Entry {
            id: entry_id.clone(),
            entry_date: header.entry_date.clone(),
            document_date: header.document_date.clone(),
            memo: header.memo.clone(),
            source_type: "manual".into(),
            source_id: None,
            reversal_of: None,
            lines: owned,
        };
        let json_text = json_lines.to_string();
        let ids = store::Ids {
            command: &command,
            entry: &entry_id,
        };
        let statements = store::create_draft(
            &self.actor(),
            &ids,
            &store_header(&header),
            &store::Lines {
                json: &json_text,
                count: lines.len() as i64,
            },
            &entry.snapshot("draft", None),
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 201),
            Err(text) => self.deny(&text, false).await,
        }
    }

    /// Header of a draft this actor may change, or the response that says why not.
    async fn own_draft(
        &self,
        id: &str,
        expected_version: i64,
    ) -> std::result::Result<Value, Result<Response>> {
        let header = match read(self.db, &store::get(self.company_id, id)).await {
            Ok(mut rows) => rows.pop(),
            Err(failure) => return Err(Err(failure)),
        };
        let Some(header) = header else {
            return Err(error(404, "not_found"));
        };
        if text_of(&header, "drafted_by") != self.session.identity_id {
            return Err(error(403, "not_author"));
        }
        if text_of(&header, "status") != "draft"
            || text_of(&header, "row_version") != expected_version.to_string()
        {
            return Err(error(409, "conflict"));
        }
        Ok(header)
    }

    pub(crate) async fn save_journal(&self, req: &mut Request, id: &str) -> Result<Response> {
        let input = match self.parse::<SaveBody>(req).await {
            Ok(input) => input,
            Err(response) => return response,
        };
        let header = match rules::header(
            &input.entry_date,
            input.document_date.as_deref(),
            input.memo.as_deref(),
        ) {
            Ok(header) => header,
            Err(rule) => return invalid_unprocessable(rule),
        };
        let current = match self.own_draft(id, input.expected_version).await {
            Ok(current) => current,
            Err(response) => return response,
        };
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let reversal = text_of(&current, "source_type") == "reversal";
        let (entry, statements) = match (&input.lines, reversal) {
            (Some(_), true) => return error(422, "reversal_lines_fixed"),
            (None, false) => return error(400, "invalid_request"),
            (None, true) => {
                let lines = read(self.db, &store::lines(self.company_id, id)).await?;
                let mut entry = Entry::from_rows(&current, &lines);
                entry.entry_date = header.entry_date.clone();
                entry.document_date = header.document_date.clone();
                entry.memo = header.memo.clone();
                let statements = store::save_draft(
                    &self.actor(),
                    &ids,
                    input.expected_version,
                    &store_header(&header),
                    None,
                    &entry.snapshot("draft", None),
                );
                (entry, statements)
            }
            (Some(lines), false) => {
                let (found, owned, json_lines) = match self.resolve_lines(lines).await {
                    Ok(found) => found,
                    Err(response) => return response,
                };
                let entry = Entry {
                    id: id.to_string(),
                    entry_date: header.entry_date.clone(),
                    document_date: header.document_date.clone(),
                    memo: header.memo.clone(),
                    source_type: "manual".into(),
                    source_id: None,
                    reversal_of: None,
                    lines: owned,
                };
                let json_text = json_lines.to_string();
                let statements = store::save_draft(
                    &self.actor(),
                    &ids,
                    input.expected_version,
                    &store_header(&header),
                    Some(&store::Lines {
                        json: &json_text,
                        count: found.len() as i64,
                    }),
                    &entry.snapshot("draft", None),
                );
                (entry, statements)
            }
        };
        let _ = entry;
        match self.run(statements).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => self.deny(&text, false).await,
        }
    }

    pub(crate) async fn discard_journal(&self, req: &mut Request, id: &str) -> Result<Response> {
        let input = match self.parse::<DiscardBody>(req).await {
            Ok(input) => input,
            Err(response) => return response,
        };
        let reason = match ledger::reason(&input.reason) {
            Ok(reason) => reason,
            Err(rule) => return invalid_unprocessable(rule),
        };
        let current = match self.own_draft(id, input.expected_version).await {
            Ok(current) => current,
            Err(response) => return response,
        };
        let lines = read(self.db, &store::lines(self.company_id, id)).await?;
        let snapshot = Entry::from_rows(&current, &lines).snapshot("discarded", None);
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let statements = store::discard_draft(
            &self.actor(),
            &ids,
            input.expected_version,
            &reason,
            &snapshot,
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => self.deny(&text, false).await,
        }
    }

    /// The hash of the saved content at `version`, from what the server stored.
    async fn payload_hash(&self, header: &Value, lines: &[Value], version: i64) -> Result<String> {
        let entry = Entry::from_rows(header, lines);
        let text = rules::post_canonical(self.company_id, &version.to_string(), &entry.view());
        sha256_hex(text.as_bytes()).await
    }

    /// An earlier post under this key: the same saved content replays its result, anything else is a conflict.
    async fn replay(
        &self,
        receipt: &Value,
        id: &str,
        version: i64,
        hash: &str,
    ) -> Result<Response> {
        if text_of(receipt, "entry_id") != id
            || text_of(receipt, "expected_version") != version.to_string()
            || text_of(receipt, "payload_hash") != hash
        {
            return error(409, "idempotency_conflict");
        }
        let Some(row) = read(self.db, &store::get(self.company_id, id)).await?.pop() else {
            return error(404, "not_found");
        };
        let mut row = present(row);
        row["replayed"] = json!(true);
        Ok(Response::from_json(&json!({ "item": row }))?.with_status(200))
    }

    pub(crate) async fn post_journal(&self, req: &mut Request, id: &str) -> Result<Response> {
        let input = match self.parse::<PostBody>(req).await {
            Ok(input) => input,
            Err(response) => return response,
        };
        let key = match rules::idempotency_key(&input.idempotency_key) {
            Ok(key) => key.to_string(),
            Err(rule) => return invalid_unprocessable(rule),
        };
        let version = input.expected_version;
        let receipt = read(self.db, &store::receipt(self.company_id, &key))
            .await?
            .pop();
        let Some((header, lines)) = self.load_journal(id).await? else {
            return error(404, "not_found");
        };
        let hash = self.payload_hash(&header, &lines, version).await?;
        if let Some(receipt) = &receipt {
            return self.replay(receipt, id, version, &hash).await;
        }
        if text_of(&header, "status") != "draft"
            || text_of(&header, "row_version") != version.to_string()
        {
            return error(409, "conflict");
        }
        let entry = Entry::from_rows(&header, &lines);
        let stored: Vec<rules::Line> = lines
            .iter()
            .map(|line| rules::Line {
                account_id: text_of(line, "account_id"),
                contact_id: field(line, "contact_id"),
                debit: rules::amount(&text_of(line, "debit")).unwrap_or(0),
                credit: rules::amount(&text_of(line, "credit")).unwrap_or(0),
                memo: text_of(line, "memo"),
            })
            .collect();
        if let Err(rule) = rules::postable(&stored) {
            return invalid_unprocessable(rule);
        }
        let Some(settings) = read(self.db, &aequitas_store::ledger::get(self.company_id))
            .await?
            .pop()
        else {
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
        let snapshot = entry.snapshot(
            "posted",
            Some(&Posted {
                by: &self.session.identity_id,
                at: &self.now,
                self_posted: decision.self_posted,
            }),
        );
        let command = new_id().await?;
        let ids = store::Ids {
            command: &command,
            entry: id,
        };
        let draft_roles = role_names_with(Permission::DraftCreate);
        let statements = store::post(
            &self.actor(),
            &store::PostCommand {
                ids: &ids,
                version,
                settings_version,
                key: &key,
                payload_hash: &hash,
                snapshot: &snapshot,
                draft_roles: &draft_roles,
            },
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 200),
            Err(text) => {
                // A double click or a retry after a lost answer: the receipt says what happened.
                if let Some(receipt) = read(self.db, &store::receipt(self.company_id, &key))
                    .await?
                    .pop()
                {
                    return self.replay(&receipt, id, version, &hash).await;
                }
                self.deny(&text, creator).await
            }
        }
    }

    pub(crate) async fn reverse_journal(&self, req: &mut Request, id: &str) -> Result<Response> {
        let input = match self.parse::<ReverseBody>(req).await {
            Ok(input) => input,
            Err(response) => return response,
        };
        let header = match rules::header(&input.entry_date, None, input.memo.as_deref()) {
            Ok(header) => header,
            Err(rule) => return invalid_unprocessable(rule),
        };
        let Some((original, lines)) = self.load_journal(id).await? else {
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
        let number = rules::number(&text_of(&original, "ledger_seq"));
        let memo = match input.memo.as_deref().map(str::trim) {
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
                line_count: lines.len() as i64,
            },
            &entry.snapshot("draft", None),
        );
        match self.run(statements).await? {
            Ok(row) => self.written(row, 201),
            Err(text) => self.deny(&text, false).await,
        }
    }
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
