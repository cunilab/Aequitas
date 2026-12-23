//! Persistence adapters for general journal entries (`journal`).
//!
//! Every write is one D1 batch (one transaction). Its statements are guards and writes in order:
//! a guard is a row in `posting_assertions` whose `ok` is a predicate, so a false predicate aborts
//! the whole batch with `guard:<name>` and nothing is kept, not even the counter. A write that
//! must have changed one row is followed by a `*-write` guard on `changes()`. Reads run before the
//! batch to validate; the batch checks the same things again. The evidence of a post (receipt digest and
//! snapshot) is taken from the saved revision inside the batch, and a guard compares the stored lines
//! with that revision, so what is posted is what was saved. The last statement of each batch is a SELECT
//! of the entry, which the caller reads. The same predicates, run as one SELECT (`*_check`), tell the
//! caller which guard refused when the database's own error text is not usable.

use crate::batch::{Actor, Entity, Param, Stmt, guard, history, stmt};

pub const MIGRATION_SQL: &str = include_str!("../../migrations/0004_journals.sql");
pub const OPENING_MIGRATION_SQL: &str = include_str!("../../migrations/0010_opening_balances.sql");

/// Revision history of a journal: the versions table is keyed by `entry_id`.
pub static ENTITY: Entity = Entity {
    table: "journal_entries",
    versions: "journal_versions",
    key: &["entry_id"],
    snapshot: "",
};

pub fn history_page(company_id: &str, id: &str, before: Option<i64>, limit: usize) -> Stmt {
    history(&ENTITY, company_id, vec![id.into()], before, limit)
}

const I64_MAX: &str = "9223372036854775807";

/// Bound values of one statement, numbered in the order they are added.
pub(crate) struct Binder(Vec<Param>);

impl Binder {
    pub(crate) fn new() -> Self {
        Binder(Vec::new())
    }

    /// The five values the shared write guard reads as `?1..?5`.
    fn head(actor: &Actor) -> Self {
        Binder(vec![
            actor.company_id.into(),
            actor.session_id.into(),
            actor.membership_id.into(),
            actor.now.into(),
            actor.identity_id.into(),
        ])
    }

    pub(crate) fn bind(&mut self, value: impl Into<Param>) -> String {
        self.0.push(value.into());
        format!("?{}", self.0.len())
    }

    /// A row version or sequence: bound as decimal text and turned back by SQL, never as a number.
    pub(crate) fn dec(&mut self, value: i64) -> String {
        format!("CAST({} AS INTEGER)", self.bind(value.to_string()))
    }

    pub(crate) fn finish(self, sql: String) -> Stmt {
        stmt(sql, self.0)
    }
}

fn role_list(roles: &[&str]) -> String {
    roles
        .iter()
        .map(|role| format!("'{role}'"))
        .collect::<Vec<_>>()
        .join(", ")
}

/// Column order of the check queries, `auth` first: the order in which a refusal is named.
pub const CREATE_ORDER: [&str; 2] = ["auth", "references"];
pub const DRAFT_ORDER: [&str; 5] = ["auth", "draft", "author", "version-limit", "references"];
pub const REVERSAL_ORDER: [&str; 3] = ["auth", "original", "reversal"];
pub const POST_ORDER: [&str; 12] = [
    "auth",
    "draft",
    "version-limit",
    "counter-limit",
    "period",
    "maker",
    "balance",
    "opening",
    "opening-date",
    "cutoff",
    "references",
    "revision",
];

/// One guard: `build` writes a predicate (a bare comparison or EXISTS) that must be true.
struct Guard<'a> {
    name: &'static str,
    build: Box<dyn Fn(&mut Binder) -> String + 'a>,
}

fn guard_of<'a>(name: &'static str, build: impl Fn(&mut Binder) -> String + 'a) -> Guard<'a> {
    Guard {
        name,
        build: Box::new(build),
    }
}

/// The guard as a statement of the batch: false aborts it as `guard:<name>`.
fn assertion(command: &str, guard: &Guard) -> Stmt {
    let mut b = Binder::new();
    let id = b.bind(command);
    let predicate = (guard.build)(&mut b);
    b.finish(format!(
        "INSERT INTO posting_assertions (command_id, guard, ok) VALUES ({id}, '{}', {predicate})",
        guard.name
    ))
}

/// The guards as one SELECT with a column for each, `auth` first. A column that is not 1 is a refusal.
/// It reads the state now, which can differ from the state the batch saw, so it only names a likely cause.
fn check(actor: &Actor, guards: &[Guard]) -> Stmt {
    let mut b = Binder::head(actor);
    let mut columns = vec![format!("{} AS \"auth\"", guard(actor.roles))];
    for g in guards {
        columns.push(format!(
            "COALESCE({}, 0) AS \"{}\"",
            (g.build)(&mut b),
            g.name
        ));
    }
    b.finish(format!("SELECT {}", columns.join(", ")))
}

/// The statements that open every batch: the actor still holds the session, membership, subscription and
/// one of `actor.roles` (`guard:auth`), then each guard.
fn guarded(actor: &Actor, command: &str, guards: &[Guard]) -> Vec<Stmt> {
    let mut b = Binder::head(actor);
    let id = b.bind(command);
    let mut statements = vec![b.finish(format!(
        "INSERT INTO posting_assertions (command_id, guard, ok) VALUES ({id}, 'auth', {})",
        guard(actor.roles)
    ))];
    statements.extend(guards.iter().map(|g| assertion(command, g)));
    statements
}

/// The statement before this one changed exactly one row.
fn wrote_one(command: &str, name: &'static str) -> Stmt {
    assertion(command, &guard_of(name, |_| "changes() = 1".to_string()))
}

fn cleanup(command: &str) -> Stmt {
    stmt(
        "DELETE FROM posting_assertions WHERE command_id = ?1",
        vec![command.into()],
    )
}

const ENTRY_RESULT: &str = "SELECT id, status, CAST(row_version AS TEXT) AS row_version,
       CAST(ledger_seq AS TEXT) AS ledger_seq, posted_at, self_posted
     FROM journal_entries WHERE company_id = ?1 AND id = ?2";

