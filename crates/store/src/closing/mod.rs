//! Persistence adapters for period closing (`closing`).

use crate::batch::{Actor, Entity, Param, Stmt, Write, create, history, stmt, update};

pub static ENTITY: Entity = Entity {
    table: "periods",
    versions: "period_versions",
    key: &["period_year", "period_month"],
    snapshot: "json_object('status', status)",
};

const COLUMNS: &str = "printf('%04d-%02d', period_year, period_month) AS id, period_year AS year, period_month AS month, status, CAST(row_version AS TEXT) AS row_version";

/// Newest period first. `after` is the (year, month) of the last row of the previous page.
pub fn list(company_id: &str, after: Option<(i32, u32)>, limit: usize) -> Stmt {
    let (year, month) = after.unwrap_or((9999, 13));
    stmt(
        format!(
            "SELECT {COLUMNS} FROM periods
             WHERE company_id = ?1 AND (period_year < ?2 OR (period_year = ?2 AND period_month < ?3))
             ORDER BY period_year DESC, period_month DESC LIMIT ?4"
        ),
        vec![company_id.into(), Param::Int(year.into()), Param::Int(month.into()), Param::Int(limit as i64 + 1)],
    )
}

pub fn get(company_id: &str, year: i32, month: u32) -> Stmt {
    stmt(
        format!(
            "SELECT {COLUMNS} FROM periods WHERE company_id = ?1 AND period_year = ?2 AND period_month = ?3"
        ),
        vec![
            company_id.into(),
            Param::Int(year.into()),
            Param::Int(month.into()),
        ],
    )
}

pub fn history_page(
    company_id: &str,
    year: i32,
    month: u32,
    before: Option<i64>,
    limit: usize,
) -> Stmt {
    history(
        &ENTITY,
        company_id,
        vec![Param::Int(year.into()), Param::Int(month.into())],
        before,
        limit,
    )
}

pub struct Ids<'a> {
    pub audit_id: &'a str,
    pub period_id: &'a str,
}

fn write<'a>(
    actor: &'a Actor<'a>,
    ids: &'a Ids<'a>,
    year: i32,
    month: u32,
    action: &'a str,
    audit: &'a str,
    reason: Option<&'a str>,
) -> Write<'a> {
    Write {
        entity: &ENTITY,
        actor,
        key: vec![Param::Int(year.into()), Param::Int(month.into())],
        action,
        audit_action: audit,
        audit_id: ids.audit_id,
        target: ids.period_id,
        reason,
    }
}

pub fn insert(actor: &Actor, ids: &Ids, year: i32, month: u32) -> Vec<Stmt> {
    create(
        &write(actor, ids, year, month, "create", "period_create", None),
        &[
            ("period_year", Param::Int(year.into())),
            ("period_month", Param::Int(month.into())),
        ],
    )
}

/// Lock an open period or reopen a locked one. Both need a reason.
pub fn set_locked(
    actor: &Actor,
    ids: &Ids,
    year: i32,
    month: u32,
    lock: bool,
    expected_version: i64,
    reason: &str,
) -> Vec<Stmt> {
    let (action, audit, to, from) = if lock {
        ("lock", "period_lock", "locked", "open")
    } else {
        ("reopen", "period_reopen", "open", "locked")
    };
    update(
        &write(actor, ids, year, month, action, audit, Some(reason)),
        &[("status", to.into())],
        expected_version,
        &format!("status = '{from}'"),
    )
}
