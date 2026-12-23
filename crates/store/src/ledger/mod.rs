//! Persistence adapters for general ledger and trial balance (`ledger`).
//! This release holds the per-company ledger settings. The counter is written by posting.

use crate::batch::{Actor, Entity, Param, Stmt, Write, history, stmt, update};

pub const MIGRATION_SQL: &str = include_str!("../../migrations/0003_ledger_reference.sql");

pub static ENTITY: Entity = Entity {
    table: "ledger_settings",
    versions: "ledger_settings_versions",
    key: &[],
    snapshot: "json_object('solo_override', solo_override, 'fiscal_year_start_month', fiscal_year_start_month, 'emkm_from', emkm_from)",
};

pub fn get(company_id: &str) -> Stmt {
    stmt(
        "SELECT solo_override, fiscal_year_start_month, emkm_from, CAST(row_version AS TEXT) AS row_version FROM ledger_settings WHERE company_id = ?1",
        vec![company_id.into()],
    )
}

pub fn history_page(company_id: &str, before: Option<i64>, limit: usize) -> Stmt {
    history(&ENTITY, company_id, vec![], before, limit)
}

/// Turn the solo override on or off. It only changes the stored value, so a repeat is refused.
pub fn set_solo(
    actor: &Actor,
    audit_id: &str,
    on: bool,
    expected_version: i64,
    reason: &str,
) -> Vec<Stmt> {
    let write = Write {
        entity: &ENTITY,
        actor,
        key: vec![],
        action: if on { "solo_on" } else { "solo_off" },
        audit_action: if on {
            "ledger_solo_on"
        } else {
            "ledger_solo_off"
        },
        audit_id,
        target: actor.company_id,
        reason: Some(reason),
    };
    update(
        &write,
        &[("solo_override", Param::Int(i64::from(on)))],
        expected_version,
        &format!("solo_override = {}", i64::from(!on)),
    )
}

/// Record or change the date from which the company may use SAK EMKM, or withdraw it (`None`). A
/// repeat of the stored value is refused.
pub fn set_emkm(
    actor: &Actor,
    audit_id: &str,
    from: Option<&str>,
    expected_version: i64,
    reason: &str,
) -> Vec<Stmt> {
    let action = if from.is_some() {
        "emkm_record"
    } else {
        "emkm_withdraw"
    };
    let write = Write {
        entity: &ENTITY,
        actor,
        key: vec![],
        action,
        audit_action: action,
        audit_id,
        target: actor.company_id,
        reason: Some(reason),
    };
    // ?6 is the first value set.
    update(
        &write,
        &[("emkm_from", from.into())],
        expected_version,
        "emkm_from IS NOT ?6",
    )
}