/// What every write returns, and what a replay returns again: the entry as the command left it.
pub fn entry_result(company_id: &str, entry: &str) -> Stmt {
    stmt(ENTRY_RESULT, vec![company_id.into(), entry.into()])
}

/// Immutable version row of the entry as it is now, with the final `row_version`. A draft's row keeps the
/// digest of its content.
fn version_row(
    actor: &Actor,
    entry: &str,
    action: &str,
    snapshot: &str,
    content_hash: Option<&str>,
    reason: Option<&str>,
) -> Stmt {
    let mut b = Binder::new();
    let (c, e, a, now) = (
        b.bind(actor.company_id),
        b.bind(entry),
        b.bind(action),
        b.bind(actor.now),
    );
    let (snapshot, hash) = (b.bind(snapshot), b.bind(content_hash));
    let (who, reason) = (b.bind(actor.identity_id), b.bind(reason));
    b.finish(format!(
        "INSERT INTO journal_versions (company_id, entry_id, version, action, snapshot_json, content_hash, actor_id, at, reason)
         SELECT company_id, id, row_version, {a}, {snapshot}, {hash}, {who}, {now}, {reason}
         FROM journal_entries WHERE company_id = {c} AND id = {e}"
    ))
}

/// Audit row copied from the version row just written, with the version before it as `before`.
fn audit(actor: &Actor, command: &str, entry: &str, action: &str, reason: Option<&str>) -> Stmt {
    let mut b = Binder::new();
    let (c, e, cmd, now) = (
        b.bind(actor.company_id),
        b.bind(entry),
        b.bind(command),
        b.bind(actor.now),
    );
    let (who, action, reason) = (b.bind(actor.identity_id), b.bind(action), b.bind(reason));
    b.finish(format!(
        "INSERT INTO customer_audit
           (id, action_id, at, actor_kind, actor_id, company_id, action, target, before_json, after_json, reason, request_id)
         SELECT {cmd}, {cmd}, {now}, 'customer', {who}, {c}, {action}, {e},
           (SELECT p.snapshot_json FROM journal_versions p
             WHERE p.company_id = {c} AND p.entry_id = {e} AND p.version < v.version
             ORDER BY p.version DESC LIMIT 1),
           v.snapshot_json, {reason}, {cmd}
         FROM journal_versions v
         WHERE v.company_id = {c} AND v.entry_id = {e}
           AND v.version = (SELECT row_version FROM journal_entries WHERE company_id = {c} AND id = {e})"
    ))
}

/// The key of a create, save, discard or reversal command and the digest of its request: a retry with
/// the same key and digest gets the stored result, the same key with another digest is refused.
pub struct Key<'a> {
    pub key: &'a str,
    pub request_hash: &'a str,
}

fn command_receipt(actor: &Actor, entry: &str, action: &str, key: &Key) -> Stmt {
    let mut b = Binder::new();
    let (c, e, k, a) = (
        b.bind(actor.company_id),
        b.bind(entry),
        b.bind(key.key),
        b.bind(action),
    );
    let (hash, who, now) = (
        b.bind(key.request_hash),
        b.bind(actor.identity_id),
        b.bind(actor.now),
    );
    b.finish(format!(
        "INSERT INTO journal_commands (company_id, idempotency_key, action, entry_id, payload_hash, result_json, actor_id, at)
         SELECT {c}, {k}, {a}, {e}, {hash},
           json_object('id', id, 'status', status, 'row_version', CAST(row_version AS TEXT),
                       'ledger_seq', CAST(ledger_seq AS TEXT), 'posted_at', posted_at, 'self_posted', self_posted),
           {who}, {now}
         FROM journal_entries WHERE company_id = {c} AND id = {e}"
    ))
}

/// The month of an entry has a periods row: the first journal in a month opens it, with its revision and
/// an audit row. Drafting is always allowed, posting needs the row to be open.
fn ensure_period(actor: &Actor, command: &str, year: i64, month: i64) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, y, m) = (b.bind(actor.company_id), b.bind(year), b.bind(month));
    let insert = b.finish(format!(
        "INSERT INTO periods (company_id, period_year, period_month)
         SELECT {c}, {y}, {m}
         WHERE NOT EXISTS (SELECT 1 FROM periods WHERE company_id = {c} AND period_year = {y} AND period_month = {m})"
    ));
    let mut b = Binder::new();
    let (c, y, m) = (b.bind(actor.company_id), b.bind(year), b.bind(month));
    let (now, who) = (b.bind(actor.now), b.bind(actor.identity_id));
    let version = b.finish(format!(
        "INSERT INTO period_versions (company_id, period_year, period_month, version, action, snapshot_json, actor_id, at, reason)
         SELECT {c}, {y}, {m}, 1, 'create', json_object('status', 'open'), {who}, {now}, 'first journal of the month'
         WHERE changes() = 1"
    ));
    let mut b = Binder::new();
    let (c, y, m) = (b.bind(actor.company_id), b.bind(year), b.bind(month));
    let (now, who, cmd) = (
        b.bind(actor.now),
        b.bind(actor.identity_id),
        b.bind(command),
    );
    let audit = b.finish(format!(
        "INSERT INTO customer_audit
           (id, action_id, at, actor_kind, actor_id, company_id, action, target, before_json, after_json, reason, request_id)
         SELECT {cmd} || '-period', {cmd} || '-period', {now}, 'customer', {who}, {c}, 'period_create',
           printf('%04d-%02d', {y}, {m}), NULL, json_object('status', 'open'), 'first journal of the month', {cmd}
         WHERE changes() = 1"
    ));
    vec![insert, version, audit]
}

/// The draft is at `version` (a stale or finished draft fails as `guard:draft`), the actor wrote it
/// (`guard:author`) and the version can still rise (`guard:version-limit`).
fn draft_guards<'a>(actor: &'a Actor, entry: &'a str, version: i64) -> Vec<Guard<'a>> {
    let (c, a) = (actor.company_id, actor.identity_id);
    vec![
        guard_of("draft", move |b| {
            let (c, e, v) = (b.bind(c), b.bind(entry), b.dec(version));
            format!(
                "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e}
                   AND status = 'draft' AND row_version = {v})"
            )
        }),
        guard_of("author", move |b| {
            let (c, e, a) = (b.bind(c), b.bind(entry), b.bind(a));
            format!(
                "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e} AND drafted_by = {a})"
            )
        }),
        version_limit(c, entry),
    ]
}

