//! Persistence adapters for general journal entries (`journal`).
//!
//! Every write is one D1 batch (one transaction). Its statements are guards and writes in order:
//! a guard is a row in `posting_assertions` whose `ok` is a predicate, so a false predicate aborts
//! the whole batch with `guard:<name>` and nothing is kept, not even the counter. A write that
//! must have changed one row is followed by a `*-write` guard on `changes()`. Reads run before the
//! batch to validate and to build the saved-content hash; the batch checks the same things again.
//! The last statement of each batch is a SELECT of the entry, which the caller reads.

use crate::batch::{Actor, Entity, Param, Stmt, guard, history, stmt};

pub const MIGRATION_SQL: &str = include_str!("../../migrations/0004_journals.sql");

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

/// Bound values of one statement, numbered in the order they are added.
struct Binder(Vec<Param>);

impl Binder {
    fn new() -> Self {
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

    fn bind(&mut self, value: impl Into<Param>) -> String {
        self.0.push(value.into());
        format!("?{}", self.0.len())
    }

    fn finish(self, sql: String) -> Stmt {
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

/// A guard: `predicate` must be true (a bare comparison or EXISTS) or the batch aborts as `guard:<name>`.
fn assertion(command: &str, name: &str, predicate: impl FnOnce(&mut Binder) -> String) -> Stmt {
    let mut b = Binder::new();
    let id = b.bind(command);
    let predicate = predicate(&mut b);
    b.finish(format!(
        "INSERT INTO posting_assertions (command_id, guard, ok) VALUES ({id}, '{name}', {predicate})"
    ))
}

/// The statement before this one changed exactly one row.
fn wrote_one(command: &str, name: &str) -> Stmt {
    assertion(command, name, |_| "changes() = 1".to_string())
}

/// The actor still holds the session, membership, subscription and one of `actor.roles`.
fn auth(actor: &Actor, command: &str) -> Stmt {
    let mut b = Binder::head(actor);
    let id = b.bind(command);
    b.finish(format!(
        "INSERT INTO posting_assertions (command_id, guard, ok) VALUES ({id}, 'auth', {})",
        guard(actor.roles)
    ))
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

fn entry_result(company_id: &str, entry: &str) -> Stmt {
    stmt(ENTRY_RESULT, vec![company_id.into(), entry.into()])
}

/// Immutable version row of the entry as it is now, with the final `row_version`.
fn version_row(
    actor: &Actor,
    entry: &str,
    action: &str,
    snapshot: &str,
    reason: Option<&str>,
) -> Stmt {
    let mut b = Binder::new();
    let (c, e, a, now) = (
        b.bind(actor.company_id),
        b.bind(entry),
        b.bind(action),
        b.bind(actor.now),
    );
    let (snapshot, who, reason) = (b.bind(snapshot), b.bind(actor.identity_id), b.bind(reason));
    b.finish(format!(
        "INSERT INTO journal_versions (company_id, entry_id, version, action, snapshot_json, actor_id, at, reason)
         SELECT company_id, id, row_version, {a}, {snapshot}, {who}, {now}, {reason}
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

/// The draft is at `version` (a stale or finished draft fails as `guard:draft`) and the actor wrote it
/// (`guard:author`).
fn draft_guards(actor: &Actor, command: &str, entry: &str, version: i64) -> Vec<Stmt> {
    let (c, e) = (actor.company_id.to_string(), entry.to_string());
    let author = actor.identity_id.to_string();
    vec![
        assertion(command, "draft", |b| {
            let (c, e, v) = (b.bind(c.as_str()), b.bind(e.as_str()), b.bind(version));
            format!(
                "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e}
                   AND status = 'draft' AND row_version = {v})"
            )
        }),
        assertion(command, "author", |b| {
            let (c, e, a) = (
                b.bind(c.as_str()),
                b.bind(e.as_str()),
                b.bind(author.as_str()),
            );
            format!(
                "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e} AND drafted_by = {a})"
            )
        }),
    ]
}

pub struct Header<'a> {
    pub entry_date: &'a str,
    pub document_date: Option<&'a str>,
    pub period_year: i64,
    pub period_month: i64,
    pub memo: &'a str,
}

/// The lines of a draft as one JSON array: `account_id`, `account_version`, `contact_id`,
/// `contact_version`, `debit`, `credit` (decimal strings) and `memo`. One statement inserts them all,
/// joining each to the account (and contact) at the version the caller saw, so a reference that
/// changed, archived or belongs to another company inserts no line and the count guard fails.
pub struct Lines<'a> {
    pub json: &'a str,
    pub count: i64,
}

fn insert_lines(actor: &Actor, entry: &str, lines: &Lines) -> Stmt {
    let mut b = Binder::new();
    let (c, e, json) = (b.bind(actor.company_id), b.bind(entry), b.bind(lines.json));
    b.finish(format!(
        "INSERT INTO journal_lines
           (company_id, journal_entry_id, line_no, account_id, contact_id, debit_idr, credit_idr, memo,
            account_version, contact_version, account_code_snapshot, account_name_snapshot, contact_name_snapshot)
         SELECT {c}, {e}, CAST(j.key AS INTEGER) + 1, a.id, p.id,
                CAST(json_extract(j.value, '$.debit') AS INTEGER), CAST(json_extract(j.value, '$.credit') AS INTEGER),
                COALESCE(json_extract(j.value, '$.memo'), ''), a.row_version, p.row_version,
                a.code, a.name_id, p.name_id
         FROM json_each({json}) j
         JOIN accounts a ON a.company_id = {c} AND a.id = json_extract(j.value, '$.account_id')
           AND a.status = 'active' AND a.row_version = CAST(json_extract(j.value, '$.account_version') AS INTEGER)
         LEFT JOIN contacts p ON p.company_id = {c} AND p.id = json_extract(j.value, '$.contact_id')
           AND p.status = 'active' AND p.row_version = CAST(json_extract(j.value, '$.contact_version') AS INTEGER)
         WHERE json_extract(j.value, '$.contact_id') IS NULL OR p.id IS NOT NULL"
    ))
}

fn lines_stored(command: &str, company_id: &str, entry: &str, count: i64) -> Stmt {
    assertion(command, "lines", |b| {
        let (c, e, n) = (b.bind(company_id), b.bind(entry), b.bind(count));
        format!(
            "(SELECT count(*) FROM journal_lines WHERE company_id = {c} AND journal_entry_id = {e}) = {n}"
        )
    })
}

pub struct Ids<'a> {
    /// Random server id of this command. It is also the audit row id and the assertion group.
    pub command: &'a str,
    pub entry: &'a str,
}

/// A new manual draft at version 1, with its lines.
pub fn create_draft(
    actor: &Actor,
    ids: &Ids,
    header: &Header,
    lines: &Lines,
    snapshot: &str,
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
    let insert = b.finish(format!(
        "INSERT INTO journal_entries
           (company_id, id, status, entry_date, document_date, period_year, period_month, memo, source_type, drafted_by, drafted_at)
         VALUES ({c}, {e}, 'draft', {date}, {document}, {year}, {month}, {memo}, 'manual', {who}, {now})"
    ));
    vec![
        auth(actor, ids.command),
        insert,
        insert_lines(actor, ids.entry, lines),
        lines_stored(ids.command, actor.company_id, ids.entry, lines.count),
        version_row(actor, ids.entry, "create", snapshot, None),
        wrote_one(ids.command, "version-write"),
        audit(actor, ids.command, ids.entry, "journal_create", None),
        wrote_one(ids.command, "audit-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]
}

/// Save a draft you wrote. It changes only while it is still at `expected_version`. `lines` is
/// `None` for a reversal draft, whose lines are fixed by the original.
pub fn save_draft(
    actor: &Actor,
    ids: &Ids,
    expected_version: i64,
    header: &Header,
    lines: Option<&Lines>,
    snapshot: &str,
) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, who, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.bind(expected_version),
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
    let mut statements = vec![auth(actor, ids.command)];
    statements.extend(draft_guards(
        actor,
        ids.command,
        ids.entry,
        expected_version,
    ));
    statements.push(update);
    statements.push(wrote_one(ids.command, "header-write"));
    if let Some(lines) = lines {
        statements.push(stmt(
            "DELETE FROM journal_lines WHERE company_id = ?1 AND journal_entry_id = ?2",
            vec![actor.company_id.into(), ids.entry.into()],
        ));
        statements.push(insert_lines(actor, ids.entry, lines));
        statements.push(lines_stored(
            ids.command,
            actor.company_id,
            ids.entry,
            lines.count,
        ));
    }
    statements.extend([
        version_row(actor, ids.entry, "save", snapshot, None),
        wrote_one(ids.command, "version-write"),
        audit(actor, ids.command, ids.entry, "journal_save", None),
        wrote_one(ids.command, "audit-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]);
    statements
}

/// Discard a draft you wrote. Terminal: a discarded journal never comes back.
pub fn discard_draft(
    actor: &Actor,
    ids: &Ids,
    expected_version: i64,
    reason: &str,
    snapshot: &str,
) -> Vec<Stmt> {
    let mut b = Binder::new();
    let (c, e, who, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.bind(expected_version),
    );
    let update = b.finish(format!(
        "UPDATE journal_entries SET status = 'discarded', row_version = row_version + 1
         WHERE company_id = {c} AND id = {e} AND status = 'draft' AND row_version = {v} AND drafted_by = {who}"
    ));
    let mut statements = vec![auth(actor, ids.command)];
    statements.extend(draft_guards(
        actor,
        ids.command,
        ids.entry,
        expected_version,
    ));
    statements.extend([
        update,
        wrote_one(ids.command, "header-write"),
        version_row(actor, ids.entry, "discard", snapshot, Some(reason)),
        wrote_one(ids.command, "version-write"),
        audit(
            actor,
            ids.command,
            ids.entry,
            "journal_discard",
            Some(reason),
        ),
        wrote_one(ids.command, "audit-write"),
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
    pub line_count: i64,
}

/// A draft that swaps the lines of a posted journal. It does not post and does not touch the original.
/// Each line keeps the original's names and memo and takes the account's and contact's current version,
/// so a later change to either still stops the post.
pub fn create_reversal(actor: &Actor, ids: &Ids, new: &NewReversal, snapshot: &str) -> Vec<Stmt> {
    let original = new.original.to_string();
    let c = actor.company_id.to_string();
    let posted = assertion(ids.command, "original", |b| {
        let (c, o) = (b.bind(c.as_str()), b.bind(original.as_str()));
        format!(
            "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {o}
               AND status = 'posted' AND source_type <> 'reversal')"
        )
    });
    let single = assertion(ids.command, "reversal", |b| {
        let (c, o) = (b.bind(c.as_str()), b.bind(original.as_str()));
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND reversal_of_entry_id = {o}
               AND status IN ('draft', 'posted'))"
        )
    });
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
            account_version, contact_version, account_code_snapshot, account_name_snapshot, contact_name_snapshot)
         SELECT {c}, {e}, l.line_no, l.account_id, l.contact_id, l.credit_idr, l.debit_idr, l.memo,
                a.row_version, p.row_version, l.account_code_snapshot, l.account_name_snapshot, l.contact_name_snapshot
         FROM journal_lines l
         JOIN accounts a ON a.company_id = l.company_id AND a.id = l.account_id
         LEFT JOIN contacts p ON p.company_id = l.company_id AND p.id = l.contact_id
         WHERE l.company_id = {c} AND l.journal_entry_id = {o}"
    ));
    vec![
        auth(actor, ids.command),
        posted,
        single,
        header,
        swapped,
        lines_stored(ids.command, actor.company_id, ids.entry, new.line_count),
        version_row(actor, ids.entry, "reverse", snapshot, None),
        wrote_one(ids.command, "version-write"),
        audit(actor, ids.command, ids.entry, "journal_reverse", None),
        wrote_one(ids.command, "audit-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]
}

pub struct PostCommand<'a> {
    pub ids: &'a Ids<'a>,
    /// Saved row version of the draft being promoted.
    pub version: i64,
    /// Row version of `ledger_settings` that the maker-checker decision was taken with.
    pub settings_version: i64,
    pub key: &'a str,
    pub payload_hash: &'a str,
    /// Posted snapshot with a null sequence. The batch writes the number into it.
    pub snapshot: &'a str,
    /// Roles that hold the draft right: with solo mode they let an author post their own draft.
    pub draft_roles: &'a [&'a str],
}

/// Promote the saved draft: guards, counter + 1, promotion, receipt, version row, audit. Nothing is
/// allocated outside this batch, so a failure anywhere leaves the counter where it was.
pub fn post(actor: &Actor, command: &PostCommand) -> Vec<Stmt> {
    let ids = command.ids;
    let (c, e) = (actor.company_id.to_string(), ids.entry.to_string());
    let guard_for = |name: &str, build: &dyn Fn(&mut Binder, &str, &str) -> String| {
        assertion(ids.command, name, |b| {
            let (cb, eb) = (b.bind(c.as_str()), b.bind(e.as_str()));
            build(b, &cb, &eb)
        })
    };
    let draft = guard_for("draft", &|b, c, e| {
        let v = b.bind(command.version);
        format!(
            "EXISTS (SELECT 1 FROM journal_entries WHERE company_id = {c} AND id = {e}
               AND status = 'draft' AND row_version = {v} AND currency = 'IDR')"
        )
    });
    // A month with no periods row is open. Only a locked month stops a post.
    let period = guard_for("period", &|_, c, e| {
        format!(
            "NOT EXISTS (SELECT 1 FROM journal_entries j JOIN periods p ON p.company_id = j.company_id
               AND p.period_year = j.period_year AND p.period_month = j.period_month
               WHERE j.company_id = {c} AND j.id = {e} AND p.status = 'locked')"
        )
    });
    let maker = guard_for("maker", &|b, c, e| {
        let (sv, who, membership) = (
            b.bind(command.settings_version),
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
    });
    let balance = guard_for("balance", &|_, c, e| {
        format!(
            "COALESCE((SELECT count(*) >= 2 AND sum(debit_idr) = sum(credit_idr) AND sum(debit_idr) > 0
               FROM journal_lines WHERE company_id = {c} AND journal_entry_id = {e}), 0)"
        )
    });
    let references = guard_for("references", &|_, c, e| {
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
    });
    let counter = stmt(
        "UPDATE ledger_counters SET last_seq = last_seq + 1
         WHERE company_id = ?1 AND last_seq < 9223372036854775807",
        vec![actor.company_id.into()],
    );
    let mut b = Binder::new();
    let (c, e, who, now, v) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(actor.identity_id),
        b.bind(actor.now),
        b.bind(command.version),
    );
    let promote = b.finish(format!(
        "UPDATE journal_entries SET status = 'posted', posted_by = {who}, posted_at = {now},
           self_posted = (drafted_by = {who}), row_version = row_version + 1,
           ledger_seq = (SELECT last_seq FROM ledger_counters WHERE company_id = {c})
         WHERE company_id = {c} AND id = {e} AND status = 'draft' AND row_version = {v}"
    ));
    let mut b = Binder::new();
    let (c, e, key, v, hash, who, now) = (
        b.bind(actor.company_id),
        b.bind(ids.entry),
        b.bind(command.key),
        b.bind(command.version),
        b.bind(command.payload_hash),
        b.bind(actor.identity_id),
        b.bind(actor.now),
    );
    let receipt = b.finish(format!(
        "INSERT INTO post_receipts (company_id, idempotency_key, entry_id, expected_version, payload_hash, ledger_seq, actor_id, at)
         SELECT {c}, {key}, {e}, {v}, {hash}, ledger_seq, {who}, {now}
         FROM journal_entries WHERE company_id = {c} AND id = {e}"
    ));
    // The snapshot is the saved content with the number the counter gave.
    let version = {
        let mut b = Binder::new();
        let (c, e, now, snapshot, who) = (
            b.bind(actor.company_id),
            b.bind(ids.entry),
            b.bind(actor.now),
            b.bind(command.snapshot),
            b.bind(actor.identity_id),
        );
        b.finish(format!(
            "INSERT INTO journal_versions (company_id, entry_id, version, action, snapshot_json, actor_id, at, reason)
             SELECT company_id, id, row_version, 'post', json_set({snapshot}, '$.ledger_seq', CAST(ledger_seq AS TEXT)),
                    {who}, {now}, NULL
             FROM journal_entries WHERE company_id = {c} AND id = {e}"
        ))
    };
    vec![
        auth(actor, ids.command),
        draft,
        period,
        maker,
        balance,
        references,
        counter,
        wrote_one(ids.command, "counter-write"),
        promote,
        wrote_one(ids.command, "promotion-write"),
        receipt,
        wrote_one(ids.command, "receipt-write"),
        version,
        wrote_one(ids.command, "version-write"),
        audit(actor, ids.command, ids.entry, "journal_post", None),
        wrote_one(ids.command, "audit-write"),
        cleanup(ids.command),
        entry_result(actor.company_id, ids.entry),
    ]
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

