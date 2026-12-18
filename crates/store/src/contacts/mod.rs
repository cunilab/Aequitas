//! Persistence adapters for contacts.

use crate::batch::{Actor, Entity, Param, Stmt, Write, create, history, stmt, update};
use aequitas_core::contacts::ContactFields;

pub static ENTITY: Entity = Entity {
    table: "contacts",
    versions: "contact_versions",
    key: &["id"],
    snapshot: "json_object('name', name_id, 'kind', kind, 'address', address, 'email', email, 'status', status)",
};

const COLUMNS: &str =
    "id, name_id AS name, kind, address, email, status, CAST(row_version AS TEXT) AS row_version";

/// Contacts by name, then id. `after` is the (name, id) of the last row of the previous page.
/// `search` matches the name or the email anywhere in the text, ignoring ASCII case. Empty means all.
pub fn list(company_id: &str, after: Option<(&str, &str)>, search: &str, limit: usize) -> Stmt {
    let (name, id) = after.unwrap_or(("", ""));
    let pattern = if search.is_empty() {
        String::new()
    } else {
        let escaped = search
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        format!("%{escaped}%")
    };
    stmt(
        format!(
            "SELECT {COLUMNS} FROM contacts
             WHERE company_id = ?1 AND (name_id > ?2 OR (name_id = ?2 AND id > ?3))
               AND (?5 = '' OR name_id LIKE ?5 ESCAPE '\\' OR email LIKE ?5 ESCAPE '\\')
             ORDER BY name_id, id LIMIT ?4"
        ),
        vec![
            company_id.into(),
            name.into(),
            id.into(),
            Param::Int(limit as i64 + 1),
            pattern.into(),
        ],
    )
}

pub fn get(company_id: &str, id: &str) -> Stmt {
    stmt(
        format!("SELECT {COLUMNS} FROM contacts WHERE company_id = ?1 AND id = ?2"),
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

pub fn insert(actor: &Actor, ids: &Ids, fields: &ContactFields) -> Vec<Stmt> {
    create(
        &write(actor, ids, "create", "contact_create", None),
        &[
            ("id", ids.id.into()),
            ("name_id", fields.name.as_str().into()),
            ("kind", fields.kind.into()),
            ("address", fields.address.as_str().into()),
            ("email", fields.email.as_str().into()),
        ],
    )
}

pub fn edit(
    actor: &Actor,
    ids: &Ids,
    fields: &ContactFields,
    expected_version: i64,
    reason: Option<&str>,
) -> Vec<Stmt> {
    update(
        &write(actor, ids, "update", "contact_update", reason),
        &[
            ("name_id", fields.name.as_str().into()),
            ("kind", fields.kind.into()),
            ("address", fields.address.as_str().into()),
            ("email", fields.email.as_str().into()),
        ],
        expected_version,
        "",
    )
}

pub fn set_archived(
    actor: &Actor,
    ids: &Ids,
    archive: bool,
    expected_version: i64,
    reason: &str,
) -> Vec<Stmt> {
    let (action, audit, to, from) = if archive {
        ("archive", "contact_archive", "archived", "active")
    } else {
        ("reactivate", "contact_reactivate", "active", "archived")
    };
    update(
        &write(actor, ids, action, audit, Some(reason)),
        &[("status", to.into())],
        expected_version,
        &format!("status = '{from}'"),
    )
}