/// `row_version + 1` still fits in a 64-bit integer.
fn version_limit<'a>(company: &'a str, entry: &'a str) -> Guard<'a> {
    guard_of("version-limit", move |b| {
        let (c, e) = (b.bind(company), b.bind(entry));
        format!(
            "(SELECT row_version FROM journal_entries WHERE company_id = {c} AND id = {e}) < {I64_MAX}"
        )
    })
}

/// The stored lines are exactly the lines of the saved revision at `version`, in order, and the header
/// matches too: what is promoted is what was saved, whoever wrote a line row in between.
fn revision<'a>(company: &'a str, entry: &'a str, version: i64) -> Guard<'a> {
    guard_of("revision", move |b| {
        let (c, e, v) = (b.bind(company), b.bind(entry), b.dec(version));
        format!(
            "EXISTS (
               SELECT 1 FROM journal_versions s
               JOIN journal_entries h ON h.company_id = s.company_id AND h.id = s.entry_id
               WHERE s.company_id = {c} AND s.entry_id = {e} AND s.version = {v} AND s.content_hash IS NOT NULL
                 AND h.row_version = s.version
                 AND json_extract(s.snapshot_json, '$.entry_date') IS h.entry_date
                 AND json_extract(s.snapshot_json, '$.document_date') IS h.document_date
                 AND json_extract(s.snapshot_json, '$.memo') IS h.memo
                 AND json_array_length(s.snapshot_json, '$.lines') =
                     (SELECT count(*) FROM journal_lines l WHERE l.company_id = h.company_id AND l.journal_entry_id = h.id)
                 AND NOT EXISTS (
                   SELECT 1 FROM json_each(s.snapshot_json, '$.lines') j
                   LEFT JOIN journal_lines l ON l.company_id = h.company_id AND l.journal_entry_id = h.id
                     AND l.line_no = json_extract(j.value, '$.line_no')
                   WHERE l.line_no IS NULL
                     OR l.account_id IS NOT json_extract(j.value, '$.account_id')
                     OR l.contact_id IS NOT json_extract(j.value, '$.contact_id')
                     OR CAST(l.debit_idr AS TEXT) IS NOT json_extract(j.value, '$.debit')
                     OR CAST(l.credit_idr AS TEXT) IS NOT json_extract(j.value, '$.credit')
                     OR l.memo IS NOT json_extract(j.value, '$.memo')
                     OR l.document_ref IS NOT json_extract(j.value, '$.document_ref')
                     OR l.document_date IS NOT json_extract(j.value, '$.document_date')
                     OR l.account_code_snapshot IS NOT json_extract(j.value, '$.account_code')
                     OR l.account_name_snapshot IS NOT json_extract(j.value, '$.account_name')
                     OR l.contact_name_snapshot IS NOT json_extract(j.value, '$.contact_name')))"
        )
    })
}

pub struct Header<'a> {
    pub entry_date: &'a str,
    pub document_date: Option<&'a str>,
    pub period_year: i64,
    pub period_month: i64,
    pub memo: &'a str,
}

/// `FROM` and `WHERE` of the posted opening sets `o` of company `c` with no posted reversal. The post
/// guards and the triggers of 0010 allow one at most: the active set, dated on the cut-off.
fn active_sets(c: &str) -> String {
    // By source: through a date index, every later journal would be read to find the one set.
    format!(
        "FROM journal_entries o INDEXED BY journal_entries_source
         WHERE o.company_id = {c} AND o.status = 'posted' AND o.source_type = 'opening' AND o.source_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.company_id = o.company_id
             AND r.status = 'posted' AND r.reversal_of_entry_id = o.id)"
    )
}

/// True when the journal `m` stands in the way of an opening set with cut-off `cutoff`: it is posted on
/// or before it, and is neither a set, nor the reversal of one, nor half of a pair (journal and reversal)
/// that is all dated by then. `journal_entries_promote_opening` says the same.
fn blocks(cutoff: &str) -> String {
    format!(
        "m.status = 'posted' AND m.entry_date <= {cutoff} AND m.source_type <> 'opening'
         AND NOT EXISTS (SELECT 1 FROM journal_entries o WHERE o.company_id = m.company_id
           AND o.id = m.reversal_of_entry_id AND (o.source_type = 'opening' OR o.entry_date <= {cutoff}))
         AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.company_id = m.company_id
           AND r.status = 'posted' AND r.reversal_of_entry_id = m.id AND r.entry_date <= {cutoff})"
    )
}

/// The active opening set: its `id` and `entry_date` (the cut-off). No row without one.
pub fn active_opening(company_id: &str) -> Stmt {
    stmt(
        format!(
            "SELECT o.id AS id, o.entry_date AS entry_date {}",
            active_sets("?1")
        ),
        vec![company_id.into()],
    )
}

/// What the statements need to know of the books, in one row: the active set's `cut_off` or NULL,
/// whether it has a revenue or expense line (`set_has_result`, 0 or 1), and `first_entry`, the earliest
/// posted date of a journal that is neither an opening set nor the reversal of one.
pub fn statement_books(company_id: &str) -> Stmt {
    let active = active_sets("?1");
    stmt(
        format!(
            "SELECT
               (SELECT o.entry_date {active}) AS cut_off,
               EXISTS (SELECT 1 FROM journal_lines l
                 JOIN accounts a ON a.company_id = l.company_id AND a.id = l.account_id
                 WHERE l.company_id = ?1 AND l.journal_entry_id = (SELECT o.id {active})
                   AND a.kind IN ('revenue', 'expense')) AS set_has_result,
               (SELECT m.entry_date FROM journal_entries m INDEXED BY journal_entries_posted_by_date
                 WHERE m.company_id = ?1 AND m.status = 'posted' AND m.source_type <> 'opening'
                   AND NOT EXISTS (SELECT 1 FROM journal_entries o WHERE o.company_id = m.company_id
                     AND o.id = m.reversal_of_entry_id AND o.source_type = 'opening')
                 ORDER BY m.entry_date LIMIT 1) AS first_entry"
        ),
        vec![company_id.into()],
    )
}

