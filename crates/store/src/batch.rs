//! Guarded write batches for the ledger reference records.
//!
//! Every mutation is three statements that run in one D1 batch (one transaction):
//!   1. the write, which carries the compare-and-set on `row_version` and rechecks the actor's
//!      session, membership, role and subscription inside SQL;
//!   2. the immutable revision, inserted only when statement 1 changed a row;
//!   3. the audit row, inserted only when statement 2 inserted a row.
//! A stale version or a lost permission changes nothing, so the caller reads the number of rows
//! statement 1 changed: 0 means nothing was written. A failing statement rolls the batch back.
//! The same SQL runs in the unit tests (rusqlite) and in the Worker (D1).

/// A bound value. `Int` is a small `i64` (a count, a year, a limit): the Worker sends it to D1 as a number
/// when a JS number holds it exactly. Row versions and sequence numbers are never `Int`: they are bound
/// as decimal `Text` and SQL turns them back with `CAST(? AS INTEGER)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Param {
    Text(String),
    Int(i64),
    Null,
}

impl From<&str> for Param {
    fn from(value: &str) -> Self {
        Param::Text(value.to_string())
    }
}

impl From<String> for Param {
    fn from(value: String) -> Self {
        Param::Text(value)
    }
}

impl From<i64> for Param {
    fn from(value: i64) -> Self {
        Param::Int(value)
    }
}

impl<T: Into<Param>> From<Option<T>> for Param {
    fn from(value: Option<T>) -> Self {
        value.map_or(Param::Null, Into::into)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stmt {
    pub sql: String,
    pub params: Vec<Param>,
}

pub fn stmt(sql: impl Into<String>, params: Vec<Param>) -> Stmt {
    Stmt {
        sql: sql.into(),
        params,
    }
}

/// Who writes, taken from the verified session. `roles` are the role names that hold the permission.
pub struct Actor<'a> {
    pub company_id: &'a str,
    pub session_id: &'a str,
    pub membership_id: &'a str,
    pub identity_id: &'a str,
    pub now: &'a str,
    pub roles: &'a [&'static str],
}

/// Table layout of one record kind. `snapshot` is a `json_object(...)` over the table's own columns.
pub struct Entity {
    pub table: &'static str,
    pub versions: &'static str,
    pub key: &'static [&'static str],
    pub snapshot: &'static str,
}

pub struct Write<'a> {
    pub entity: &'static Entity,
    pub actor: &'a Actor<'a>,
    /// Value of each `entity.key` column, in order.
    pub key: Vec<Param>,
    /// Revision action: create, update, archive, lock, ...
    pub action: &'a str,
    /// Audit action: account_create, period_lock, ...
    pub audit_action: &'a str,
    pub audit_id: &'a str,
    pub target: &'a str,
    pub reason: Option<&'a str>,
}

/// SQL that is true while the session, membership, company subscription and role still allow the write.
/// Binds ?1 company, ?2 session, ?3 membership, ?4 now, ?5 identity. A past-due company with no
/// recorded past-due event is refused (fails closed), unlike the older read-side helper.
pub fn guard(roles: &[&str]) -> String {
    let list = roles
        .iter()
        .map(|role| format!("'{role}'"))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "EXISTS (
           SELECT 1 FROM sessions s
           JOIN session_contexts x ON x.session_id = s.id
           JOIN memberships m ON m.company_id = x.company_id AND m.id = x.membership_id
           JOIN companies c ON c.id = m.company_id
           WHERE s.id = ?2 AND s.identity_id = ?5 AND s.status = 'active' AND s.absolute_expires_at > ?4
             AND x.company_id = ?1 AND x.membership_id = ?3 AND x.active = 1 AND x.revoked_at IS NULL
             AND m.identity_id = ?5 AND m.status = 'active'
             AND (c.status = 'active' OR (c.status = 'past_due' AND EXISTS (
               SELECT 1 FROM subscription_events e
               WHERE e.company_id = c.id AND e.to_status = 'past_due'
                 AND e.effective_at = (
                   SELECT MAX(e2.effective_at) FROM subscription_events e2
                   WHERE e2.company_id = c.id AND e2.to_status = 'past_due')
                 AND julianday(?4) < julianday(e.effective_at) + 7)))
             AND EXISTS (
               SELECT 1 FROM membership_roles r
               WHERE r.company_id = ?1 AND r.membership_id = m.id AND r.status = 'active'
                 AND r.role IN ({list}))
         )"
    )
}

/// 1 when the actor still passes the write guard. Read after a write changed nothing, to tell a
/// lost permission (403) from a missing record (404) or a stale version (409).
pub fn guard_check(actor: &Actor) -> Stmt {
    stmt(format!("SELECT {} AS ok", guard(actor.roles)), head(actor))
}

fn head(actor: &Actor) -> Vec<Param> {
    vec![
        actor.company_id.into(),
        actor.session_id.into(),
        actor.membership_id.into(),
        actor.now.into(),
        actor.identity_id.into(),
    ]
}

/// `key1 = ?n AND key2 = ?n+1` starting at placeholder `first`.
fn key_match(prefix: &str, key: &[&str], first: usize) -> String {
    key.iter()
        .enumerate()
        .map(|(offset, column)| format!(" AND {prefix}{column} = ?{}", first + offset))
        .collect()
}