/// One journal with the reversal (draft or posted) that points at it, if any.
pub fn get(company_id: &str, id: &str) -> Stmt {
    stmt(
        format!(
            "SELECT {HEADER},
               (SELECT r.id FROM journal_entries r WHERE r.company_id = e.company_id
                  AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_id,
               (SELECT r.status FROM journal_entries r WHERE r.company_id = e.company_id
                  AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_status,
               (SELECT CAST(r.ledger_seq AS TEXT) FROM journal_entries r WHERE r.company_id = e.company_id
                  AND r.reversal_of_entry_id = e.id AND r.status IN ('draft', 'posted')) AS reversal_seq
             {HEADER_JOINS} WHERE e.company_id = ?1 AND e.id = ?2"
        ),
        vec![company_id.into(), id.into()],
    )
}

/// The lines as saved: names are the ones copied when the line was drafted.
pub fn lines(company_id: &str, id: &str) -> Stmt {
    stmt(
        "SELECT l.line_no AS line_no, l.account_id AS account_id, l.account_code_snapshot AS account_code,
                l.account_name_snapshot AS account_name, l.contact_id AS contact_id,
                l.contact_name_snapshot AS contact_name, CAST(l.debit_idr AS TEXT) AS debit,
                CAST(l.credit_idr AS TEXT) AS credit, l.memo AS memo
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
