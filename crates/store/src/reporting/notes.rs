//! Persistence of the notes to the financial statements: one row per company and exact range of months,
//! written through the guarded batch, with its history.

use crate::batch::{Actor, Entity, Param, Stmt, Write, create, guard, history, stmt, update};

pub const MIGRATION_SQL: &str = include_str!("../../migrations/0012_statement_notes.sql");

pub static ENTITY: Entity = Entity {
    table: "statement_notes",
    versions: "statement_notes_versions",
    key: &["period_from", "period_to"],
    snapshot: "json_object('sections', json(sections_json))",
};

/// The months of a note, each year * 100 + month.
pub type Months = (i64, i64);

fn key((from, to): Months) -> Vec<Param> {
    vec![Param::Int(from), Param::Int(to)]
}

pub fn get(company_id: &str, months: Months) -> Stmt {
    stmt(
        "SELECT sections_json AS sections, CAST(row_version AS TEXT) AS row_version FROM statement_notes
         WHERE company_id = ?1 AND period_from = ?2 AND period_to = ?3",
        [vec![company_id.into()], key(months)].concat(),
    )
}

pub fn history_page(company_id: &str, months: Months, before: Option<i64>, limit: usize) -> Stmt {
    history(&ENTITY, company_id, key(months), before, limit)
}

/// SQL that is true while the company's SAK EMKM record covers the month `ym` (a column or a number).
fn covered(ym: &str) -> String {
    format!(
        "EXISTS (SELECT 1 FROM ledger_settings l WHERE l.company_id = ?1
           AND l.emkm_from <= printf('%04d-%02d-01', {ym} / 100, {ym} % 100))"
    )
}

/// Save the sections of a period: the first save when `expected_version` is `None`, else a change of
/// that version. Writes nothing without the permission, a covering SAK EMKM record or the version. The
/// last statement answers why: `allowed` (the write guard) and `emkm_from`, from the same batch.
/// A second first save fails on the primary key, which rolls the batch back.
pub fn save(
    actor: &Actor,
    audit_id: &str,
    period: &str,
    months: Months,
    sections_json: &str,
    expected_version: Option<i64>,
) -> Vec<Stmt> {
    let write = Write {
        entity: &ENTITY,
        actor,
        key: key(months),
        // Not "save": on the history screen that reads as a saved draft.
        action: "notes_save",
        audit_action: "statement_notes_save",
        audit_id,
        target: period,
        reason: None,
    };
    let mut statements = match expected_version {
        None => {
            let mut statements = create(
                &write,
                &[
                    ("period_from", Param::Int(months.0)),
                    ("period_to", Param::Int(months.1)),
                    ("sections_json", sections_json.into()),
                ],
            );
            // ?6 is the first column, `period_from`.
            let condition = covered("CAST(?6 AS INTEGER)");
            statements[0].sql.push_str(&format!(" AND {condition}"));
            statements
        }
        Some(version) => update(
            &write,
            &[("sections_json", sections_json.into())],
            version,
            &covered("statement_notes.period_from"),
        ),
    };
    statements.push(stmt(
        format!(
            "SELECT {} AS allowed, (SELECT emkm_from FROM ledger_settings WHERE company_id = ?1) AS emkm_from",
            guard(actor.roles)
        ),
        vec![
            actor.company_id.into(),
            actor.session_id.into(),
            actor.membership_id.into(),
            actor.now.into(),
            actor.identity_id.into(),
        ],
    ));
    statements
}
