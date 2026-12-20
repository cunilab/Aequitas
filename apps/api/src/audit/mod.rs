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
    let sql = "SELECT a.id, a.at, a.actor_kind, i.name AS actor_name, a.action, a.target, a.reason
               FROM customer_audit a LEFT JOIN identities i ON i.id = a.actor_id
               WHERE a.company_id = ?1";
    let mut params = vec![company_id.into(), ((limit + 1) as i64).into()];
    let sql = if let Some((at, id)) = cursor {
        params.extend([at.into(), id.into()]);
        format!("{sql} AND (a.at, a.id) < (?3, ?4) ORDER BY a.at DESC, a.id DESC LIMIT ?2")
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