/// The earliest `entry_date` that no opening cut-off may reach. No row when nothing blocks.
pub fn first_blocking_date(company_id: &str) -> Stmt {
    stmt(
        format!(
            "SELECT m.entry_date AS entry_date FROM journal_entries m INDEXED BY journal_entries_posted_by_date
             WHERE m.company_id = ?1 AND {}
             ORDER BY m.entry_date LIMIT 1",
            blocks("m.entry_date")
        ),
        vec![company_id.into()],
    )
}

/// The newest 20 opening sets, drafts and posted, each with its reversal. The posted ones come first,
/// newest number first, so the active set is the first row.
pub fn opening_sets(company_id: &str) -> Stmt {
    stmt(
        format!(
            "SELECT {HEADER}, {REVERSAL} {HEADER_JOINS}
             WHERE e.company_id = ?1 AND e.id IN (
               SELECT id FROM journal_entries
                 WHERE company_id = ?1 AND status = 'posted' AND source_type = 'opening' AND source_id IS NOT NULL
               UNION ALL
               SELECT id FROM journal_entries WHERE company_id = ?1 AND status = 'draft' AND source_type = 'opening')
             ORDER BY e.ledger_seq DESC, e.drafted_at DESC, e.id DESC LIMIT 20"
        ),
        vec![company_id.into()],
    )
}

/// The lines of a draft as one JSON array: `account_id`, `account_version`, `contact_id`,
/// `contact_version`, `debit`, `credit` (decimal strings), `memo`, `document_ref` and `document_date`.
/// One statement inserts them all, joining each to the account (and contact) at the version the caller saw, so a reference that
/// changed, archived or belongs to another company inserts no line and the count guard fails.
pub struct Lines<'a> {
    pub json: &'a str,
    pub count: i64,
}

/// The lines of `json` that can still be drafted: the account (and contact) exists at the version the
/// caller saw and is active. `?c` and `?json` are placeholders already bound by the caller.
fn drafted_from(c: &str, json: &str) -> String {
    format!(
        "FROM json_each({json}) j
         JOIN accounts a ON a.company_id = {c} AND a.id = json_extract(j.value, '$.account_id')
           AND a.status = 'active' AND a.row_version = CAST(json_extract(j.value, '$.account_version') AS INTEGER)
         LEFT JOIN contacts p ON p.company_id = {c} AND p.id = json_extract(j.value, '$.contact_id')
           AND p.status = 'active' AND p.row_version = CAST(json_extract(j.value, '$.contact_version') AS INTEGER)
         WHERE json_extract(j.value, '$.contact_id') IS NULL OR p.id IS NOT NULL"
    )
}

fn insert_lines(actor: &Actor, entry: &str, lines: &Lines) -> Stmt {
    let mut b = Binder::new();
    let (c, e, json) = (b.bind(actor.company_id), b.bind(entry), b.bind(lines.json));
    let source = drafted_from(&c, &json);
    b.finish(format!(
        "INSERT INTO journal_lines
           (company_id, journal_entry_id, line_no, account_id, contact_id, debit_idr, credit_idr, memo,
            account_version, contact_version, account_code_snapshot, account_name_snapshot, contact_name_snapshot,
            document_ref, document_date)
         SELECT {c}, {e}, CAST(j.key AS INTEGER) + 1, a.id, p.id,
                CAST(json_extract(j.value, '$.debit') AS INTEGER), CAST(json_extract(j.value, '$.credit') AS INTEGER),
                COALESCE(json_extract(j.value, '$.memo'), ''), a.row_version, p.row_version,
                a.code, a.name_id, p.name_id,
                json_extract(j.value, '$.document_ref'), json_extract(j.value, '$.document_date')
         {source}"
    ))
}

/// Every line of the command still points at an active account (and contact) at the version it saw
/// (`guard:references`). It runs before any line is written.
fn lines_current<'a>(company: &'a str, lines: &'a Lines) -> Guard<'a> {
    guard_of("references", move |b| {
        let (c, json, n) = (b.bind(company), b.bind(lines.json), b.bind(lines.count));
        let source = drafted_from(&c, &json);
        format!("(SELECT count(*) {source}) = {n}")
    })
}

pub struct Ids<'a> {
    /// Random server id of this command. It is also the audit row id and the assertion group.
    pub command: &'a str,
    pub entry: &'a str,
}

/// What a draft command saves: the snapshot and digest of the revision it creates, and the retry key.
pub struct Saved<'a> {
    pub snapshot: &'a str,
    pub content_hash: &'a str,
    pub key: Key<'a>,
}

/// A new manual draft at version 1, with its lines.
pub fn create_draft(
    actor: &Actor,
    ids: &Ids,
    header: &Header,
    lines: &Lines,
    saved: &Saved,
) -> Vec<Stmt> {
    new_draft(actor, ids, "manual", None, header, lines, saved)
}

/// A new opening set draft. It is its own source, and `header.entry_date` is the cut-off.
pub fn create_opening(
    actor: &Actor,
    ids: &Ids,
    header: &Header,
    lines: &Lines,
    saved: &Saved,
) -> Vec<Stmt> {
    new_draft(actor, ids, "opening", Some(ids.entry), header, lines, saved)
}