fn follow_up(write: &Write) -> Vec<Stmt> {
    let entity = write.entity;
    let columns = entity.key.join(", ");
    let columns = if columns.is_empty() {
        String::new()
    } else {
        format!("{columns}, ")
    };
    let version = stmt(
        format!(
            "INSERT INTO {versions} (company_id, {columns}version, action, snapshot_json, actor_id, at, reason)
             SELECT company_id, {columns}row_version, ?4, {snapshot}, ?3, ?2, ?5
             FROM {table} WHERE company_id = ?1{keys} AND changes() > 0",
            versions = entity.versions,
            snapshot = entity.snapshot,
            table = entity.table,
            keys = key_match("", entity.key, 6),
        ),
        [
            vec![
                write.actor.company_id.into(),
                write.actor.now.into(),
                write.actor.identity_id.into(),
                write.action.into(),
                write.reason.into(),
            ],
            write.key.clone(),
        ]
        .concat(),
    );
    let audit = stmt(
        format!(
            "INSERT INTO customer_audit
               (id, action_id, at, actor_kind, actor_id, company_id, action, target, before_json, after_json, reason, request_id)
             SELECT ?6, ?6, ?2, 'customer', ?3, ?1, ?4, ?7,
               (SELECT p.snapshot_json FROM {versions} p WHERE p.company_id = ?1{prev} AND p.version = v.version - 1),
               v.snapshot_json, ?5, ?6
             FROM {versions} v
             WHERE v.company_id = ?1{keys}
               AND v.version = (SELECT t.row_version FROM {table} t WHERE t.company_id = ?1{tkeys})
               AND changes() > 0",
            versions = entity.versions,
            table = entity.table,
            prev = key_match("p.", entity.key, 8),
            keys = key_match("v.", entity.key, 8),
            tkeys = key_match("t.", entity.key, 8),
        ),
        [
            vec![
                write.actor.company_id.into(),
                write.actor.now.into(),
                write.actor.identity_id.into(),
                write.audit_action.into(),
                write.reason.into(),
                write.audit_id.into(),
                write.target.into(),
            ],
            write.key.clone(),
        ]
        .concat(),
    );
    vec![version, audit]
}

/// Insert one record at version 1. `columns` holds every column except `company_id` and `row_version`,
/// including the key columns. Nothing is written when the actor no longer passes the guard.
pub fn create(write: &Write, columns: &[(&str, Param)]) -> Vec<Stmt> {
    let names: String = columns
        .iter()
        .map(|(name, _)| format!(", {name}"))
        .collect();
    let values: String = (0..columns.len())
        .map(|i| format!(", ?{}", 6 + i))
        .collect();
    let params = [
        head(write.actor),
        columns.iter().map(|(_, value)| value.clone()).collect(),
    ]
    .concat();
    let insert = stmt(
        format!(
            "INSERT INTO {table} (company_id{names}) SELECT ?1{values} WHERE {guard}",
            table = write.entity.table,
            guard = guard(write.actor.roles),
        ),
        params,
    );
    [vec![insert], follow_up(write)].concat()
}

/// Change one record if it is still at `expected_version` and `extra` (static SQL) holds.
/// `row_version` advances by one.
pub fn update(
    write: &Write,
    set: &[(&str, Param)],
    expected_version: i64,
    extra: &str,
) -> Vec<Stmt> {
    let assignments: String = set
        .iter()
        .enumerate()
        .map(|(i, (name, _))| format!("{name} = ?{}, ", 6 + i))
        .collect();
    let key_at = 6 + set.len();
    let version_at = key_at + write.key.len();
    let extra = if extra.is_empty() {
        String::new()
    } else {
        format!(" AND {extra}")
    };
    let params = [
        head(write.actor),
        set.iter().map(|(_, value)| value.clone()).collect(),
        write.key.clone(),
        vec![Param::Text(expected_version.to_string())],
    ]
    .concat();
    let change = stmt(
        format!(
            "UPDATE {table} SET {assignments}row_version = row_version + 1
             WHERE company_id = ?1{keys} AND row_version = CAST(?{version_at} AS INTEGER){extra} AND {guard}",
            table = write.entity.table,
            keys = key_match("", write.entity.key, key_at),
            guard = guard(write.actor.roles),
        ),
        params,
    );
    [vec![change], follow_up(write)].concat()
}

/// A page of revisions, newest first. `before` is the lowest version already shown, if any.
pub fn history(
    entity: &Entity,
    company_id: &str,
    key: Vec<Param>,
    before: Option<i64>,
    limit: usize,
) -> Stmt {
    let keys = key_match("v.", entity.key, 2);
    let at = 2 + key.len();
    stmt(
        format!(
            "SELECT CAST(v.version AS TEXT) AS version, v.action AS action, v.snapshot_json AS snapshot,
                    v.actor_id AS actor_id, i.name AS actor_name, v.at AS at, v.reason AS reason
             FROM {versions} v LEFT JOIN identities i ON i.id = v.actor_id
             WHERE v.company_id = ?1{keys} AND (?{at} IS NULL OR v.version < CAST(?{at} AS INTEGER))
             ORDER BY v.version DESC LIMIT ?{limit_at}",
            versions = entity.versions,
            limit_at = at + 1,
        ),
        [
            vec![company_id.into()],
            key,
            vec![
                before.map_or(Param::Null, |version| Param::Text(version.to_string())),
                Param::Int(limit as i64 + 1),
            ],
        ]
        .concat(),
    )
}
