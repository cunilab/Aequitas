//! Company audit reads share the books authorization batch.

use aequitas_core::access::{CompanyAction, Permission};
use aequitas_store::batch::stmt;
use serde_json::json;
use worker::{Env, Request, Response, Result};

use crate::{books, http::error};

pub(crate) async fn list(req: &Request, env: &Env, company_id: &str) -> Result<Response> {
    let db = env.d1("DB")?;
    let limit = books::limit(req);
    let next = books::query(req, "before");
    let cursor = if let Some(raw) = next {
        match serde_json::from_str::<(String, String)>(&raw) {
            Ok((at, id)) if !at.is_empty() && !id.is_empty() => Some((at, id)),
            _ => return error(400, "invalid_cursor"),
        }
    } else {
        None
    };
    let english = books::query(req, "locale").as_deref() == Some("en");
    let months = if english {
        [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
        ]
    } else {
        [
            "Januari",
            "Februari",
            "Maret",
            "April",
            "Mei",
            "Juni",
            "Juli",
            "Agustus",
            "September",
            "Oktober",
            "November",
            "Desember",
        ]
    };
    let draft = if english { "Draft" } else { "Draf" };
    // A customer never receives an Aequitas operator's name: the screen names the team instead.
    let sql = "SELECT a.id, a.at, a.actor_kind, CASE WHEN a.actor_kind = 'operator' THEN NULL ELSE COALESCE(NULLIF(i.name, ''), i.email_normalized) END AS actor_name, a.action, a.target, a.reason,
               COALESCE(CASE
                 WHEN a.action IN ('membership_roles', 'membership_deactivate', 'membership_reactivate', 'invitation_accept', 'setup_link', 'ownership_transfer_start', 'ownership_transfer_accept', 'ownership_transfer_cancel', 'owner_invitation') THEN (
                   SELECT COALESCE(NULLIF(mi.name, ''), mi.email_normalized)
                   FROM memberships m JOIN identities mi ON mi.id = m.identity_id
                   WHERE m.company_id = a.company_id AND m.id = a.target)
                 WHEN a.action = 'session_revoke' THEN (
                   SELECT COALESCE(NULLIF(mi.name, ''), mi.email_normalized)
                   FROM session_contexts sc
                   JOIN memberships m ON m.company_id = sc.company_id AND m.id = sc.membership_id
                   JOIN identities mi ON mi.id = m.identity_id
                   WHERE sc.company_id = a.company_id AND sc.id = a.target)
                 WHEN a.action IN ('login_request_fulfill', 'login_request_decline') THEN (
                   SELECT lr.email_normalized FROM login_requests lr
                   WHERE lr.company_id = a.company_id AND lr.id = a.target)
                 WHEN a.action IN ('journal_create', 'journal_save', 'journal_discard', 'journal_reverse', 'journal_post') THEN (
                   SELECT CASE WHEN je.ledger_seq IS NULL THEN ?4 ELSE 'J-' || printf('%06d', je.ledger_seq) END
                   FROM journal_entries je
                   WHERE je.company_id = a.company_id AND je.id = a.target)
                 WHEN a.action IN ('account_create', 'account_update', 'account_archive', 'account_reactivate') THEN (
                   SELECT ac.code || ' ' || ac.name_id
                   FROM accounts ac
                   WHERE ac.company_id = a.company_id AND ac.id = a.target)
                 WHEN a.action IN ('contact_create', 'contact_update', 'contact_archive', 'contact_reactivate') THEN (
                   SELECT ct.name_id
                   FROM contacts ct
                   WHERE ct.company_id = a.company_id AND ct.id = a.target)
                 -- The target is the range, '2026-01_2026-12'.
                 WHEN a.action = 'statement_notes_save' THEN
                   json_extract(?3, '$[' || (substr(a.target, 6, 2) - 1) || ']') || ' ' || substr(a.target, 1, 4)
                   || CASE WHEN substr(a.target, 9) = substr(a.target, 1, 7) THEN ''
                        ELSE ' – ' || json_extract(?3, '$[' || (substr(a.target, 14, 2) - 1) || ']') || ' ' || substr(a.target, 9, 4) END
                 WHEN a.action IN ('period_create', 'period_lock', 'period_reopen') THEN (
                   SELECT json_extract(?3, '$[' || (p.period_month - 1) || ']') || ' ' || p.period_year
                   FROM periods p
                   WHERE p.company_id = a.company_id
                     AND printf('%04d-%02d', p.period_year, p.period_month) = a.target)
               END, substr(a.target, 1, 8)) AS target_label
               FROM customer_audit a LEFT JOIN identities i ON i.id = a.actor_id
               WHERE a.company_id = ?1";
    let mut params = vec![
        company_id.into(),
        ((limit + 1) as i64).into(),
        json!(months).to_string().into(),
        draft.into(),
    ];
    let sql = if let Some((at, id)) = cursor {
        params.extend([at.into(), id.into()]);
        format!("{sql} AND (a.at, a.id) < (?5, ?6) ORDER BY a.at DESC, a.id DESC LIMIT ?2")
    } else {
        format!("{sql} ORDER BY a.at DESC, a.id DESC LIMIT ?2")
    };
    let mut reads = match books::authorize(
        req,
        &db,
        company_id,
        Permission::BooksRead,
        CompanyAction::AuditRead,
        vec![stmt(sql, params)],
    )
    .await?
    {
        Ok((_, reads)) => reads,
        Err(reason) => return books::denied(reason),
    };
    let (items, more) = books::page(reads.pop().unwrap_or_default(), limit);
    let next = if more {
        items
            .last()
            .map(|row| json!([row["at"], row["id"]]).to_string())
    } else {
        None
    };
    Response::from_json(&json!({ "items": items, "next": next }))
}
