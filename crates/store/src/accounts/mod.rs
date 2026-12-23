//! Persistence adapters for chart of accounts (`accounts`).

use crate::batch::{Actor, Entity, Param, Stmt, Write, create, history, stmt, update};
use aequitas_core::accounts::NewAccount;

pub static ENTITY: Entity = Entity {
    table: "accounts",
    versions: "account_versions",
    key: &["id"],
    snapshot: "json_object('code', code, 'name', name_id, 'kind', kind, 'parent_id', parent_id,
                 'control_subledger', control_subledger, 'status', status, 'statement_line', statement_line)",
};

/// `statement_line` is the chosen one, NULL for the default.
const COLUMNS: &str = "id, code, name_id AS name, kind, parent_id, control_subledger, status, statement_line, CAST(row_version AS TEXT) AS row_version";

/// Accounts in code order. `after_code` is the last code of the previous page.
pub fn list(company_id: &str, after_code: Option<&str>, limit: usize) -> Stmt {
    stmt(
        format!(
            "SELECT {COLUMNS} FROM accounts WHERE company_id = ?1 AND code > ?2 ORDER BY code LIMIT ?3"
        ),
        vec![
            company_id.into(),
            after_code.unwrap_or("").into(),
            Param::Int(limit as i64 + 1),
        ],
    )
}

pub fn get(company_id: &str, id: &str) -> Stmt {
    stmt(
        format!("SELECT {COLUMNS} FROM accounts WHERE company_id = ?1 AND id = ?2"),
        vec![company_id.into(), id.into()],
    )
}

pub fn history_page(company_id: &str, id: &str, before: Option<i64>, limit: usize) -> Stmt {
    history(&ENTITY, company_id, vec![id.into()], before, limit)
}

pub struct Ids<'a> {
    pub id: &'a str,
    pub audit_id: &'a str,
}

fn write<'a>(
    actor: &'a Actor<'a>,
    ids: &'a Ids<'a>,
    action: &'a str,
    audit: &'a str,
    reason: Option<&'a str>,
) -> Write<'a> {
    Write {
        entity: &ENTITY,
        actor,
        key: vec![ids.id.into()],
        action,
        audit_action: audit,
        audit_id: ids.audit_id,
        target: ids.id,
        reason,
    }
}

pub fn insert(actor: &Actor, ids: &Ids, new: &NewAccount, parent_id: Option<&str>) -> Vec<Stmt> {
    create(
        &write(actor, ids, "create", "account_create", None),
        &[
            ("id", ids.id.into()),
            ("code", new.code.as_str().into()),
            ("name_id", new.name.as_str().into()),
            ("kind", new.kind.as_str().into()),
            ("parent_id", parent_id.into()),
            ("control_subledger", new.control.as_str().into()),
            ("statement_line", new.statement_line.into()),
        ],
    )
}

/// `line`: `None` leaves the statement line as it is, `Some(None)` returns it to the default.
pub fn edit(
    actor: &Actor,
    ids: &Ids,
    code: &str,
    name: &str,
    line: Option<Option<&str>>,
    expected_version: i64,
    reason: Option<&str>,
) -> Vec<Stmt> {
    let mut set = vec![("code", code.into()), ("name_id", name.into())];
    if let Some(line) = line {
        set.push(("statement_line", line.into()));
    }
    update(
        &write(actor, ids, "update", "account_update", reason),
        &set,
        expected_version,
        "",
    )
}

/// Archive (`archive = true`) or bring back an account. Rows are never deleted.
pub fn set_archived(
    actor: &Actor,
    ids: &Ids,
    archive: bool,
    expected_version: i64,
    reason: &str,
) -> Vec<Stmt> {
    let (action, audit, to, from) = if archive {
        ("archive", "account_archive", "archived", "active")
    } else {
        ("reactivate", "account_reactivate", "active", "archived")
    };
    update(
        &write(actor, ids, action, audit, Some(reason)),
        &[("status", to.into())],
        expected_version,
        &format!("status = '{from}'"),
    )
}