fn new_draft(
    actor: &Actor,
    ids: &Ids,
    source_type: &str,
    source_id: Option<&str>,
    header: &Header,
    lines: &Lines,
    saved: &Saved,
) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, now, who) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.now),
        b.bind(actor.identity_id),
    );
    let (date, document, year, month, memo) = (
        b.bind(header.entry_date),
        b.bind(header.document_date),
        b.bind(header.period_year),
        b.bind(header.period_month),
        b.bind(header.memo),
    );
    let (source_type, source_id) = (b.bind(source_type), b.bind(source_id));
    let insert = b.finish(format!(
        "INSERT INTO journal_entries
           (company_id, id, status, entry_date, document_date, period_year, period_month, memo, source_type, source_id,
            drafted_by, drafted_at)
         VALUES ({c}, {e}, 'draft', {date}, {document}, {year}, {month}, {memo}, {source_type}, {source_id}, {who}, {now})"
    ));
    let mut statements = guarded(
        actor,
        ids.command,
        &[lines_current(actor.company_id, lines)],
    );
    statements.extend(ensure_period(
        actor,
        ids.command,
        header.period_year,
        header.period_month,
    ));
    statements.extend([
        insert,
        insert_lines(actor, ids.entry, lines),
        version_row(
            actor,
            ids.entry,
            "create",
            saved.snapshot,
            Some(saved.content_hash),
            None,
        ),
        wrote_one(ids.command, "version-write"),
        assertion(ids.command, &revision(actor.company_id, ids.entry, 1)),
        audit(actor, ids.command, ids.entry, "journal_create", None),
        wrote_one(ids.command, "audit-write"),
        command_receipt(actor, ids.entry, "create", &saved.key),
        wrote_one(ids.command, "command-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

/// Which guard of a create refuses now.
pub fn create_check(actor: &Actor, lines: &Lines) -> Stmt {
    check(actor, &[lines_current(actor.company_id, lines)])
}

/// Save a draft you wrote. It changes only while it is still at `expected_version`. `lines` is
/// `None` for a reversal draft, whose lines are fixed by the original.
pub fn save_draft(
    actor: &Actor,
    ids: &Ids,
    expected_version: i64,
    header: &Header,
    lines: Option<&Lines>,
    saved: &Saved,
) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, who, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.dec(expected_version),
    );
    let (date, document, year, month, memo) = (
        b.bind(header.entry_date),
        b.bind(header.document_date),
        b.bind(header.period_year),
        b.bind(header.period_month),
        b.bind(header.memo),
    );
    let update = b.finish(format!(
        "UPDATE journal_entries SET entry_date = {date}, document_date = {document}, period_year = {year},
           period_month = {month}, memo = {memo}, row_version = row_version + 1
         WHERE company_id = {c} AND id = {e} AND status = 'draft' AND row_version = {v} AND drafted_by = {who}"
    ));
    let mut statements = guarded(
        actor,
        ids.command,
        &draft_check_guards(actor, ids.entry, expected_version, lines),
    );
    statements.extend(ensure_period(
        actor,
        ids.command,
        header.period_year,
        header.period_month,
    ));
    statements.push(update);
    statements.push(wrote_one(ids.command, "header-write"));
    if let Some(lines) = lines {
        statements.push(stmt(
            "DELETE FROM journal_lines WHERE company_id = ?1 AND journal_entry_id = ?2",
            vec![actor.company_id.into(), ids.entry.into()],
        ));
        statements.push(insert_lines(actor, ids.entry, lines));
    }
    let next = expected_version.saturating_add(1);
    statements.extend([
        version_row(
            actor,
            ids.entry,
            "save",
            saved.snapshot,
            Some(saved.content_hash),
            None,
        ),
        wrote_one(ids.command, "version-write"),
        assertion(ids.command, &revision(actor.company_id, ids.entry, next)),
        audit(actor, ids.command, ids.entry, "journal_save", None),
        wrote_one(ids.command, "audit-write"),
        command_receipt(actor, ids.entry, "save", &saved.key),
        wrote_one(ids.command, "command-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

/// The draft guards, then (for a save with lines) that the lines can still be drafted.
fn draft_check_guards<'a>(
    actor: &'a Actor,
    entry: &'a str,
    version: i64,
    lines: Option<&'a Lines>,
) -> Vec<Guard<'a>> {
    let mut guards = draft_guards(actor, entry, version);
    guards.extend(lines.map(|lines| lines_current(actor.company_id, lines)));
    guards
}

/// Which guard of a save or discard refuses now: one column per guard, 1 when it holds.
pub fn draft_check(actor: &Actor, entry: &str, version: i64, lines: Option<&Lines>) -> Stmt {
    check(actor, &draft_check_guards(actor, entry, version, lines))
}

/// Discard a draft you wrote. Terminal: a discarded journal never comes back.
pub fn discard_draft(
    actor: &Actor,
    ids: &Ids,
    expected_version: i64,
    reason: &str,
    saved: &Saved,
) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, who, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.dec(expected_version),
    );
    let update = b.finish(format!(
        "UPDATE journal_entries SET status = 'discarded', row_version = row_version + 1
         WHERE company_id = {c} AND id = {e} AND status = 'draft' AND row_version = {v} AND drafted_by = {who}"
    ));
    let mut statements = guarded(
        actor,
        ids.command,
        &draft_guards(actor, ids.entry, expected_version),
    );
    statements.extend([
        update,
        wrote_one(ids.command, "header-write"),
        version_row(
            actor,
            ids.entry,
            "discard",
            saved.snapshot,
            None,
            Some(reason),
        ),
        wrote_one(ids.command, "version-write"),
        audit(
            actor,
            ids.command,
            ids.entry,
            "journal_discard",
            Some(reason),
        ),
        wrote_one(ids.command, "audit-write"),
        command_receipt(actor, ids.entry, "discard", &saved.key),
        wrote_one(ids.command, "command-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

pub struct NewReversal<'a> {
    pub original: &'a str,
    pub entry_date: &'a str,
    pub period_year: i64,
    pub period_month: i64,
    pub memo: &'a str,
}

fn reversal_guards<'a>(company: &'a str, original: &'a str) -> Vec<Guard<'a>> {
    vec![
        guard_of("original", move |b| {
            let (c, o) = (b.bind(company), b.bind(original));
            format!(
                "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {o}
                   AND status = 'posted' AND source_type <> 'reversal')"
            )
        }),
        guard_of("reversal", move |b| {
            let (c, o) = (b.bind(company), b.bind(original));
            format!(
                "NOT EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND reversal_of_entry_id = {o}
                   AND status IN ('draft', 'posted'))"
            )
        }),
    ]
}

/// Which guard of a reversal refuses now.
pub fn reversal_check(actor: &Actor, original: &str) -> Stmt {
    check(actor, &reversal_guards(actor.company_id, original))
}

/// A draft that swaps the lines of a posted journal. It does not post and does not touch the original.
/// Each line keeps the original's names and memo and takes the account's and contact's current version,
/// so a later change to either still stops the post.
pub fn create_reversal(actor: &Actor, ids: &Ids, new: &NewReversal, saved: &Saved) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, o, now, who) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(new.original),
        b.bind(actor.now),
        b.bind(actor.identity_id),
    );
    let (date, year, month, memo) = (
        b.bind(new.entry_date),
        b.bind(new.period_year),
        b.bind(new.period_month),
        b.bind(new.memo),
    );
    let header = b.finish(format!(
        "INSERT INTO journal_entries
           (company_id, id, status, entry_date, period_year, period_month, memo, source_type, source_id,
            reversal_of_entry_id, drafted_by, drafted_at)
         VALUES ({c}, {e}, 'draft', {date}, {year}, {month}, {memo}, 'reversal', {o}, {o}, {who}, {now})"
    ));
    let mut b = Binder::new();
    let (c, e, o) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(new.original),
    );
    let swapped = b.finish(format!(
        "INSERT INTO journal_lines
           (company_id, journal_entry_id, line_no, account_id, contact_id, debit_idr, credit_idr, memo,
            account_version, contact_version, account_code_snapshot, account_name_snapshot, contact_name_snapshot,
            document_ref, document_date)
         SELECT {c}, {e}, l.line_no, l.account_id, l.contact_id, l.credit_idr, l.debit_idr, l.memo,
                a.row_version, p.row_version, l.account_code_snapshot, l.account_name_snapshot, l.contact_name_snapshot,
                l.document_ref, l.document_date
         FROM journal_lines l
         JOIN accounts a ON a.company_id = l.company_id AND a.id = l.account_id
         LEFT JOIN contacts p ON p.company_id = l.company_id AND p.id = l.contact_id
         WHERE l.company_id = {c} AND l.journal_entry_id = {o}"
    ));
    let mut statements = guarded(
        actor,
        ids.command,
        &reversal_guards(actor.company_id, new.original),
    );
    statements.extend(ensure_period(
        actor,
        ids.command,
        new.period_year,
        new.period_month,
    ));
    statements.extend([
        header,
        swapped,
        version_row(
            actor,
            ids.entry,
            "reverse",
            saved.snapshot,
            Some(saved.content_hash),
            None,
        ),
        wrote_one(ids.command, "version-write"),
        assertion(ids.command, &revision(actor.company_id, ids.entry, 1)),
        audit(actor, ids.command, ids.entry, "journal_reverse", None),
        wrote_one(ids.command, "audit-write"),
        command_receipt(actor, ids.entry, "reverse", &saved.key),
        wrote_one(ids.command, "command-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

pub struct PostCommand<'a> {
    pub ids: &'a Ids<'a>,
    /// Saved row version of the draft being promoted.
    pub version: i64,
    /// Row version of `ledger_settings` that the maker-checker decision was taken with.
    pub settings_version: i64,
    pub key: &'a str,
    /// Roles that hold the draft right: with solo mode they let an author post their own draft.
    pub draft_roles: &'a [&'a str],
}

fn post_guards<'a>(actor: &'a Actor, command: &'a PostCommand) -> Vec<Guard<'a>> {
    let (c, e) = (actor.company_id, command.ids.entry);
    let mut guards = vec![guard_of("draft", move |b| {
        let (c, e, v) = (b.bind(c), b.bind(e), b.dec(command.version));
        format!(
            "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e}
               AND status = 'draft' AND row_version = {v} AND currency = 'IDR')"
        )
    })];
    guards.push(version_limit(c, e));
    guards.push(guard_of("counter-limit", move |b| {
        let c = b.bind(c);
        format!("(SELECT last_seq FROM ledger_counters WHERE company_id = {c}) < {I64_MAX}")
    }));
    // Posting needs the month's periods row to exist and be open: a locked month is closed, a month
    // nobody opened has no row (drafting opens it).
    guards.push(guard_of("period", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        format!(
            "EXISTS (SELECT 1 FROM journal_entries j JOIN periods p ON p.company_id = j.company_id
               AND p.period_year = j.period_year AND p.period_month = j.period_month
               WHERE j.company_id = {c} AND j.id = {e} AND p.status = 'open')"
        )
    }));
    guards.push(guard_of("maker", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        let (sv, who, membership) = (
            b.dec(command.settings_version),
            b.bind(actor.identity_id),
            b.bind(actor.membership_id),
        );
        format!(
            "EXISTS (SELECT 1 FROM journal_entries j JOIN ledger_settings s ON s.company_id = j.company_id
               WHERE j.company_id = {c} AND j.id = {e} AND s.row_version = {sv}
                 AND (j.drafted_by <> {who} OR (s.solo_override = 1 AND EXISTS (
                   SELECT 1 FROM membership_roles r WHERE r.company_id = {c} AND r.membership_id = {membership}
                     AND r.status = 'active' AND r.role IN ({roles})))))",
            roles = role_list(command.draft_roles),
        )
    }));
    guards.push(guard_of("balance", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        format!(
            "COALESCE((SELECT count(*) >= 2 AND sum(debit_idr) = sum(credit_idr) AND sum(debit_idr) > 0
               FROM journal_lines WHERE company_id = {c} AND journal_entry_id = {e}), 0)"
        )
    }));
    // One active opening set.
    guards.push(guard_of("opening", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        let active = active_sets(&c);
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_entries h WHERE h.company_id = {c} AND h.id = {e}
               AND h.source_type = 'opening' AND EXISTS (SELECT 1 {active}))"
        )
    }));
    // Nothing is posted on or before a new cut-off.
    guards.push(guard_of("opening-date", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        let blocks = blocks("h.entry_date");
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_entries h CROSS JOIN journal_entries m
               WHERE h.company_id = {c} AND h.id = {e} AND h.source_type = 'opening'
                 AND m.company_id = h.company_id AND {blocks})"
        )
    }));
    // Every other journal comes after the active cut-off, except the reversal of a set.
    guards.push(guard_of("cutoff", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        let active = active_sets(&c);
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_entries h WHERE h.company_id = {c} AND h.id = {e}
               AND h.source_type <> 'opening'
               AND NOT EXISTS (SELECT 1 FROM journal_entries s WHERE s.company_id = h.company_id
                 AND s.id = h.reversal_of_entry_id AND s.source_type = 'opening')
               AND EXISTS (SELECT 1 {active} AND o.entry_date >= h.entry_date))"
        )
    }));
    guards.push(guard_of("references", move |b| {
        let (c, e) = (b.bind(c), b.bind(e));
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_lines l
               LEFT JOIN accounts a ON a.company_id = l.company_id AND a.id = l.account_id
               LEFT JOIN contacts p ON p.company_id = l.company_id AND p.id = l.contact_id
               WHERE l.company_id = {c} AND l.journal_entry_id = {e}
                 AND (a.id IS NULL OR a.status <> 'active' OR a.row_version <> l.account_version
                   OR EXISTS (SELECT 1 FROM accounts child WHERE child.company_id = a.company_id AND child.parent_id = a.id)
                   OR (a.control_subledger IN ('ar', 'ap') AND l.contact_id IS NULL)
                   OR (l.contact_id IS NOT NULL AND (p.id IS NULL OR p.status <> 'active' OR p.row_version <> l.contact_version))))"
        )
    }));
    guards.push(revision(c, e, command.version));
    guards
}

/// Which guard of a post refuses now: one column per guard, 1 when it holds.
pub fn post_check(actor: &Actor, command: &PostCommand) -> Stmt {
    check(actor, &post_guards(actor, command))
}

/// Promote the saved draft: guards, promotion with the next number, counter + 1, receipt, version row,
/// audit. Nothing is allocated outside this batch, so a failure anywhere leaves the counter where it was.
/// The receipt digest and the snapshot come from the saved revision, which the `revision` guard has
/// just matched against the stored lines.
pub fn post(actor: &Actor, command: &PostCommand) -> Vec<Stmt> {
    let ids = command.ids;
    let mut b = Binder::new();
    let (c, e, who, now, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.bind(actor.now),
        b.dec(command.version),
    );
    let promote = b.finish(format!(
        "UPDATE journal_entries SET status = 'posted', posted_by = {who}, posted_at = {now},
           self_posted = (drafted_by = {who}), row_version = row_version + 1,
           ledger_seq = (SELECT last_seq + 1 FROM ledger_counters WHERE company_id = {c})
         WHERE company_id = {c} AND id = {e} AND status = 'draft' AND row_version = {v}"
    ));
    // The counter follows the promoted journal: its trigger accepts only a number a posted journal holds.
    let counter = stmt(
        "UPDATE ledger_counters SET last_seq = last_seq + 1 WHERE company_id = ?1",
        vec![actor.company_id.into()],
    );
    let mut b = Binder::new();
    let (c, e, key, v, who, now) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(command.key),
        b.dec(command.version),
        b.bind(actor.identity_id),
        b.bind(actor.now),
    );
    let receipt = b.finish(format!(
        "INSERT INTO post_receipts (company_id, idempotency_key, entry_id, expected_version, payload_hash, ledger_seq, actor_id, at)
         SELECT {c}, {key}, e.id, {v}, s.content_hash, e.ledger_seq, {who}, {now}
         FROM journal_entries e
         JOIN journal_versions s ON s.company_id = e.company_id AND s.entry_id = e.id AND s.version = {v}
         WHERE e.company_id = {c} AND e.id = {e}"
    ));
    // The snapshot of the post is the saved revision with the poster, the self-approval mark and the number.
    let version = {
        let mut b = Binder::new();
        let (c, e, v, now, who) = (
            b.bind(actor.company_id),
            b.bind(ids.entry),
            b.dec(command.version),
            b.bind(actor.now),
            b.bind(actor.identity_id),
        );
        b.finish(format!(
            "INSERT INTO journal_versions (company_id, entry_id, version, action, snapshot_json, content_hash, actor_id, at, reason)
             SELECT e.company_id, e.id, e.row_version, 'post',
                    json_set(s.snapshot_json, '$.status', 'posted', '$.posted_by', e.posted_by, '$.posted_at', e.posted_at,
                             '$.self_posted', json(CASE WHEN e.self_posted = 1 THEN 'true' ELSE 'false' END),
                             '$.ledger_seq', CAST(e.ledger_seq AS TEXT)),
                    NULL, {who}, {now}, NULL
             FROM journal_entries e
             JOIN journal_versions s ON s.company_id = e.company_id AND s.entry_id = e.id AND s.version = {v}
             WHERE e.company_id = {c} AND e.id = {e}"
        ))
    };
    let mut statements = guarded(actor, ids.command, &post_guards(actor, command));
    statements.extend([
        promote,
        wrote_one(ids.command, "promotion-write"),
        counter,
        wrote_one(ids.command, "counter-write"),
        receipt,
        wrote_one(ids.command, "receipt-write"),
        version,
        wrote_one(ids.command, "version-write"),
        audit(actor, ids.command, ids.entry, "journal_post", None),
        wrote_one(ids.command, "audit-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

const HEADER: &str = "e.id AS id, e.status AS status, CAST(e.row_version AS TEXT) AS row_version,
       e.entry_date AS entry_date, e.document_date AS document_date, e.memo AS memo,
       e.source_type AS source_type, e.source_id AS source_id, e.reversal_of_entry_id AS reversal_of_entry_id,
       e.drafted_by AS drafted_by, d.name AS drafted_by_name, e.drafted_at AS drafted_at,
       e.posted_by AS posted_by, p.name AS posted_by_name, e.posted_at AS posted_at,
       e.self_posted AS self_posted, CAST(e.ledger_seq AS TEXT) AS ledger_seq,
       (SELECT CAST(sum(l.debit_idr) AS TEXT) FROM journal_lines l
         WHERE l.company_id = e.company_id AND l.journal_entry_id = e.id) AS total,
       (SELECT count(*) FROM journal_lines l
         WHERE l.company_id = e.company_id AND l.journal_entry_id = e.id) AS line_count";

const HEADER_JOINS: &str = "FROM journal_entries e
       LEFT JOIN identities d ON d.id = e.drafted_by
       LEFT JOIN identities p ON p.id = e.posted_by";

/// The reversal (draft or posted) that points at the entry `e`, if any.
const REVERSAL: &str = "(SELECT r.id FROM journal_entries r WHERE r.company_id = e.company_id
         AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_id,
       (SELECT r.status FROM journal_entries r WHERE r.company_id = e.company_id
         AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_status,
       (SELECT CAST(r.ledger_seq AS TEXT) FROM journal_entries r WHERE r.company_id = e.company_id
         AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_seq";

/// One journal with its reversal, and for a reversal the type and date of the journal it reverses.
pub fn get(company_id: &str, id: &str) -> Stmt {
    stmt(
        format!(
            "SELECT {HEADER}, {REVERSAL},
               (SELECT o.source_type FROM journal_entries o WHERE o.company_id = e.company_id
                  AND o.id = e.reversal_of_entry_id) AS original_source_type,
               (SELECT o.entry_date FROM journal_entries o WHERE o.company_id = e.company_id
                  AND o.id = e.reversal_of_entry_id) AS original_entry_date
             {HEADER_JOINS} WHERE e.company_id = ?1 AND e.id = ?2"
        ),
        vec![company_id.into(), id.into()],
    )
}

/// How many lines a journal has and their debit and credit totals, as text: what a post checks before it
/// writes, without reading every line (the guards of the write batch still check them in SQL).
pub fn line_totals(company_id: &str, id: &str) -> Stmt {
    stmt(
        "SELECT count(*) AS line_count, CAST(COALESCE(sum(debit_idr), 0) AS TEXT) AS debit,
                CAST(COALESCE(sum(credit_idr), 0) AS TEXT) AS credit
         FROM journal_lines WHERE company_id = ?1 AND journal_entry_id = ?2",
        vec![company_id.into(), id.into()],
    )
}

/// The lines as saved: names are the ones copied when the line was drafted.
pub fn lines(company_id: &str, id: &str) -> Stmt {
    stmt(
        "SELECT l.line_no AS line_no, l.account_id AS account_id, l.account_code_snapshot AS account_code,
                l.account_name_snapshot AS account_name, l.contact_id AS contact_id,
                l.contact_name_snapshot AS contact_name, CAST(l.debit_idr AS TEXT) AS debit,
                CAST(l.credit_idr AS TEXT) AS credit, l.memo AS memo,
                l.document_ref AS document_ref, l.document_date AS document_date
         FROM journal_lines l WHERE l.company_id = ?1 AND l.journal_entry_id = ?2 ORDER BY l.line_no",
        vec![company_id.into(), id.into()],
    )
}

/// Journals of one status, newest date first. `after` is the (date, id) of the last row of the previous page.
pub fn list(company_id: &str, status: &str, after: Option<(&str, &str)>, limit: usize) -> Stmt {
    let (cursor, mut params) = match after {
        Some((date, id)) => (
            "AND (e.entry_date, e.id) < (?3, ?4)",
            vec![company_id.into(), status.into(), date.into(), id.into()],
        ),
        None => ("", vec![company_id.into(), status.into()]),
    };
    let limit_at = params.len() + 1;
    params.push(Param::Int(limit as i64 + 1));
    stmt(
        format!(
            "SELECT {HEADER} {HEADER_JOINS}
             WHERE e.company_id = ?1 AND e.status = ?2 {cursor}
             ORDER BY e.entry_date DESC, e.id DESC LIMIT ?{limit_at}"
        ),
        params,
    )
}

/// Accounts and contacts named by a draft, in one read: `kind` is `account` or `contact`.
/// `is_group` says an account has children (it cannot take a line).
pub fn references(company_id: &str, account_ids_json: &str, contact_ids_json: &str) -> Stmt {
    stmt(
        "SELECT 'account' AS kind, a.id AS id, a.code AS code, a.name_id AS name, a.status AS status,
                CAST(a.row_version AS TEXT) AS version, a.control_subledger AS control,
                EXISTS (SELECT 1 FROM accounts child WHERE child.company_id = a.company_id AND child.parent_id = a.id) AS is_group
         FROM accounts a WHERE a.company_id = ?1 AND a.id IN (SELECT value FROM json_each(?2))
         UNION ALL
         SELECT 'contact', p.id, '', p.name_id, p.status, CAST(p.row_version AS TEXT), 'none', 0
         FROM contacts p WHERE p.company_id = ?1 AND p.id IN (SELECT value FROM json_each(?3))",
        vec![company_id.into(), account_ids_json.into(), contact_ids_json.into()],
    )
}

/// The receipt of a post under this key, if there is one.
pub fn receipt(company_id: &str, key: &str) -> Stmt {
    stmt(
        "SELECT entry_id, CAST(expected_version AS TEXT) AS expected_version, payload_hash,
                CAST(ledger_seq AS TEXT) AS ledger_seq, actor_id
         FROM post_receipts WHERE company_id = ?1 AND idempotency_key = ?2",
        vec![company_id.into(), key.into()],
    )
}

/// What an earlier command under this key did, if there is one: the stored result of a create, save,
/// discard or reversal, or, for a key a post took, a row with action `post` and no result (so a request
/// of any other action finds the key claimed and refuses it).
pub fn command(company_id: &str, key: &str) -> Stmt {
    stmt(
        "SELECT action, entry_id, payload_hash, result_json
         FROM journal_commands WHERE company_id = ?1 AND idempotency_key = ?2
         UNION ALL
         SELECT 'post', entry_id, payload_hash, ''
         FROM post_receipts WHERE company_id = ?1 AND idempotency_key = ?2",
        vec![company_id.into(), key.into()],
    )
}
