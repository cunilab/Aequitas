//! Login, invitations, recovery, and the platform-owner setup link.

use crate::access::{self, sha256_hex};
use aequitas_core::password::{self, HASH_LEN};
use aequitas_core::routes::{self, ApiRoute, origin_allowed};
use aequitas_store::access::{
    Event, MemberWrite, OwnerInvitation, accept_transfer as accept_transfer_writes, audit_after,
    cancel_transfer as cancel_transfer_writes, deactivate_member, mirror_to_memberships,
    reactivate_member, reissue_owner_invitation as reissue_owner_invitation_writes,
    start_transfer as start_transfer_writes,
};
use aequitas_store::batch::Stmt;
use js_sys::Date;
use serde::Deserialize;
use serde_json::{Value, json};
use wasm_bindgen::JsValue;
use worker::{
    Context, D1Database, D1PreparedStatement, D1Result, Env, Fetch, Headers, Method, Request,
    RequestInit, Response, Result,
};

const DUMMY_SALT: &str = "00112233445566778899aabbccddeeff";
const DUMMY_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

pub async fn handle(mut req: Request, env: Env, ctx: Context) -> Result<Response> {
    let method = req.method().as_ref().to_string();
    let path = req.path();
    let route = routes::match_route(&method, &path);
    if route == ApiRoute::Health {
        return Response::ok("ok");
    }
    if method == "POST" && !origin_ok(&req, &env)? {
        return error(403, "origin");
    }
    match route {
        ApiRoute::Health => Response::ok("ok"),
        ApiRoute::Login => login(&mut req, &env).await,
        ApiRoute::Logout => logout(&req, &env).await,
        ApiRoute::Session => session(&req, &env).await,
        ApiRoute::InvitationPreview => preview(&mut req, &env).await,
        ApiRoute::InvitationAccept => accept(&mut req, &env).await,
        ApiRoute::RecoveryStart => recovery_start(&mut req, &env, &ctx).await,
        ApiRoute::RecoveryPreview => recovery_preview(&mut req, &env).await,
        ApiRoute::RecoveryConfirm => recovery_confirm(&mut req, &env).await,
        ApiRoute::CreateCompany => create_company(&mut req, &env).await,
        ApiRoute::SetupLink { identity_id } => setup_link(&req, &env, &identity_id).await,
        ApiRoute::SwitchCompany => switch_company(&mut req, &env).await,
        ApiRoute::SignIns => sign_ins(&req, &env).await,
        ApiRoute::SetLocale => set_locale(&mut req, &env).await,
        ApiRoute::SetName => set_name(&mut req, &env).await,
        ApiRoute::StepUp => step_up(&mut req, &env).await,
        ApiRoute::CompanySessions { company_id } => company_sessions(&req, &env, &company_id).await,
        ApiRoute::RevokeContext {
            company_id,
            context_id,
        } => revoke_context(&req, &env, &company_id, &context_id).await,
        ApiRoute::LoginRequest { company_id } => login_request(&mut req, &env, &company_id).await,
        ApiRoute::StartTransfer { company_id } => start_transfer(&mut req, &env, &company_id).await,
        ApiRoute::AcceptTransfer { company_id } => {
            accept_transfer(&mut req, &env, &company_id).await
        }
        ApiRoute::CancelTransfer { company_id } => cancel_transfer(&req, &env, &company_id).await,
        ApiRoute::OwnerInvitation { company_id } => owner_invitation(&req, &env, &company_id).await,
        ApiRoute::DecideRequest { request_id } => decide_request(&mut req, &env, &request_id).await,
        ApiRoute::ListRequests => list_requests(&req, &env).await,
        ApiRoute::ListCompanies => list_companies(&req, &env).await,
        ApiRoute::CompanyAdmin { company_id } => company_admin(&req, &env, &company_id).await,
        ApiRoute::ListAudit => list_audit(&req, &env).await,
        ApiRoute::CompanyAudit { company_id } => crate::audit::list(&req, &env, &company_id).await,
        ApiRoute::CompanyMember {
            company_id,
            membership_id,
        } => company_member(&mut req, &env, &company_id, &membership_id).await,
        ApiRoute::Books { company_id, route } => {
            crate::books::handle(&mut req, &env, &company_id, route).await
        }
        ApiRoute::NotFound => error(404, "not_found"),
    }
}

fn origin_ok(req: &Request, env: &Env) -> Result<bool> {
    let public = env
        .var("PUBLIC_ORIGIN")
        .map(|value| value.to_string())
        .unwrap_or_default();
    Ok(req
        .headers()
        .get("Origin")?
        .is_some_and(|origin| origin_allowed(&origin, &public)))
}

async fn login(req: &mut Request, env: &Env) -> Result<Response> {
    let body: LoginBody = json_body(req).await?;
    let email = routes::normalize_email(&body.email);
    let db = env.d1("DB")?;
    let pepper = match load_pepper(env).await? {
        Ok(value) => value,
        Err(response) => return Ok(response),
    };
    let now = now_iso();
    let hour_ago = shift_ms(-3_600_000.0);
    let failures = failure_count(&db, &email, &hour_ago).await?;
    let row = first(
        &db,
        "SELECT i.id AS id, i.kind AS kind, i.status AS status, c.password_hash AS password_hash,
                c.salt AS salt, c.params_version AS params_version
         FROM identities i
         LEFT JOIN credentials c ON c.identity_id = i.id AND c.status = 'active'
         WHERE i.email_normalized = ?1",
        &[JsValue::from_str(&email)],
    )
    .await?;
    let (identity_id, kind, matched) =
        match row.as_ref().and_then(|row| field(row, "password_hash")) {
            Some(_) => {
                let row = row.expect("row");
                let matched = access::verify_password(
                    &body.password,
                    &field(&row, "salt").unwrap_or_default(),
                    &field(&row, "password_hash").unwrap_or_default(),
                    &field(&row, "params_version").unwrap_or_default(),
                    &pepper,
                )
                .await?;
                (
                    field(&row, "id"),
                    field(&row, "kind"),
                    matched && field(&row, "status").as_deref() == Some("active"),
                )
            }
            None => {
                let _ = access::verify_password(
                    &body.password,
                    DUMMY_SALT,
                    DUMMY_HASH,
                    &password::params_version(),
                    &pepper,
                )
                .await?;
                (None, None, false)
            }
        };
    if failures >= routes::FAILURE_LIMIT || !matched {
        record_failure(&db, &email, &now, &hour_ago).await?;
        audit(
            &db,
            "anonymous",
            "unknown",
            None,
            "login_failed",
            &email,
            &now,
        )
        .await?;
        if failures >= routes::FAILURE_LIMIT {
            return error(429, "too_many_attempts");
        }
        return error(401, "invalid_login");
    }
    let identity_id = identity_id.unwrap_or_default();
    let kind = kind.unwrap_or_else(|| "customer".to_string());
    let raw = access::random_bytes(HASH_LEN).await?;
    let token = password::encode_hex(&raw);
    let token_hash = sha256_hex(&raw).await?;
    let session_id = new_id().await?;
    let absolute = shift_ms((routes::SESSION_ABSOLUTE_SECS as f64) * 1000.0);
    let user_agent = req
        .headers()
        .get("User-Agent")?
        .unwrap_or_else(|| "unknown".to_string());
    let memberships = all(
        &db,
        "SELECT id, company_id FROM memberships WHERE identity_id = ?1 AND status = 'active'",
        &[JsValue::from_str(&identity_id)],
    )
    .await?;
    let mut statements = vec![
        db.prepare(
            "UPDATE sessions SET status = 'replaced', replaced_by = ?1 WHERE identity_id = ?2 AND status = 'active'",
        )
        .bind(&[JsValue::from_str(&session_id), JsValue::from_str(&identity_id)])?,
        db.prepare(
            "INSERT INTO sessions (
                id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at
            ) VALUES (?1, ?2, ?3, 'active', ?4, ?4, ?5)",
        )
        .bind(&[
            JsValue::from_str(&session_id),
            JsValue::from_str(&identity_id),
            JsValue::from_str(&token_hash),
            JsValue::from_str(&now),
            JsValue::from_str(&absolute),
        ])?,
        db.prepare(
            "INSERT INTO sign_in_events (id, identity_id, session_id, at, user_agent, approximate_place)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )
        .bind(&[
            JsValue::from_str(&new_id().await?),
            JsValue::from_str(&identity_id),
            JsValue::from_str(&session_id),
            JsValue::from_str(&now),
            JsValue::from_str(&user_agent),
            JsValue::from_str(&approximate_place(req)),
        ])?,
        db.prepare(
            "UPDATE login_failures SET failures = 0, window_started_at = ?2 WHERE email_normalized = ?1",
        )
        .bind(&[JsValue::from_str(&email), JsValue::from_str(&now)])?,
    ];
    for (index, membership) in memberships.iter().enumerate() {
        let Some(membership_id) = field(membership, "id") else {
            continue;
        };
        let Some(company_id) = field(membership, "company_id") else {
            continue;
        };
        statements.push(
            db.prepare(
                "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .bind(&[
                JsValue::from_str(&new_id().await?),
                JsValue::from_str(&session_id),
                JsValue::from_str(&company_id),
                JsValue::from_str(&membership_id),
                JsValue::from_f64(if index == 0 { 1.0 } else { 0.0 }),
            ])?,
        );
    }
    db.batch(statements).await?;
    audit(&db, &kind, &identity_id, None, "login", &identity_id, &now).await?;
    let mut response = Response::from_json(&json!({"ok": true}))?;
    response
        .headers_mut()
        .set("Set-Cookie", &session_cookie(&token))?;
    Ok(response)
}

async fn logout(req: &Request, env: &Env) -> Result<Response> {
    let db = env.d1("DB")?;
    if let Some(hash) = token_hash(req).await? {
        run(
            &db,
            "UPDATE sessions SET status = 'revoked' WHERE token_hash = ?1 AND status = 'active'",
            &[JsValue::from_str(&hash)],
        )
        .await?;
    }
    let mut response = Response::from_json(&json!({"ok": true}))?;
    response.headers_mut().set("Set-Cookie", &clear_cookie())?;
    Ok(response)
}

/// The reads of the session screen, in one D1 call: the session, the person's companies with their
/// roles, the active company's members with their roles, and its pending ownership transfer when the
/// person is one of its two parties. Everything is found from the token hash.
fn session_reads(hash: &str) -> Vec<Stmt> {
    use aequitas_store::batch::stmt;
    let mine = "SELECT identity_id FROM sessions WHERE token_hash = ?1";
    let active =
        "SELECT c.company_id FROM session_contexts c JOIN sessions s ON s.id = c.session_id
                  WHERE s.token_hash = ?1 AND c.active = 1 AND c.revoked_at IS NULL";
    vec![
        actor_stmt(hash),
        stmt(
            format!(
                "SELECT m.id AS membership_id, m.company_id AS id, c.name AS name, c.status AS status, c.seat_limit AS seat_limit
                 FROM memberships m JOIN companies c ON c.id = m.company_id
                 WHERE m.identity_id = ({mine}) AND m.status = 'active'"
            ),
            vec![hash.into()],
        ),
        stmt(
            format!(
                "SELECT r.company_id AS company_id, r.membership_id AS membership_id, r.role AS role
                 FROM membership_roles r JOIN memberships m ON m.id = r.membership_id AND m.company_id = r.company_id
                 WHERE m.identity_id = ({mine}) AND m.status = 'active' AND r.status = 'active'"
            ),
            vec![hash.into()],
        ),
        stmt(
            format!(
                "SELECT m.company_id AS company_id, m.id AS membership_id, m.status AS status, i.email_normalized AS email,
                        COALESCE(NULLIF(i.name, ''), i.email_normalized) AS name,
                        CAST(m.row_version AS TEXT) AS row_version
                 FROM memberships m JOIN identities i ON i.id = m.identity_id
                 WHERE m.company_id = ({active})"
            ),
            vec![hash.into()],
        ),
        stmt(
            format!(
                "SELECT r.company_id AS company_id, r.membership_id AS membership_id, r.role AS role
                 FROM membership_roles r WHERE r.company_id = ({active}) AND r.status = 'active'"
            ),
            vec![hash.into()],
        ),
        stmt(
            format!(
                "SELECT t.from_membership_id AS from_membership_id, t.to_membership_id AS to_membership_id, t.reason AS reason,
                        t.keep_outgoing AS keep_outgoing,
                        COALESCE(NULLIF(fi.name, ''), fi.email_normalized) AS from_name,
                        COALESCE(NULLIF(ti.name, ''), ti.email_normalized) AS to_name
                 FROM ownership_transfers t
                 JOIN memberships fm ON fm.company_id = t.company_id AND fm.id = t.from_membership_id
                 JOIN identities fi ON fi.id = fm.identity_id
                 JOIN memberships tm ON tm.company_id = t.company_id AND tm.id = t.to_membership_id
                 JOIN identities ti ON ti.id = tm.identity_id
                 WHERE t.company_id = ({active}) AND t.status = 'pending' AND ({mine}) IN (fm.identity_id, tm.identity_id)"
            ),
            vec![hash.into()],
        ),
    ]
}

/// Role names by membership, from rows of `company_id`, `membership_id` and `role`. A membership is
/// keyed by the pair: the same id can exist in two companies with different roles.
fn roles_by_membership(rows: &[Value]) -> std::collections::HashMap<(String, String), Vec<String>> {
    let mut roles: std::collections::HashMap<(String, String), Vec<String>> = Default::default();
    for row in rows {
        if let (Some(company), Some(membership), Some(role)) = (
            field(row, "company_id"),
            field(row, "membership_id"),
            field(row, "role"),
        ) {
            roles.entry((company, membership)).or_default().push(role);
        }
    }
    roles
}

async fn session(req: &Request, env: &Env) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(hash) = token_hash(req).await? else {
        return error(401, "signed_out");
    };
    let mut sets = crate::books::read_batch(&db, session_reads(&hash)).await?;
    let mut transfer = sets.pop().and_then(|mut rows| rows.pop());
    if let Some(row) = transfer.as_mut() {
        row["keep_outgoing"] = (number(row, "keep_outgoing") == 1).into();
    }
    let member_roles = sets.pop().unwrap_or_default();
    let members = sets.pop().unwrap_or_default();
    let company_roles = sets.pop().unwrap_or_default();
    let companies = sets.pop().unwrap_or_default();
    let Some(row) = settle_actor(&db, sets.pop().and_then(|mut rows| rows.pop())).await? else {
        return error(401, "signed_out");
    };
    if field(&row, "status").as_deref() == Some("replaced") {
        // Keep the cookie. Clearing it makes the next read `signed_out`, and the reload loses the notice.
        return error(401, "other_device");
    }
    if field(&row, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    let identity_id = field(&row, "identity_id").unwrap_or_default();
    let company_roles = roles_by_membership(&company_roles);
    let member_roles = roles_by_membership(&member_roles);
    let companies: Vec<Value> = companies
        .iter()
        .map(|item| {
            let membership_id = field(item, "membership_id").unwrap_or_default();
            let company_id = field(item, "id").unwrap_or_default();
            json!({
                "id": company_id,
                "name": field(item, "name"),
                "status": field(item, "status"),
                "seat_limit": number(item, "seat_limit"),
                "roles": company_roles.get(&(company_id.clone(), membership_id.clone())).cloned().unwrap_or_default(),
                "membership_id": membership_id,
            })
        })
        .collect();
    let active_id = field(&row, "company_id");
    let company = companies
        .iter()
        .find(|item| item.get("id").and_then(Value::as_str) == active_id.as_deref())
        .cloned();
    let members: Vec<Value> = if active_id.is_some() {
        members
            .iter()
            .map(|item| {
                let membership_id = field(item, "membership_id").unwrap_or_default();
                let company_id = field(item, "company_id").unwrap_or_default();
                json!({
                    "email": field(item, "email"),
                    "name": field(item, "name"),
                    "status": field(item, "status"),
                    "roles": member_roles.get(&(company_id, membership_id.clone())).cloned().unwrap_or_default(),
                    "membership_id": membership_id,
                    "row_version": field(item, "row_version"),
                })
            })
            .collect()
    } else {
        Vec::new()
    };
    Response::from_json(&json!({
        "identity": {
            "id": identity_id,
            "email": field(&row, "email"),
            "name": field(&row, "name"),
            "kind": field(&row, "kind"),
            "locale": field(&row, "locale").unwrap_or_else(|| "id".to_string()),
        },
        "company": company,
        "companies": companies,
        "members": members,
        "transfer": transfer,
    }))
}

async fn set_locale(req: &mut Request, env: &Env) -> Result<Response> {
    let body: LocaleBody = match json_body(req).await {
        Ok(body) => body,
        Err(_) => return error(400, "invalid_request"),
    };
    if body.locale != "id" && body.locale != "en" {
        return error(400, "invalid_request");
    }
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if field(&actor, "status").as_deref() == Some("replaced") {
        return error(401, "other_device");
    }
    if field(&actor, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    let identity_id = field(&actor, "identity_id").unwrap_or_default();
    let now = now_iso();
    run(
        &db,
        "UPDATE identities SET locale = ?1, row_version = row_version + 1 WHERE id = ?2",
        &[
            JsValue::from_str(&body.locale),
            JsValue::from_str(&identity_id),
        ],
    )
    .await?;
    audit(
        &db,
        &identity_kind(&actor),
        &identity_id,
        None,
        "locale_changed",
        &body.locale,
        &now,
    )
    .await?;
    Response::from_json(&json!({ "locale": body.locale }))
}

/// The signed-in person sets their own full name. The write and its audit row are one batch.
async fn set_name(req: &mut Request, env: &Env) -> Result<Response> {
    let body: NameBody = match json_body(req).await {
        Ok(body) => body,
        Err(_) => return error(400, "invalid_request"),
    };
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if field(&actor, "status").as_deref() == Some("replaced") {
        return error(401, "other_device");
    }
    if field(&actor, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    let name = match routes::person_name(&body.name) {
        Ok(name) => name,
        Err(rule) => return Ok(Response::from_json(&json!({"error": rule.0}))?.with_status(422)),
    };
    let statements = aequitas_store::access::rename(
        &field(&actor, "identity_id").unwrap_or_default(),
        &field(&actor, "session_id").unwrap_or_default(),
        &name,
        &new_id().await?,
        &identity_kind(&actor),
        &now_iso(),
    );
    let prepared = statements
        .iter()
        .map(|stmt| crate::books::prepare(&db, stmt))
        .collect::<Result<Vec<_>>>()?;
    let results = db.batch(prepared).await?;
    let written = results
        .first()
        .and_then(|result| result.meta().ok().flatten())
        .and_then(|meta| meta.changes)
        .unwrap_or(0);
    if written == 0 {
        // The session was replaced or signed out after it was read: nothing was written or audited.
        return match load_actor(req, &db).await? {
            Some(row) if field(&row, "status").as_deref() == Some("replaced") => {
                error(401, "other_device")
            }
            _ => error(401, "signed_out"),
        };
    }
    Response::from_json(&json!({ "name": name }))
}

async fn switch_company(req: &mut Request, env: &Env) -> Result<Response> {
    let body: SwitchBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if let Some(code) = ended(&actor) {
        return error(401, code);
    }
    let membership = first(
        &db,
        "SELECT id FROM memberships WHERE identity_id = ?1 AND company_id = ?2 AND status = 'active'",
        &[
            JsValue::from_str(&field(&actor, "identity_id").unwrap_or_default()),
            JsValue::from_str(&body.company_id),
        ],
    )
    .await?;
    let Some(membership) = membership else {
        return error(404, "not_found");
    };
    let session_id = field(&actor, "session_id").unwrap_or_default();
    let membership_id = field(&membership, "id").unwrap_or_default();
    // A revoked context stays revoked for this session; only a new sign-in brings the company back.
    // The writes hold that rule themselves, because a revoke can land after any read made here.
    let open = "EXISTS (SELECT 1 FROM sessions WHERE id = ?1 AND status = 'active')
        AND NOT EXISTS (SELECT 1 FROM session_contexts WHERE session_id = ?1 AND company_id = ?2 AND revoked_at IS NOT NULL)";
    let statements = vec![
        db.prepare(format!(
            "UPDATE session_contexts SET active = 0 WHERE session_id = ?1 AND {open}"
        ))
        .bind(&[
            JsValue::from_str(&session_id),
            JsValue::from_str(&body.company_id),
        ])?,
        db.prepare(format!(
            "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active)
             SELECT ?3, ?1, ?2, ?4, 1 WHERE {open}
             ON CONFLICT(session_id, company_id) DO UPDATE SET
               active = 1, membership_id = excluded.membership_id"
        ))
        .bind(&[
            JsValue::from_str(&session_id),
            JsValue::from_str(&body.company_id),
            JsValue::from_str(&new_id().await?),
            JsValue::from_str(&membership_id),
        ])?,
    ];
    if !changed_one(&db.batch(statements).await?, 1)? {
        let revoked = first(
            &db,
            "SELECT id FROM session_contexts WHERE session_id = ?1 AND company_id = ?2 AND revoked_at IS NOT NULL",
            &[
                JsValue::from_str(&session_id),
                JsValue::from_str(&body.company_id),
            ],
        )
        .await?;
        return match revoked {
            Some(_) => error(403, "access_revoked"),
            None => error(404, "not_found"),
        };
    }
    Response::from_json(&json!({"company_id": body.company_id}))
}

async fn company_member(
    req: &mut Request,
    env: &Env,
    company_id: &str,
    membership_id: &str,
) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if field(&actor, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    if field(&actor, "company_id").as_deref() != Some(company_id) {
        return error(404, "not_found");
    }
    let member = first(
        &db,
        "SELECT id, status, CAST(row_version AS TEXT) AS version FROM memberships WHERE company_id = ?1 AND id = ?2",
        &[
            JsValue::from_str(company_id),
            JsValue::from_str(membership_id),
        ],
    )
    .await?;
    let Some(member) = member else {
        return error(404, "not_found");
    };
    if req.method().as_ref() == "GET" {
        return Response::from_json(&json!({"id": field(&member, "id")}));
    }
    if req.method().as_ref() != "POST" {
        return error(404, "not_found");
    }
    let company = first(
        &db,
        "SELECT status FROM companies WHERE id = ?1",
        &[JsValue::from_str(company_id)],
    )
    .await?;
    let state = company
        .as_ref()
        .and_then(|row| field(row, "status"))
        .as_deref()
        .and_then(aequitas_core::access::parse_subscription_state)
        .unwrap_or(aequitas_core::access::SubscriptionState::Ended);
    let day = past_due_day(&db, company_id).await?;
    let roles = actor_roles(
        &db,
        company_id,
        &field(&actor, "membership_id").unwrap_or_default(),
    )
    .await?;
    if aequitas_core::access::company_decision(
        &roles,
        aequitas_core::access::Permission::MembershipManage,
        state,
        day,
        aequitas_core::access::CompanyAction::Write,
    ) == aequitas_core::access::AccessDecision::Forbidden
    {
        return error(403, "forbidden");
    }
    use aequitas_core::access::{CustomerRole, parse_customer_role, roles_compatible};
    let body: MemberChange = json_body(req).await?;
    let reason = match aequitas_core::ledger::text(
        body.reason.as_deref().unwrap_or_default(),
        5,
        aequitas_core::ledger::REASON_MAX,
        "reason_required",
    ) {
        Ok(reason) => reason,
        Err(rule) => return crate::books::invalid(rule),
    };
    let before: Vec<String> = all(&db,
        "SELECT role FROM membership_roles WHERE company_id = ?1 AND membership_id = ?2 AND status = 'active' ORDER BY role",
        &[JsValue::from_str(company_id), JsValue::from_str(membership_id)],
    ).await?.iter().filter_map(|row| field(row, "role")).collect();
    if before.iter().any(|name| name == "owner")
        || field(&actor, "membership_id").as_deref() == Some(membership_id)
    {
        return error(403, "forbidden");
    }
    if let Some(status) = body.status.as_deref() {
        return member_status(&db, &actor, &member, status, &body, &before, &reason).await;
    }
    if field(&member, "status").as_deref() != Some("active") {
        return error(403, "forbidden");
    }
    let mut after = match (body.roles, body.assign, body.remove) {
        (Some(roles), None, None) => roles,
        (None, Some(name), None) => {
            let mut next = before.clone();
            next.push(name);
            next
        }
        (None, None, Some(name))
            if parse_customer_role(&name).is_some_and(|role| role != CustomerRole::Owner) =>
        {
            before
                .iter()
                .filter(|role| **role != name)
                .cloned()
                .collect()
        }
        _ => return error(400, "invalid_change"),
    };
    after.sort();
    after.dedup();
    let Some(parsed) = after
        .iter()
        .map(|name| parse_customer_role(name))
        .collect::<Option<Vec<_>>>()
    else {
        return error(400, "invalid_role");
    };
    if parsed.contains(&CustomerRole::Owner) {
        return error(403, "forbidden");
    }
    if !roles_compatible(&parsed) {
        return error(400, "invalid_role");
    }
    let version = field(&member, "version");
    if body
        .expected_version
        .as_ref()
        .is_some_and(|expected| Some(expected) != version.as_ref())
    {
        return error(409, "conflict");
    }
    if before == after {
        return Response::from_json(&json!({"ok": true}));
    }

    let audit_id = new_id().await?;
    let now = now_iso();
    let identity_id = field(&actor, "identity_id").unwrap_or_default();
    let guard = aequitas_store::batch::guard(&["owner", "manager"]);
    let update = crate::books::prepare(&db, &aequitas_store::batch::stmt(
        format!("UPDATE memberships SET row_version = row_version + 1
                 WHERE company_id = ?1 AND id = ?6 AND status = 'active' AND row_version = CAST(?7 AS INTEGER)
                 AND NOT EXISTS (SELECT 1 FROM membership_roles WHERE company_id = ?1 AND membership_id = ?6 AND role = 'owner' AND status = 'active')
                 AND {guard}"),
        vec![company_id.into(), field(&actor, "session_id").into(), field(&actor, "membership_id").into(),
             now.as_str().into(), identity_id.as_str().into(), membership_id.into(), version.into()],
    ))?;
    let company = JsValue::from_str(company_id);
    let member = JsValue::from_str(membership_id);
    let audit = JsValue::from_str(&audit_id);
    let mut statements = vec![update, db.prepare(
        "INSERT INTO customer_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, before_json, after_json, reason, request_id)
         SELECT ?1, ?1, ?2, 'customer', ?3, ?4, 'membership_roles', ?5, ?6, ?7, ?8, ?1 WHERE changes() = 1",
    ).bind(&[
        audit.clone(), JsValue::from_str(&now), JsValue::from_str(&identity_id), company.clone(), member.clone(),
        JsValue::from_str(&json!(before).to_string()), JsValue::from_str(&json!(after).to_string()), JsValue::from_str(&reason),
    ])?];
    for role in before.iter().filter(|role| !after.contains(role)) {
        statements.push(db.prepare(
            "UPDATE membership_roles SET status = 'inactive' WHERE company_id = ?1 AND membership_id = ?2 AND role = ?3
             AND EXISTS (SELECT 1 FROM customer_audit WHERE id = ?4)",
        ).bind(&[company.clone(), member.clone(), JsValue::from_str(role), audit.clone()])?);
    }
    for role in after.iter().filter(|role| !before.contains(role)) {
        statements.push(
            db.prepare(
                "INSERT INTO membership_roles (company_id, membership_id, role, status)
             SELECT ?1, ?2, ?3, 'active' WHERE EXISTS (SELECT 1 FROM customer_audit WHERE id = ?4)
             ON CONFLICT(company_id, membership_id, role) DO UPDATE SET status = 'active'",
            )
            .bind(&[
                company.clone(),
                member.clone(),
                JsValue::from_str(role),
                audit.clone(),
            ])?,
        );
    }
    if db.batch(statements).await?[0]
        .meta()?
        .and_then(|meta| meta.changes)
        != Some(1)
    {
        return error(409, "conflict");
    }
    Response::from_json(&json!({"ok": true}))
}

/// Deactivate (`inactive`) or reactivate (`active`) a membership. The caller has checked the session,
/// the permission, the subscription, the reason, and that the target is neither the owner nor the actor.
async fn member_status(
    db: &D1Database,
    actor: &Value,
    member: &Value,
    status: &str,
    body: &MemberChange,
    before: &[String],
    reason: &str,
) -> Result<Response> {
    let from = match status {
        "inactive" => "active",
        "active" => "inactive",
        _ => return error(400, "invalid_change"),
    };
    let current = field(member, "status");
    // A membership that never took a seat is activated by its invitation only.
    if current.as_deref() == Some("pending") {
        return error(403, "forbidden");
    }
    let mut roles = body.roles.clone().unwrap_or_default();
    if status == "active" {
        if roles.iter().any(|role| role == "owner") {
            return error(403, "forbidden");
        }
        let Some(valid) = validated_invitation_roles(roles) else {
            return error(400, "invalid_role");
        };
        roles = valid;
    }
    let version = field(member, "version").unwrap_or_default();
    if current.as_deref() != Some(from)
        || body
            .expected_version
            .as_ref()
            .is_some_and(|expected| *expected != version)
    {
        return error(409, "conflict");
    }
    let membership_id = field(member, "id").unwrap_or_default();
    let identity_id = field(actor, "identity_id").unwrap_or_default();
    let now = now_iso();
    let write = MemberWrite {
        actor: &aequitas_store::batch::Actor {
            company_id: &field(actor, "company_id").unwrap_or_default(),
            session_id: &field(actor, "session_id").unwrap_or_default(),
            membership_id: &field(actor, "membership_id").unwrap_or_default(),
            identity_id: &identity_id,
            now: &now,
            roles: &["owner", "manager"],
        },
        membership_id: &membership_id,
        version: &version,
    };
    let before_json = json!(before).to_string();
    let after_json = (status == "active").then(|| json!(roles).to_string());
    let event = Event {
        id: &new_id().await?,
        now: &now,
        actor_kind: &identity_kind(actor),
        actor_id: &identity_id,
        company_id: Some(write.actor.company_id),
        action: if status == "active" {
            "membership_reactivate"
        } else {
            "membership_deactivate"
        },
        target: &membership_id,
        reason: Some(reason),
        before_json: Some(&before_json),
        after_json: after_json.as_deref(),
    };
    let statements = if status == "active" {
        reactivate_member(&write, &roles, &event)
    } else {
        deactivate_member(&write, &event, &new_id().await?)
    };
    let statements = statements
        .iter()
        .map(|statement| crate::books::prepare(db, statement))
        .collect::<Result<Vec<_>>>()?;
    match db.batch(statements).await {
        Ok(results) if changed_one(&results, 0)? => Response::from_json(&json!({"ok": true})),
        Ok(_) => error(409, "conflict"),
        Err(failure) if failure.to_string().contains("company seats full") => {
            error(409, "seats_full")
        }
        Err(failure) => Err(failure),
    }
}

async fn preview(req: &mut Request, env: &Env) -> Result<Response> {
    let body: TokenBody = json_body(req).await?;
    let hash = hash_token(&body.token).await?;
    let db = env.d1("DB")?;
    let row = first(
        &db,
        "SELECT c.name AS company_name, i.email_normalized AS email
         FROM invitations i JOIN companies c ON c.id = i.company_id
         WHERE i.token_hash = ?1 AND i.kind = 'invitation' AND i.status = 'pending' AND i.expires_at > ?2",
        &[JsValue::from_str(&hash), JsValue::from_str(&now_iso())],
    )
    .await?;
    let Some(row) = row else {
        return error(404, "not_found");
    };
    Response::from_json(&json!({
        "company_name": field(&row, "company_name"),
        "email": field(&row, "email"),
    }))
}

async fn accept(req: &mut Request, env: &Env) -> Result<Response> {
    let body: AcceptBody = json_body(req).await?;
    let hash = hash_token(&body.token).await?;
    let db = env.d1("DB")?;
    let now = now_iso();
    let invite = load_link(&db, &hash, "invitation", &now).await?;
    let Some(invite) = invite else {
        return error(404, "not_found");
    };
    let roles_json = field(&invite, "roles_json").unwrap_or_else(|| "[]".to_string());
    let Some(roles) = parsed_invitation_roles(&roles_json) else {
        return error(400, "invalid_role");
    };
    let company_id = field(&invite, "company_id").unwrap_or_default();
    // Owner is granted only for a company-setup link: roles are exactly owner, and the company has none yet.
    // Ownership transfer moves the existing owner row and does not come through this path.
    if roles.iter().any(|role| role == "owner") {
        let owners: i64 = scalar(
            &db,
            "SELECT COUNT(*) AS n FROM membership_roles
             WHERE company_id = ?1 AND role = 'owner' AND status = 'active'",
            &[JsValue::from_str(&company_id)],
        )
        .await?;
        if owners > 0 {
            return error(400, "invalid_role");
        }
    }
    if !seat_available(&db, &company_id).await? {
        return error(409, "seats_full");
    }
    let has_credential = field(&invite, "identity_id").is_some()
        && scalar(
            &db,
            "SELECT COUNT(*) AS n FROM credentials WHERE identity_id = ?1 AND status = 'active'",
            &[JsValue::from_str(
                &field(&invite, "identity_id").unwrap_or_default(),
            )],
        )
        .await?
            > 0;
    if has_credential {
        let session_id = current_identity(req, &db).await?;
        if session_id.as_deref() != field(&invite, "identity_id").as_deref() {
            return error(401, "sign_in_required");
        }
        return activate_membership(&db, &invite, &roles, None).await;
    }
    let Some(password) = body.password else {
        return error(400, "password_required");
    };
    if !password::length_ok(&password) {
        return error(400, "password_length");
    }
    let pepper = match load_pepper(env).await? {
        Ok(value) => value,
        Err(response) => return Ok(response),
    };
    let credential = access::hash_password(&password, &pepper).await?;
    activate_membership(&db, &invite, &roles, Some(credential)).await
}

async fn recovery_start(req: &mut Request, env: &Env, ctx: &Context) -> Result<Response> {
    let body: EmailBody = json_body(req).await?;
    let email = routes::normalize_email(&body.email);
    let db = env.d1("DB")?;
    // One counter per address, registered or not, so the limit says nothing about who has a login.
    // Sign-in lowercases what it counts, so no sign-in can reach the uppercase key.
    let requests = record_failure(
        &db,
        &format!("RECOVERY:{email}"),
        &now_iso(),
        &shift_ms(-3_600_000.0),
    )
    .await?;
    if requests <= routes::RECOVERY_LIMIT {
        // The lookup and the mail run after the answer: a known address takes no longer than another.
        let env = env.clone();
        ctx.wait_until(async move {
            if send_recovery(&env, &email).await.is_err() {
                worker::console_log!("a recovery link was not sent");
            }
        });
    }
    Response::from_json(&json!({"ok": true}))
}

async fn send_recovery(env: &Env, email: &str) -> Result<()> {
    let db = env.d1("DB")?;
    let row = first(
        &db,
        "SELECT id FROM identities WHERE email_normalized = ?1 AND status = 'active'",
        &[JsValue::from_str(email)],
    )
    .await?;
    let Some(row) = row else {
        return Ok(());
    };
    let identity_id = field(&row, "id").unwrap_or_default();
    send_personal_link(
        env,
        &db,
        "recovery",
        None,
        email,
        Some(&identity_id),
        "[]",
        Vec::new(),
    )
    .await
}

async fn load_password_link(db: &D1Database, hash: &str, now: &str) -> Result<Option<Value>> {
    first(
        db,
        "SELECT id, identity_id, kind,
                (SELECT i.kind FROM identities i WHERE i.id = invitations.identity_id) AS identity_kind
         FROM invitations
         WHERE token_hash = ?1 AND status = 'pending' AND expires_at > ?2 AND kind IN ('recovery', 'setup')",
        &[JsValue::from_str(hash), JsValue::from_str(now)],
    )
    .await
}

async fn recovery_preview(req: &mut Request, env: &Env) -> Result<Response> {
    let body: TokenBody = json_body(req).await?;
    let hash = hash_token(&body.token).await?;
    let db = env.d1("DB")?;
    if load_password_link(&db, &hash, &now_iso()).await?.is_none() {
        return error(404, "not_found");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn recovery_confirm(req: &mut Request, env: &Env) -> Result<Response> {
    let body: AcceptBody = json_body(req).await?;
    let Some(password) = body.password else {
        return error(400, "password_required");
    };
    if !password::length_ok(&password) {
        return error(400, "password_length");
    }
    let hash = hash_token(&body.token).await?;
    let db = env.d1("DB")?;
    let now = now_iso();
    let link = load_password_link(&db, &hash, &now).await?;
    let Some(link) = link else {
        return error(404, "not_found");
    };
    let identity_id = field(&link, "identity_id").unwrap_or_default();
    let pepper = match load_pepper(env).await? {
        Ok(value) => value,
        Err(response) => return Ok(response),
    };
    let credential = access::hash_password(&password, &pepper).await?;
    let now = now_iso();
    let link_id = field(&link, "id").unwrap_or_default();
    // Before the last statement accepts the link, every write checks that it is still valid.
    let valid = "EXISTS (SELECT 1 FROM invitations WHERE id = ?1 AND status = 'pending' AND expires_at > ?2)";
    let binds = [
        JsValue::from_str(&link_id),
        JsValue::from_str(&now),
        JsValue::from_str(&identity_id),
    ];
    let kind = field(&link, "identity_kind").unwrap_or_else(|| "customer".to_string());
    let audit = audit_after(
        "platform_audit",
        &Event {
            id: &new_id().await?,
            now: &now,
            actor_kind: &kind,
            actor_id: &identity_id,
            action: "password_set",
            target: &identity_id,
            ..Default::default()
        },
    );
    let statements = vec![
        db.prepare(format!("UPDATE credentials SET status = 'retired' WHERE identity_id = ?3 AND status = 'active' AND {valid}")).bind(&binds)?,
        db.prepare(format!(
            "INSERT INTO credentials (id, identity_id, password_hash, salt, algorithm, params_version, status, created_at)
             SELECT ?4, ?3, ?5, ?6, ?7, ?8, 'active', ?2 WHERE {valid}",
        ))
        .bind(&[
            binds[0].clone(), binds[1].clone(), binds[2].clone(),
            JsValue::from_str(&new_id().await?),
            JsValue::from_str(&credential.password_hash),
            JsValue::from_str(&credential.salt_hex),
            JsValue::from_str(credential.algorithm),
            JsValue::from_str(&credential.params_version),
        ])?,
        db.prepare(format!("UPDATE sessions SET status = 'revoked' WHERE identity_id = ?3 AND status = 'active' AND {valid}")).bind(&binds)?,
        db.prepare(format!("UPDATE invitations SET status = 'superseded' WHERE identity_id = ?3 AND kind = 'recovery' AND status = 'pending' AND id <> ?1 AND {valid}")).bind(&binds)?,
        db.prepare("UPDATE invitations SET status = 'accepted' WHERE id = ?1 AND status = 'pending' AND expires_at > ?2").bind(&binds[..2])?,
        crate::books::prepare(&db, &audit)?,
    ];
    if !changed_one(&db.batch(statements).await?, 4)? {
        return error(404, "not_found");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn create_company(req: &mut Request, env: &Env) -> Result<Response> {
    let Some(operator_id) = current_operator(req, env).await? else {
        return error(403, "forbidden");
    };
    let body: CompanyBody = json_body(req).await?;
    if body.seat_limit < 1 || body.name.trim().is_empty() {
        return error(400, "invalid_company");
    }
    let email = routes::normalize_email(&body.owner_email);
    let db = env.d1("DB")?;
    let now = now_iso();
    let company_id = new_id().await?;
    let existing = first(
        &db,
        "SELECT id, kind FROM identities WHERE email_normalized = ?1",
        &[JsValue::from_str(&email)],
    )
    .await?;
    let identity_id = if let Some(row) = existing {
        if field(&row, "kind").as_deref() == Some("operator") {
            return error(409, "email_in_use");
        }
        field(&row, "id").unwrap_or_default()
    } else {
        let id = new_id().await?;
        run(
            &db,
            "INSERT INTO identities (id, kind, email_normalized, name, status) VALUES (?1, 'customer', ?2, ?3, 'active')",
            &[
                JsValue::from_str(&id),
                JsValue::from_str(&email),
                JsValue::from_str(&body.owner_name),
            ],
        )
        .await?;
        id
    };
    run(
        &db,
        "INSERT INTO companies (id, name, status, seat_limit) VALUES (?1, ?2, 'active', ?3)",
        &[
            JsValue::from_str(&company_id),
            JsValue::from_str(body.name.trim()),
            JsValue::from_f64(body.seat_limit as f64),
        ],
    )
    .await?;
    run(
        &db,
        "INSERT INTO memberships (id, company_id, identity_id, status) VALUES (?1, ?2, ?3, 'pending')",
        &[
            JsValue::from_str(&new_id().await?),
            JsValue::from_str(&company_id),
            JsValue::from_str(&identity_id),
        ],
    )
    .await?;
    let sent = send_personal_link(
        env,
        &db,
        "invitation",
        Some(&company_id),
        &email,
        Some(&identity_id),
        "[\"owner\"]",
        Vec::new(),
    )
    .await;
    audit(
        &db,
        "operator",
        &operator_id,
        Some(&company_id),
        "company_create",
        &company_id,
        &now,
    )
    .await?;
    // The company is saved either way: say so, and whether the mail left.
    Response::from_json(
        &json!({"ok": true, "company_id": company_id, "invitation_sent": sent.is_ok()}),
    )
}

async fn setup_link(req: &Request, env: &Env, identity_id: &str) -> Result<Response> {
    let Some(operator_id) = current_operator(req, env).await? else {
        return error(403, "forbidden");
    };
    let db = env.d1("DB")?;
    let row = first(
        &db,
        "SELECT email_normalized FROM identities WHERE id = ?1",
        &[JsValue::from_str(identity_id)],
    )
    .await?;
    let Some(row) = row else {
        return error(404, "not_found");
    };
    let email = field(&row, "email_normalized").unwrap_or_default();
    let before = scalar(&db, "SELECT COUNT(*) AS n FROM membership_roles", &[]).await?;
    let now = now_iso();
    let audit_id = new_id().await?;
    let event = Event {
        id: &audit_id,
        now: &now,
        actor_kind: "operator",
        actor_id: &operator_id,
        action: "setup_link",
        target: identity_id,
        ..Default::default()
    };
    let audits = vec![
        crate::books::prepare(&db, &audit_after("platform_audit", &event))?,
        crate::books::prepare(&db, &mirror_to_memberships(&event, identity_id))?,
    ];
    if send_personal_link(
        env,
        &db,
        "setup",
        None,
        &email,
        Some(identity_id),
        "[]",
        audits,
    )
    .await
    .is_err()
    {
        return error(502, "send_failed");
    }
    let after = scalar(&db, "SELECT COUNT(*) AS n FROM membership_roles", &[]).await?;
    if before != after {
        return error(500, "unavailable");
    }
    Response::from_json(&json!({"ok": true}))
}

#[allow(clippy::too_many_arguments)]
async fn send_personal_link(
    env: &Env,
    db: &D1Database,
    kind: &str,
    company_id: Option<&str>,
    email: &str,
    identity_id: Option<&str>,
    roles_json: &str,
    // Run after the new link in the same batch.
    follow: Vec<D1PreparedStatement>,
) -> Result<()> {
    let (token, token_hash, expires) = new_link().await?;
    let id = new_id().await?;
    let supersede = "UPDATE invitations SET status = 'superseded'
         WHERE email_normalized = ?1 AND kind = ?2 AND status = 'pending' AND ifnull(company_id, '') = ?3";
    let older = [
        JsValue::from_str(email),
        JsValue::from_str(kind),
        JsValue::from_str(company_id.unwrap_or("")),
    ];
    // A recovery link is asked for by someone who may hold a working one, so the older links are
    // cancelled only after the new mail was sent.
    let after_send = kind == "recovery";
    let mut statements = Vec::new();
    if !after_send {
        statements.push(db.prepare(supersede).bind(&older)?);
    }
    statements.push(
        db.prepare(
            "INSERT INTO invitations (
                id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', ?8)",
        )
        .bind(&[
            JsValue::from_str(&id),
            company_id.map(|value| JsValue::from_str(value)).unwrap_or(JsValue::NULL),
            JsValue::from_str(email),
            identity_id.map(|value| JsValue::from_str(value)).unwrap_or(JsValue::NULL),
            JsValue::from_str(&token_hash),
            JsValue::from_str(roles_json),
            JsValue::from_str(kind),
            JsValue::from_str(&expires),
        ])?,
    );
    statements.extend(follow);
    db.batch(statements).await?;
    email_link(env, kind, email, &token).await?;
    if after_send {
        // Older ones only: two requests at once must not cancel each other's link.
        let [email, kind, company] = older;
        run(
            db,
            &format!("{supersede} AND rowid < (SELECT rowid FROM invitations WHERE id = ?4)"),
            &[email, kind, company, JsValue::from_str(&id)],
        )
        .await?;
    }
    Ok(())
}

/// A link's token, the hash that is stored for it, and when it stops working.
async fn new_link() -> Result<(String, String, String)> {
    let raw = access::random_bytes(HASH_LEN).await?;
    Ok((
        password::encode_hex(&raw),
        sha256_hex(&raw).await?,
        shift_ms((routes::LINK_TTL_SECS as f64) * 1000.0),
    ))
}

/// Who the latest owner invitation of a company went to.
async fn owner_invitee(db: &D1Database, company_id: &str) -> Result<Option<Value>> {
    first(
        db,
        "SELECT v.email_normalized AS email, v.identity_id AS identity_id, m.id AS membership_id
         FROM invitations v
         JOIN memberships m ON m.company_id = v.company_id AND m.identity_id = v.identity_id
         WHERE v.company_id = ?1 AND v.kind = 'invitation' AND v.roles_json = '[\"owner\"]'
         ORDER BY v.rowid DESC LIMIT 1",
        &[JsValue::from_str(company_id)],
    )
    .await
}

/// Sends the owner invitation again while nobody has accepted one: the first mail failed or the link
/// expired. It goes to the same person.
async fn owner_invitation(req: &Request, env: &Env, company_id: &str) -> Result<Response> {
    let Some(operator_id) = current_operator(req, env).await? else {
        return error(403, "forbidden");
    };
    let db = env.d1("DB")?;
    if company_owner(&db, company_id).await?.is_some() {
        return error(409, "owner_exists");
    }
    let Some(invitee) = owner_invitee(&db, company_id).await? else {
        return error(404, "not_found");
    };
    if !seat_available(&db, company_id).await? {
        return error(409, "seats_full");
    }
    let email = field(&invitee, "email").unwrap_or_default();
    let (token, token_hash, expires) = new_link().await?;
    let statements = reissue_owner_invitation_writes(
        &OwnerInvitation {
            id: &new_id().await?,
            email: &email,
            identity_id: &field(&invitee, "identity_id").unwrap_or_default(),
            membership_id: &field(&invitee, "membership_id").unwrap_or_default(),
            token_hash: &token_hash,
            expires_at: &expires,
        },
        &Event {
            id: &new_id().await?,
            now: &now_iso(),
            actor_kind: "operator",
            actor_id: &operator_id,
            company_id: Some(company_id),
            action: "owner_invitation",
            ..Default::default()
        },
    );
    let statements = statements
        .iter()
        .map(|statement| crate::books::prepare(&db, statement))
        .collect::<Result<Vec<_>>>()?;
    // Statement 1 is the new invitation. An accept or a new member can land after the reads above.
    if !changed_one(&db.batch(statements).await?, 1)? {
        return error(409, "conflict");
    }
    if email_link(env, "invitation", &email, &token).await.is_err() {
        return error(502, "send_failed");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn email_link(env: &Env, kind: &str, email: &str, token: &str) -> Result<()> {
    let path = if kind == "invitation" {
        "invitation"
    } else {
        "recovery"
    };
    let origin = env.var("PUBLIC_ORIGIN")?.to_string();
    let from = env.var("MAIL_FROM")?.to_string();
    let key = resend_key(env).await?;
    let link = format!("{origin}/{path}?token={token}");
    let payload = json!({
        "from": from,
        "to": [email],
        "subject": "Aequitas",
        "text": format!("Open this link to continue. It expires in 4 hours and works once.\n\n{link}"),
    });
    let headers = Headers::new();
    headers.set("Authorization", &format!("Bearer {key}"))?;
    headers.set("Content-Type", "application/json")?;
    let mut init = RequestInit::new();
    init.with_method(Method::Post)
        .with_headers(headers)
        .with_body(Some(JsValue::from_str(&payload.to_string())));
    let request = Request::new_with_init("https://api.resend.com/emails", &init)?;
    let signal = worker::web_sys::AbortSignal::timeout_with_u32(20_000).into();
    let response = Fetch::Request(request).send_with_signal(&signal).await?;
    if !(200..300).contains(&response.status_code()) {
        return Err(worker::Error::RustError("send failed".into()));
    }
    Ok(())
}

// Each statement after the first only runs when the previous one changed a row.
async fn activate_membership(
    db: &D1Database,
    invite: &Value,
    roles: &[String],
    credential: Option<access::PasswordCredential>,
) -> Result<Response> {
    let company_id = field(invite, "company_id").unwrap_or_default();
    let link_id = field(invite, "id").unwrap_or_default();
    let now = now_iso();
    let invitation_is_live = "EXISTS (SELECT 1 FROM invitations WHERE id = ?3 AND status = 'pending' AND expires_at > ?4)";
    let (identity_id, membership_id, mut statements) =
        if let Some(identity_id) = field(invite, "identity_id") {
            let membership_id = membership_id(db, &company_id, &identity_id).await?;
            let claim = db
                .prepare(format!(
                    "UPDATE memberships SET status = 'active'
             WHERE company_id = ?1 AND id = ?2 AND status = 'pending' AND {invitation_is_live}"
                ))
                .bind(&[
                    JsValue::from_str(&company_id),
                    JsValue::from_str(&membership_id),
                    JsValue::from_str(&link_id),
                    JsValue::from_str(&now),
                ])?;
            (identity_id, membership_id, vec![claim])
        } else {
            let identity_id = new_id().await?;
            let membership_id = new_id().await?;
            let email = field(invite, "email_normalized").unwrap_or_default();
            let identity = db
                .prepare(format!(
                    "INSERT INTO identities (id, kind, email_normalized, name, status)
             SELECT ?1, 'customer', ?2, ?2, 'active' WHERE {invitation_is_live}
             ON CONFLICT(email_normalized) DO NOTHING"
                ))
                .bind(&[
                    JsValue::from_str(&identity_id),
                    JsValue::from_str(&email),
                    JsValue::from_str(&link_id),
                    JsValue::from_str(&now),
                ])?;
            let membership = db
                .prepare(
                    "INSERT INTO memberships (id, company_id, identity_id, status)
             SELECT ?1, ?2, ?3, 'active' WHERE changes() = 1",
                )
                .bind(&[
                    JsValue::from_str(&membership_id),
                    JsValue::from_str(&company_id),
                    JsValue::from_str(&identity_id),
                ])?;
            (identity_id, membership_id, vec![identity, membership])
        };
    for role in roles {
        statements.push(
            db.prepare(
                "INSERT INTO membership_roles (company_id, membership_id, role, status)
             SELECT ?1, ?2, ?3, 'active' WHERE changes() = 1
             ON CONFLICT(company_id, membership_id, role) DO UPDATE SET status = 'active'",
            )
            .bind(&[
                JsValue::from_str(&company_id),
                JsValue::from_str(&membership_id),
                JsValue::from_str(role),
            ])?,
        );
    }
    if let Some(credential) = credential {
        statements.push(db.prepare(
            "INSERT INTO credentials (id, identity_id, password_hash, salt, algorithm, params_version, status, created_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'active', ?7 WHERE changes() = 1",
        ).bind(&[
            JsValue::from_str(&new_id().await?),
            JsValue::from_str(&identity_id),
            JsValue::from_str(&credential.password_hash),
            JsValue::from_str(&credential.salt_hex),
            JsValue::from_str(credential.algorithm),
            JsValue::from_str(&credential.params_version),
            JsValue::from_str(&now),
        ])?);
    }
    statements.push(db.prepare(
        "UPDATE invitations SET status = 'accepted', identity_id = ?2 WHERE id = ?1 AND changes() = 1",
    ).bind(&[JsValue::from_str(&link_id), JsValue::from_str(&identity_id)])?);
    let audit = audit_after(
        "customer_audit",
        &Event {
            id: &new_id().await?,
            now: &now,
            actor_kind: "customer",
            actor_id: &identity_id,
            company_id: Some(&company_id),
            action: "invitation_accept",
            target: &membership_id,
            after_json: Some(&json!(roles).to_string()),
            ..Default::default()
        },
    );
    statements.push(crate::books::prepare(db, &audit)?);
    match db.batch(statements).await {
        Ok(results) => {
            if results[0].meta()?.and_then(|meta| meta.changes) == Some(1) {
                Response::from_json(&json!({"ok": true}))
            } else {
                error(409, "not_pending")
            }
        }
        Err(failure) if failure.to_string().contains("company seats full") => {
            error(409, "seats_full")
        }
        Err(failure) => Err(failure),
    }
}

async fn seat_available(db: &D1Database, company_id: &str) -> Result<bool> {
    Ok(scalar(db,
        "SELECT seat_limit > (SELECT COUNT(*) FROM memberships WHERE company_id = ?1 AND status = 'active') AS n
         FROM companies WHERE id = ?1",
        &[JsValue::from_str(company_id)],
    ).await? > 0)
}

/// Known, compatible roles from an invitation. `["owner"]` is a company-setup link. Any other list must not include owner.
fn parsed_invitation_roles(roles_json: &str) -> Option<Vec<String>> {
    validated_invitation_roles(serde_json::from_str(roles_json).ok()?)
}

fn validated_invitation_roles(mut names: Vec<String>) -> Option<Vec<String>> {
    names.sort();
    names.dedup();
    let mut parsed = Vec::new();
    for name in &names {
        parsed.push(aequitas_core::access::parse_customer_role(name)?);
    }
    if parsed.is_empty() || !aequitas_core::access::roles_compatible(&parsed) {
        return None;
    }
    if parsed.contains(&aequitas_core::access::CustomerRole::Owner) && parsed.len() != 1 {
        return None;
    }
    Some(names)
}

async fn load_link(db: &D1Database, hash: &str, kind: &str, now: &str) -> Result<Option<Value>> {
    first(
        db,
        "SELECT v.id, v.company_id, v.email_normalized, v.roles_json,
                COALESCE(v.identity_id, (
                  SELECT i.id FROM identities i JOIN memberships m ON m.identity_id = i.id
                  WHERE i.email_normalized = v.email_normalized AND i.kind = 'customer'
                    AND m.company_id = v.company_id AND m.status = 'pending'
                )) AS identity_id
         FROM invitations v
         WHERE v.token_hash = ?1 AND v.kind = ?2 AND v.status = 'pending' AND v.expires_at > ?3",
        &[
            JsValue::from_str(hash),
            JsValue::from_str(kind),
            JsValue::from_str(now),
        ],
    )
    .await
}

async fn membership_id(db: &D1Database, company_id: &str, identity_id: &str) -> Result<String> {
    let row = first(
        db,
        "SELECT id FROM memberships WHERE company_id = ?1 AND identity_id = ?2",
        &[
            JsValue::from_str(company_id),
            JsValue::from_str(identity_id),
        ],
    )
    .await?;
    Ok(row.and_then(|row| field(&row, "id")).unwrap_or_default())
}

async fn current_identity(req: &Request, db: &D1Database) -> Result<Option<String>> {
    Ok(load_actor(req, db)
        .await?
        .filter(|actor| ended(actor).is_none())
        .and_then(|actor| field(&actor, "identity_id")))
}

/// The refusal code for a session that is no longer `active`.
fn ended(actor: &Value) -> Option<&'static str> {
    match field(actor, "status").as_deref() {
        Some("active") => None,
        Some("replaced") => Some("other_device"),
        _ => Some("signed_out"),
    }
}

async fn current_operator(req: &Request, env: &Env) -> Result<Option<String>> {
    let db = env.d1("DB")?;
    let Some(identity_id) = current_identity(req, &db).await? else {
        return Ok(None);
    };
    let row = first(
        &db,
        "SELECT o.identity_id AS id FROM operator_roles o
         JOIN identities i ON i.id = o.identity_id
         WHERE o.identity_id = ?1 AND o.role = 'platform_owner' AND i.kind = 'operator' AND i.status = 'active'",
        &[JsValue::from_str(&identity_id)],
    )
    .await?;
    Ok(row.and_then(|row| field(&row, "id")))
}

async fn failure_count(db: &D1Database, email: &str, hour_ago: &str) -> Result<i64> {
    let row = first(
        db,
        "SELECT failures, window_started_at FROM login_failures WHERE email_normalized = ?1",
        &[JsValue::from_str(email)],
    )
    .await?;
    Ok(match row {
        Some(row)
            if field(&row, "window_started_at")
                .unwrap_or_default()
                .as_str()
                > hour_ago =>
        {
            row.get("failures").and_then(Value::as_i64).unwrap_or(0)
        }
        _ => 0,
    })
}

/// Counts one more event for `key` in its hour window and returns the count. One statement, so that
/// parallel requests cannot all get the same number.
async fn record_failure(db: &D1Database, key: &str, now: &str, hour_ago: &str) -> Result<i64> {
    let row = first(
        db,
        "INSERT INTO login_failures (email_normalized, window_started_at, failures) VALUES (?1, ?2, 1)
         ON CONFLICT(email_normalized) DO UPDATE SET
           failures = CASE WHEN login_failures.window_started_at > ?3 THEN login_failures.failures + 1 ELSE 1 END,
           window_started_at = CASE WHEN login_failures.window_started_at > ?3 THEN login_failures.window_started_at ELSE ?2 END
         RETURNING failures",
        &[JsValue::from_str(key), JsValue::from_str(now), JsValue::from_str(hour_ago)],
    )
    .await?;
    Ok(row
        .and_then(|row| row.get("failures").and_then(Value::as_i64))
        .unwrap_or(i64::MAX))
}

/// Re-check the signed-in person's password. Wrong ones count toward the sign-in limit.
/// `Some` is the refusal.
async fn refuse_password(
    db: &D1Database,
    env: &Env,
    actor: &Value,
    password: &str,
) -> Result<Option<Response>> {
    let email = field(actor, "email").unwrap_or_default();
    let hour_ago = shift_ms(-3_600_000.0);
    if failure_count(db, &email, &hour_ago).await? >= routes::FAILURE_LIMIT {
        return error(429, "too_many_attempts").map(Some);
    }
    let credential = first(
        db,
        "SELECT password_hash, salt, params_version FROM credentials
         WHERE identity_id = ?1 AND status = 'active'",
        &[JsValue::from_str(
            &field(actor, "identity_id").unwrap_or_default(),
        )],
    )
    .await?;
    let Some(credential) = credential else {
        return error(401, "invalid_login").map(Some);
    };
    let pepper = match load_pepper(env).await? {
        Ok(value) => value,
        Err(response) => return Ok(Some(response)),
    };
    let matched = access::verify_password(
        password,
        &field(&credential, "salt").unwrap_or_default(),
        &field(&credential, "password_hash").unwrap_or_default(),
        &field(&credential, "params_version").unwrap_or_default(),
        &pepper,
    )
    .await?;
    if matched {
        return Ok(None);
    }
    record_failure(db, &email, &now_iso(), &hour_ago).await?;
    error(401, "invalid_login").map(Some)
}

async fn audit(
    db: &D1Database,
    actor_kind: &str,
    actor_id: &str,
    company_id: Option<&str>,
    action: &str,
    target: &str,
    now: &str,
) -> Result<()> {
    let id = new_id().await?;
    run(
        db,
        "INSERT INTO platform_audit (
            id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id
        ) VALUES (?1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?1)",
        &[
            JsValue::from_str(&id),
            JsValue::from_str(now),
            JsValue::from_str(actor_kind),
            JsValue::from_str(actor_id),
            company_id
                .map(|value| JsValue::from_str(value))
                .unwrap_or(JsValue::NULL),
            JsValue::from_str(action),
            JsValue::from_str(target),
        ],
    )
    .await
}

pub(crate) async fn token_hash(req: &Request) -> Result<Option<String>> {
    let Some(token) = session_token(req.headers().get("Cookie")?) else {
        return Ok(None);
    };
    let Some(raw) = password::decode_hex::<HASH_LEN>(&token) else {
        return Ok(None);
    };
    Ok(Some(sha256_hex(&raw).await?))
}

async fn hash_token(token: &str) -> Result<String> {
    let Some(raw) = password::decode_hex::<HASH_LEN>(token) else {
        return Ok(String::new());
    };
    sha256_hex(&raw).await
}

fn session_token(header: Option<String>) -> Option<String> {
    let header = header?;
    for part in header.split(';') {
        let (name, value) = part.trim().split_once('=')?;
        if name == "__Host-session" && !value.is_empty() {
            return Some(value.to_string());
        }
    }
    None
}

fn session_cookie(token: &str) -> String {
    format!("__Host-session={token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200")
}

fn clear_cookie() -> String {
    "__Host-session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0".to_string()
}

async fn resend_key(env: &Env) -> Result<String> {
    let store = env.secret_store("RESEND_API_KEY")?;
    store
        .get()
        .await?
        .ok_or_else(|| worker::Error::RustError("missing resend key".into()))
}

pub(crate) async fn all(db: &D1Database, sql: &str, binds: &[JsValue]) -> Result<Vec<Value>> {
    Ok(db.prepare(sql).bind(binds)?.all().await?.results()?)
}

const ACTOR_SQL: &str = "SELECT s.id AS session_id, s.identity_id AS identity_id, s.status AS status,
                s.created_at AS created_at, s.last_seen_at AS last_seen_at,
                s.absolute_expires_at AS absolute_expires_at, s.step_up_at AS step_up_at,
                i.email_normalized AS email, i.name AS name, i.kind AS kind, i.locale AS locale,
                c.company_id AS company_id, c.membership_id AS membership_id
         FROM sessions s
         JOIN identities i ON i.id = s.identity_id
         LEFT JOIN session_contexts c ON c.session_id = s.id AND c.active = 1 AND c.revoked_at IS NULL
         WHERE s.token_hash = ?1";

/// The statement that reads the session behind a token hash, for a batch. `settle_actor` finishes the read.
pub(crate) fn actor_stmt(hash: &str) -> Stmt {
    aequitas_store::batch::stmt(ACTOR_SQL, vec![hash.into()])
}

pub(crate) async fn load_actor(req: &Request, db: &D1Database) -> Result<Option<Value>> {
    let Some(hash) = token_hash(req).await? else {
        return Ok(None);
    };
    let row = first(db, ACTOR_SQL, &[JsValue::from_str(&hash)]).await?;
    settle_actor(db, row).await
}

/// What follows reading a session row: an expired one is marked so, a live one is touched now and then.
pub(crate) async fn settle_actor(db: &D1Database, row: Option<Value>) -> Result<Option<Value>> {
    let Some(row) = row else {
        return Ok(None);
    };
    if field(&row, "status").as_deref() != Some("active") {
        return Ok(Some(row));
    }
    if session_clock_expired(&row) {
        run(
            db,
            "UPDATE sessions SET status = 'expired' WHERE id = ?1 AND status = 'active'",
            &[JsValue::from_str(
                &field(&row, "session_id").unwrap_or_default(),
            )],
        )
        .await?;
        return Ok(None);
    }
    if older_than(
        &field(&row, "last_seen_at").unwrap_or_default(),
        routes::LAST_SEEN_WRITE_SECS as f64,
    ) {
        run(
            db,
            "UPDATE sessions SET last_seen_at = ?2 WHERE id = ?1",
            &[
                JsValue::from_str(&field(&row, "session_id").unwrap_or_default()),
                JsValue::from_str(&now_iso()),
            ],
        )
        .await?;
    }
    Ok(Some(row))
}

fn session_clock_expired(row: &Value) -> bool {
    let idle = older_than(
        &field(row, "last_seen_at").unwrap_or_default(),
        routes::SESSION_IDLE_SECS as f64,
    );
    let absolute = past(&field(row, "absolute_expires_at").unwrap_or_default());
    !routes::session_live(
        if idle {
            routes::SESSION_IDLE_SECS + 1
        } else {
            0
        },
        if absolute {
            routes::SESSION_ABSOLUTE_SECS + 1
        } else {
            0
        },
    )
}

fn older_than(iso: &str, secs: f64) -> bool {
    let parsed = Date::parse(iso);
    if parsed.is_nan() {
        return true;
    }
    Date::now() - parsed > secs * 1000.0
}

fn past(iso: &str) -> bool {
    older_than(iso, 0.0)
}

fn step_up_age_secs(iso: &str) -> Option<u64> {
    let parsed = Date::parse(iso);
    if parsed.is_nan() {
        return None;
    }
    let delta = (Date::now() - parsed) / 1000.0;
    if delta < 0.0 {
        Some(0)
    } else {
        Some(delta as u64)
    }
}

async fn sign_ins(req: &Request, env: &Env) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if field(&actor, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    let rows = all(
        &db,
        "SELECT id, at, user_agent, approximate_place FROM sign_in_events
         WHERE identity_id = ?1 ORDER BY at DESC LIMIT 20",
        &[JsValue::from_str(
            &field(&actor, "identity_id").unwrap_or_default(),
        )],
    )
    .await?;
    Response::from_json(&json!({"sign_ins": rows}))
}

async fn step_up(req: &mut Request, env: &Env) -> Result<Response> {
    let body: PasswordBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if field(&actor, "status").as_deref() != Some("active") {
        return error(401, "signed_out");
    }
    if let Some(refusal) = refuse_password(&db, env, &actor, &body.password).await? {
        return Ok(refusal);
    }
    let now = now_iso();
    run(
        &db,
        "UPDATE sessions SET step_up_at = ?2 WHERE id = ?1",
        &[
            JsValue::from_str(&field(&actor, "session_id").unwrap_or_default()),
            JsValue::from_str(&now),
        ],
    )
    .await?;
    if !step_up_is_fresh(Some(&now)) {
        return error(500, "unavailable");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn company_sessions(req: &Request, env: &Env, company_id: &str) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(actor) = owner_company(req, &db, company_id).await? else {
        return error(404, "not_found");
    };
    if !subscription_open(
        &db,
        company_id,
        aequitas_core::access::CompanyAction::SessionRevoke,
    )
    .await?
    {
        return error(404, "not_found");
    }
    let own = field(&actor, "session_id").unwrap_or_default();
    Response::from_json(&json!({"sessions": live_sessions(&db, company_id, &own).await?}))
}

/// The open sessions of a company: not revoked here, still active, and inside both session limits.
/// Each row names its person, and `current` marks the caller's `own_session`.
async fn live_sessions(db: &D1Database, company_id: &str, own_session: &str) -> Result<Vec<Value>> {
    all(
        db,
        "SELECT c.id AS id, s.created_at AS started_at, e.user_agent AS user_agent, e.approximate_place AS place,
                COALESCE(NULLIF(i.name, ''), i.email_normalized) AS member, s.id = ?4 AS current
         FROM session_contexts c
         JOIN sessions s ON s.id = c.session_id
         JOIN identities i ON i.id = s.identity_id
         LEFT JOIN sign_in_events e ON e.session_id = s.id
         WHERE c.company_id = ?1 AND c.revoked_at IS NULL
           AND s.status = 'active' AND s.absolute_expires_at > ?2 AND s.last_seen_at > ?3",
        &[
            JsValue::from_str(company_id),
            JsValue::from_str(&now_iso()),
            JsValue::from_str(&shift_ms(-(routes::SESSION_IDLE_SECS as f64) * 1000.0)),
            JsValue::from_str(own_session),
        ],
    )
    .await
}

async fn revoke_context(
    req: &Request,
    env: &Env,
    company_id: &str,
    context_id: &str,
) -> Result<Response> {
    let db = env.d1("DB")?;
    // The company owner and the platform owner share this route. The owner path
    // does not ask for step-up, and access.rs does not add a stricter operator rule.
    let owner = owner_company(req, &db, company_id).await?;
    let operator_id = if owner.is_none() {
        current_operator(req, env).await?
    } else {
        None
    };
    if owner.is_none() && operator_id.is_none() {
        return error(404, "not_found");
    }
    if !subscription_open(
        &db,
        company_id,
        aequitas_core::access::CompanyAction::SessionRevoke,
    )
    .await?
    {
        return error(404, "not_found");
    }
    let now = now_iso();
    let (kind, actor_id) = match &owner {
        Some(actor) => (
            identity_kind(actor),
            field(actor, "identity_id").unwrap_or_default(),
        ),
        None => ("operator".to_string(), operator_id.unwrap_or_default()),
    };
    let audit_id = new_id().await?;
    let event = Event {
        id: &audit_id,
        now: &now,
        actor_kind: &kind,
        actor_id: &actor_id,
        company_id: Some(company_id),
        action: "session_revoke",
        target: context_id,
        ..Default::default()
    };
    let mut statements = vec![
        db.prepare(
            "UPDATE session_contexts SET revoked_at = ?3, active = 0
             WHERE id = ?1 AND company_id = ?2 AND revoked_at IS NULL",
        )
        .bind(&[
            JsValue::from_str(context_id),
            JsValue::from_str(company_id),
            JsValue::from_str(&now),
        ])?,
    ];
    // An operator action is also kept in the platform audit (D-30).
    if owner.is_none() {
        statements.push(crate::books::prepare(
            &db,
            &audit_after("platform_audit", &event),
        )?);
    }
    statements.push(crate::books::prepare(
        &db,
        &audit_after("customer_audit", &event),
    )?);
    if !changed_one(&db.batch(statements).await?, 0)? {
        return error(404, "not_found");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn login_request(req: &mut Request, env: &Env, company_id: &str) -> Result<Response> {
    let body: LoginRequestBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let Some(actor) = permission_company(
        req,
        &db,
        company_id,
        aequitas_core::access::Permission::LoginRequest,
    )
    .await?
    else {
        return error(404, "not_found");
    };
    let Some(roles) = validated_invitation_roles(body.roles) else {
        return error(400, "invalid_request");
    };
    if body.purpose.trim().is_empty() || roles.iter().any(|role| role == "owner") {
        return error(400, "invalid_request");
    }
    let email = routes::normalize_email(&body.email);
    let pending = first(
        &db,
        "SELECT id FROM login_requests WHERE company_id = ?1 AND email_normalized = ?2 AND status = 'pending'",
        &[JsValue::from_str(company_id), JsValue::from_str(&email)],
    )
    .await?;
    if pending.is_some() {
        return error(409, "already_pending");
    }
    let id = new_id().await?;
    let roles_json = json!(roles).to_string();
    run(
        &db,
        "INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status)
         VALUES (?1, ?2, ?3, ?4, ?5, 'pending')",
        &[
            JsValue::from_str(&id),
            JsValue::from_str(company_id),
            JsValue::from_str(&email),
            JsValue::from_str(&roles_json),
            JsValue::from_str(body.purpose.trim()),
        ],
    )
    .await?;
    let actor_id = field(&actor, "identity_id").unwrap_or_default();
    let kind = identity_kind(&actor);
    audit(
        &db,
        &kind,
        &actor_id,
        Some(company_id),
        "login_request",
        &id,
        &now_iso(),
    )
    .await?;
    Response::from_json(&json!({"ok": true, "id": id}))
}

async fn list_companies(req: &Request, env: &Env) -> Result<Response> {
    if current_operator(req, env).await?.is_none() {
        return error(403, "forbidden");
    }
    let db = env.d1("DB")?;
    // One query for any number of companies: an invocation may make at most 50.
    let companies = all(
        &db,
        "SELECT c.id AS id, c.name AS name, c.status AS status, c.seat_limit AS seat_limit,
                (SELECT COUNT(*) FROM memberships s WHERE s.company_id = c.id AND s.status = 'active') AS seats_used,
                i.name AS owner_name, i.email_normalized AS owner_email
         FROM companies c
         LEFT JOIN membership_roles r ON r.company_id = c.id AND r.role = 'owner' AND r.status = 'active'
         LEFT JOIN memberships m ON m.company_id = r.company_id AND m.id = r.membership_id
         LEFT JOIN identities i ON i.id = m.identity_id
         ORDER BY c.name",
        &[],
    )
    .await?;
    Response::from_json(&json!({"companies": companies}))
}

async fn company_admin(req: &Request, env: &Env, company_id: &str) -> Result<Response> {
    if current_operator(req, env).await?.is_none() {
        return error(403, "forbidden");
    }
    let db = env.d1("DB")?;
    let company = first(
        &db,
        "SELECT id, name, status, seat_limit FROM companies WHERE id = ?1",
        &[JsValue::from_str(company_id)],
    )
    .await?;
    let Some(company) = company else {
        return error(404, "not_found");
    };
    let seats_used = scalar(
        &db,
        "SELECT COUNT(*) AS n FROM memberships WHERE company_id = ?1 AND status = 'active'",
        &[JsValue::from_str(company_id)],
    )
    .await?;
    let owner = company_owner(&db, company_id).await?;
    let sessions = live_sessions(&db, company_id, "").await?;
    let owner_id = owner.as_ref().and_then(|item| field(item, "identity_id"));
    // Only a link that works for the owner: their own setup link, or an owner invitation while there
    // is no owner.
    let setup = first(
        &db,
        "SELECT expires_at, kind FROM invitations
         WHERE status = 'pending' AND expires_at > ?3 AND (
           (kind = 'invitation' AND company_id = ?1 AND roles_json = '[\"owner\"]' AND ?2 IS NULL)
           OR (kind = 'setup' AND identity_id = ?2))
         ORDER BY expires_at DESC LIMIT 1",
        &[
            JsValue::from_str(company_id),
            owner_id
                .as_deref()
                .map(JsValue::from_str)
                .unwrap_or(JsValue::NULL),
            JsValue::from_str(&now_iso()),
        ],
    )
    .await?;
    let invitee_email = match owner {
        Some(_) => None,
        None => owner_invitee(&db, company_id)
            .await?
            .and_then(|row| field(&row, "email")),
    };
    Response::from_json(&json!({
        "id": field(&company, "id"),
        "name": field(&company, "name"),
        "status": field(&company, "status"),
        "seat_limit": number(&company, "seat_limit"),
        "seats_used": seats_used,
        "owner": owner,
        "invitee_email": invitee_email,
        "sessions": sessions,
        "setup": setup.as_ref().map(|row| json!({
            "pending": true,
            "kind": field(row, "kind"),
            "expires_at": field(row, "expires_at"),
        })),
    }))
}

/// The platform trail, newest first by (at, id). Failed sign-ins come only with `failed=1`, so a
/// flood of them cannot bury what was done.
async fn list_audit(req: &Request, env: &Env) -> Result<Response> {
    if current_operator(req, env).await?.is_none() {
        return error(403, "forbidden");
    }
    let db = env.d1("DB")?;
    let limit = crate::books::limit(req);
    let cursor = match crate::books::query(req, "before") {
        Some(raw) => match serde_json::from_str::<(String, String)>(&raw) {
            Ok((at, id)) if !at.is_empty() && !id.is_empty() => Some((at, id)),
            _ => return error(400, "invalid_cursor"),
        },
        None => None,
    };
    // Both conditions are written into the text only when they apply, so the indexes serve them.
    let mut conditions = Vec::new();
    if crate::books::query(req, "failed").as_deref() != Some("1") {
        conditions.push("a.action <> 'login_failed'");
    }
    let mut params = vec![JsValue::from_f64((limit + 1) as f64)];
    if let Some((at, id)) = &cursor {
        conditions.push("(a.at, a.id) < (?2, ?3)");
        params.extend([JsValue::from_str(at), JsValue::from_str(id)]);
    }
    let filter = if conditions.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conditions.join(" AND "))
    };
    let rows = all(
        &db,
        &format!(
            "SELECT a.id AS id, a.at AS at, a.actor_kind AS actor_kind,
                    COALESCE(NULLIF(i.name, ''), i.email_normalized) AS actor_name,
                    a.company_id AS company_id, c.name AS company_name,
                    a.action AS action, a.target AS target, a.reason AS reason,
                    COALESCE(CASE
                      WHEN a.action IN ('login', 'password_set', 'setup_link', 'owner_invitation') THEN (
                        SELECT COALESCE(NULLIF(t.name, ''), t.email_normalized) FROM identities t WHERE t.id = a.target)
                      WHEN a.action = 'session_revoke' THEN (
                        SELECT COALESCE(NULLIF(t.name, ''), t.email_normalized)
                        FROM session_contexts sc
                        JOIN sessions s ON s.id = sc.session_id
                        JOIN identities t ON t.id = s.identity_id
                        WHERE sc.id = a.target)
                      WHEN a.action IN ('login_request', 'login_request_fulfill', 'login_request_decline') THEN (
                        SELECT lr.email_normalized FROM login_requests lr WHERE lr.id = a.target)
                      WHEN a.action = 'company_create' THEN (SELECT t.name FROM companies t WHERE t.id = a.target)
                      WHEN a.action = 'login_failed' THEN a.target
                    END, substr(a.target, 1, 8)) AS target_label
             FROM platform_audit a
             LEFT JOIN identities i ON i.id = a.actor_id
             LEFT JOIN companies c ON c.id = a.company_id
             {filter}
             ORDER BY a.at DESC, a.id DESC
             LIMIT ?1"
        ),
        &params,
    )
    .await?;
    let (items, more) = crate::books::page(rows, limit);
    let next = if more {
        items
            .last()
            .map(|row| json!([row["at"], row["id"]]).to_string())
    } else {
        None
    };
    Response::from_json(&json!({"items": items, "next": next}))
}

async fn company_owner(db: &D1Database, company_id: &str) -> Result<Option<Value>> {
    first(
        db,
        "SELECT i.id AS identity_id, i.name AS name, i.email_normalized AS email
         FROM membership_roles r
         JOIN memberships m ON m.company_id = r.company_id AND m.id = r.membership_id
         JOIN identities i ON i.id = m.identity_id
         WHERE r.company_id = ?1 AND r.role = 'owner' AND r.status = 'active'
         LIMIT 1",
        &[JsValue::from_str(company_id)],
    )
    .await
}

async fn list_requests(req: &Request, env: &Env) -> Result<Response> {
    if current_operator(req, env).await?.is_none() {
        return error(403, "forbidden");
    }
    let db = env.d1("DB")?;
    let rows = all(
        &db,
        "SELECT r.id AS id, r.company_id AS company_id, c.name AS company_name,
                r.email_normalized AS email, r.roles_json AS roles_json, r.purpose AS purpose, r.status AS status
         FROM login_requests r
         JOIN companies c ON c.id = r.company_id
         WHERE r.status = 'pending'",
        &[],
    )
    .await?;
    Response::from_json(&json!({"requests": rows}))
}

async fn decide_request(req: &mut Request, env: &Env, request_id: &str) -> Result<Response> {
    let Some(operator_id) = current_operator(req, env).await? else {
        return error(403, "forbidden");
    };
    let body: DecideBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let row = first(
        &db,
        "SELECT id, company_id, email_normalized, roles_json, status FROM login_requests WHERE id = ?1",
        &[JsValue::from_str(request_id)],
    )
    .await?;
    let Some(row) = row else {
        return error(404, "not_found");
    };
    if field(&row, "status").as_deref() != Some("pending") {
        return error(409, "not_pending");
    }
    let company_id = field(&row, "company_id").unwrap_or_default();
    let email = field(&row, "email_normalized").unwrap_or_default();
    let claim_cutoff = shift_ms(-60_000.0);
    if body.decision == "decline" {
        let Some(reason) = body
            .reason
            .as_deref()
            .filter(|reason| !reason.trim().is_empty())
        else {
            return error(400, "reason_required");
        };
        let update = db.prepare(
            "UPDATE login_requests SET status = 'declined', reason = ?2, fulfillment_claim = NULL, fulfillment_claimed_at = NULL
             WHERE id = ?1 AND status = 'pending' AND (fulfillment_claim IS NULL OR fulfillment_claimed_at <= ?3)",
        ).bind(&[
            JsValue::from_str(request_id),
            JsValue::from_str(reason.trim()),
            JsValue::from_str(&claim_cutoff),
        ])?;
        let mut statements = vec![update];
        statements.extend(
            request_audit(
                &db,
                &operator_id,
                &company_id,
                request_id,
                "login_request_decline",
                Some(reason.trim()),
            )
            .await?,
        );
        if !changed_one(&db.batch(statements).await?, 0)? {
            return error(409, "not_pending");
        }
        return Response::from_json(&json!({"ok": true}));
    }
    if body.decision != "fulfill" {
        return error(400, "invalid_decision");
    }
    if !seat_available(&db, &company_id).await? {
        return error(409, "seats_full");
    }
    let existing = first(
        &db,
        "SELECT id, kind FROM identities WHERE email_normalized = ?1",
        &[JsValue::from_str(&email)],
    )
    .await?;
    if existing
        .as_ref()
        .and_then(|row| field(row, "kind"))
        .as_deref()
        == Some("operator")
    {
        return error(409, "email_in_use");
    }
    let stored_roles = field(&row, "roles_json").unwrap_or_else(|| "[]".to_string());
    let Some(invite_roles) = parsed_invitation_roles(&stored_roles) else {
        return error(400, "invalid_role");
    };
    if invite_roles.iter().any(|role| role == "owner") {
        return error(400, "invalid_role");
    }
    let link_id = new_id().await?;
    let raw = access::random_bytes(HASH_LEN).await?;
    let token_hash = sha256_hex(&raw).await?;
    let expires = shift_ms((routes::LINK_TTL_SECS as f64) * 1000.0);
    let request = JsValue::from_str(request_id);
    let claim = JsValue::from_str(&link_id);
    let company = JsValue::from_str(&company_id);
    let address = JsValue::from_str(&email);
    // The fresh link ID identifies this attempt throughout the transaction and through delivery.
    let claimed = "EXISTS (SELECT 1 FROM login_requests WHERE id = ?1 AND fulfillment_claim = ?2)";
    let statements = vec![
        db.prepare(
            "UPDATE login_requests SET fulfillment_claim = ?2, fulfillment_claimed_at = ?3
             WHERE id = ?1 AND status = 'pending' AND (fulfillment_claim IS NULL OR fulfillment_claimed_at <= ?4)
               AND (SELECT seat_limit FROM companies WHERE id = ?5) >
                   (SELECT COUNT(*) FROM memberships WHERE company_id = ?5 AND status = 'active')
               AND NOT EXISTS (SELECT 1 FROM identities WHERE email_normalized = ?6 AND kind = 'operator')",
        ).bind(&[
            request.clone(), claim.clone(), JsValue::from_str(&now_iso()), JsValue::from_str(&claim_cutoff),
            company.clone(), address.clone(),
        ])?,
        db.prepare(format!(
            "INSERT INTO identities (id, kind, email_normalized, name, status)
             SELECT ?3, 'customer', ?4, ?4, 'active' WHERE {claimed}
             ON CONFLICT(email_normalized) DO NOTHING",
        )).bind(&[request.clone(), claim.clone(), JsValue::from_str(&new_id().await?), address.clone()])?,
        db.prepare(format!(
            "INSERT INTO memberships (id, company_id, identity_id, status)
             SELECT ?3, ?4, id, 'pending' FROM identities WHERE email_normalized = ?5 AND {claimed}
             ON CONFLICT(company_id, identity_id) DO NOTHING",
        )).bind(&[request.clone(), claim.clone(), JsValue::from_str(&new_id().await?), company.clone(), address.clone()])?,
        db.prepare(format!(
            "UPDATE invitations SET status = 'superseded' WHERE company_id = ?3
             AND email_normalized = ?4 AND kind = 'invitation' AND status = 'pending' AND {claimed}",
        )).bind(&[request.clone(), claim.clone(), company.clone(), address.clone()])?,
        db.prepare(format!(
            "INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at, login_request_id)
             SELECT ?2, ?3, ?4, id, ?5, ?6, 'invitation', 'pending', ?7, ?1
             FROM identities WHERE email_normalized = ?4 AND {claimed}",
        )).bind(&[
            request.clone(), claim.clone(), company, address, JsValue::from_str(&token_hash),
            JsValue::from_str(&json!(invite_roles).to_string()), JsValue::from_str(&expires),
        ])?,
    ];
    if db.batch(statements).await?[0]
        .meta()?
        .and_then(|meta| meta.changes)
        != Some(1)
    {
        return if !seat_available(&db, &company_id).await? {
            error(409, "seats_full")
        } else {
            error(409, "not_pending")
        };
    }
    let sent = email_link(env, "invitation", &email, &password::encode_hex(&raw))
        .await
        .is_ok();
    let update = db.prepare(
        "UPDATE login_requests SET status = ?3, fulfillment_claim = NULL, fulfillment_claimed_at = NULL
         WHERE id = ?1 AND fulfillment_claim = ?2 AND status = 'pending'",
    ).bind(&[request, claim, JsValue::from_str(if sent { "fulfilled" } else { "pending" })])?;
    let mut statements = vec![update];
    if sent {
        statements.extend(
            request_audit(
                &db,
                &operator_id,
                &company_id,
                request_id,
                "login_request_fulfill",
                None,
            )
            .await?,
        );
    }
    let results = db.batch(statements).await?;
    if !sent {
        return error(502, "send_failed");
    }
    if !changed_one(&results, 0)? {
        return error(409, "not_pending");
    }
    Response::from_json(&json!({"ok": true}))
}

/// The platform row and the customer copy (D-30) of an operator's decision on an account request.
async fn request_audit(
    db: &D1Database,
    operator_id: &str,
    company_id: &str,
    request_id: &str,
    action: &str,
    reason: Option<&str>,
) -> Result<[D1PreparedStatement; 2]> {
    let now = now_iso();
    let audit_id = new_id().await?;
    let event = Event {
        id: &audit_id,
        now: &now,
        actor_kind: "operator",
        actor_id: operator_id,
        company_id: Some(company_id),
        action,
        target: request_id,
        reason,
        ..Default::default()
    };
    Ok([
        crate::books::prepare(db, &audit_after("platform_audit", &event))?,
        crate::books::prepare(db, &audit_after("customer_audit", &event))?,
    ])
}

async fn start_transfer(req: &mut Request, env: &Env, company_id: &str) -> Result<Response> {
    let body: TransferBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let Some(actor) = permission_company(
        req,
        &db,
        company_id,
        aequitas_core::access::Permission::OwnershipTransfer,
    )
    .await?
    else {
        return error(404, "not_found");
    };
    if !step_up_is_fresh(field(&actor, "step_up_at").as_deref()) {
        return error(401, "step_up_required");
    }
    if body.reason.trim().is_empty() {
        return error(400, "reason_required");
    }
    let from_membership = field(&actor, "membership_id").unwrap_or_default();
    if body.successor_membership_id == from_membership {
        return error(400, "invalid_successor");
    }
    let successor = first(
        &db,
        "SELECT id FROM memberships WHERE company_id = ?1 AND id = ?2 AND status = 'active'",
        &[
            JsValue::from_str(company_id),
            JsValue::from_str(&body.successor_membership_id),
        ],
    )
    .await?;
    if successor.is_none() {
        return error(404, "not_found");
    }
    let id = new_id().await?;
    let statements = start_transfer_writes(
        &id,
        &from_membership,
        body.keep_outgoing,
        &Event {
            id: &new_id().await?,
            now: &now_iso(),
            actor_kind: &identity_kind(&actor),
            actor_id: &field(&actor, "identity_id").unwrap_or_default(),
            company_id: Some(company_id),
            action: "ownership_transfer_start",
            target: &body.successor_membership_id,
            reason: Some(body.reason.trim()),
            after_json: Some(&json!({"keep_outgoing": body.keep_outgoing}).to_string()),
            ..Default::default()
        },
    );
    let statements = statements
        .iter()
        .map(|statement| crate::books::prepare(&db, statement))
        .collect::<Result<Vec<_>>>()?;
    if !changed_one(&db.batch(statements).await?, 0)? {
        // Lost the owner role, or the successor was deactivated, since the reads above.
        return match owner_company(req, &db, company_id).await? {
            Some(_) => error(404, "not_found"),
            None => error(409, "not_owner"),
        };
    }
    Response::from_json(&json!({"ok": true, "id": id}))
}

async fn accept_transfer(req: &mut Request, env: &Env, company_id: &str) -> Result<Response> {
    let body: PasswordBody = json_body(req).await?;
    let db = env.d1("DB")?;
    let Some(actor) = load_actor(req, &db).await? else {
        return error(401, "signed_out");
    };
    if let Some(code) = ended(&actor) {
        return error(401, code);
    }
    if field(&actor, "company_id").as_deref() != Some(company_id) {
        return error(404, "not_found");
    }
    let membership_id = field(&actor, "membership_id").unwrap_or_default();
    let transfer = first(
        &db,
        "SELECT id, from_membership_id, to_membership_id, keep_outgoing, reason FROM ownership_transfers
         WHERE company_id = ?1 AND to_membership_id = ?2 AND status = 'pending'",
        &[
            JsValue::from_str(company_id),
            JsValue::from_str(&membership_id),
        ],
    )
    .await?;
    let Some(transfer) = transfer else {
        return error(404, "not_found");
    };
    if let Some(refusal) = refuse_password(&db, env, &actor, &body.password).await? {
        return Ok(refusal);
    }
    let from_membership = field(&transfer, "from_membership_id").unwrap_or_default();
    let keep = transfer
        .get("keep_outgoing")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        == 1;
    let statements = accept_transfer_writes(
        &field(&transfer, "id").unwrap_or_default(),
        &from_membership,
        keep,
        &Event {
            id: &new_id().await?,
            now: &now_iso(),
            actor_kind: &identity_kind(&actor),
            actor_id: &field(&actor, "identity_id").unwrap_or_default(),
            company_id: Some(company_id),
            action: "ownership_transfer_accept",
            target: &membership_id,
            reason: field(&transfer, "reason").as_deref(),
            before_json: Some(&json!({"owner": from_membership}).to_string()),
            after_json: Some(&json!({"owner": membership_id, "keep_outgoing": keep}).to_string()),
        },
    );
    let statements = statements
        .iter()
        .map(|statement| crate::books::prepare(&db, statement))
        .collect::<Result<Vec<_>>>()?;
    // Statement 1 is the owner move.
    if !changed_one(&db.batch(statements).await?, 1)? {
        return error(409, "not_pending");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn cancel_transfer(req: &Request, env: &Env, company_id: &str) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(actor) = permission_company(
        req,
        &db,
        company_id,
        aequitas_core::access::Permission::OwnershipTransfer,
    )
    .await?
    else {
        return error(404, "not_found");
    };
    let transfer = first(
        &db,
        "SELECT id, to_membership_id FROM ownership_transfers WHERE company_id = ?1 AND status = 'pending'",
        &[JsValue::from_str(company_id)],
    )
    .await?;
    let Some(transfer) = transfer else {
        return error(409, "not_pending");
    };
    let statements = cancel_transfer_writes(
        &field(&transfer, "id").unwrap_or_default(),
        &field(&actor, "membership_id").unwrap_or_default(),
        &Event {
            id: &new_id().await?,
            now: &now_iso(),
            actor_kind: &identity_kind(&actor),
            actor_id: &field(&actor, "identity_id").unwrap_or_default(),
            company_id: Some(company_id),
            action: "ownership_transfer_cancel",
            target: &field(&transfer, "to_membership_id").unwrap_or_default(),
            ..Default::default()
        },
    );
    let statements = statements
        .iter()
        .map(|statement| crate::books::prepare(&db, statement))
        .collect::<Result<Vec<_>>>()?;
    // An accept that landed after the read wins: nothing is cancelled or recorded.
    if !changed_one(&db.batch(statements).await?, 0)? {
        return error(409, "not_pending");
    }
    Response::from_json(&json!({"ok": true}))
}

async fn permission_company(
    req: &Request,
    db: &D1Database,
    company_id: &str,
    permission: aequitas_core::access::Permission,
) -> Result<Option<Value>> {
    let Some(actor) = load_actor(req, db).await? else {
        return Ok(None);
    };
    if field(&actor, "status").as_deref() != Some("active")
        || field(&actor, "company_id").as_deref() != Some(company_id)
    {
        return Ok(None);
    }
    let roles = actor_roles(
        db,
        company_id,
        &field(&actor, "membership_id").unwrap_or_default(),
    )
    .await?;
    if !aequitas_core::access::has_permission(&roles, permission) {
        return Ok(None);
    }
    Ok(Some(actor))
}

async fn owner_company(req: &Request, db: &D1Database, company_id: &str) -> Result<Option<Value>> {
    let Some(actor) = load_actor(req, db).await? else {
        return Ok(None);
    };
    if field(&actor, "status").as_deref() != Some("active")
        || field(&actor, "company_id").as_deref() != Some(company_id)
    {
        return Ok(None);
    }
    let roles = actor_roles(
        db,
        company_id,
        &field(&actor, "membership_id").unwrap_or_default(),
    )
    .await?;
    if !aequitas_core::access::has_permission(
        &roles,
        aequitas_core::access::Permission::SessionRevokeCompany,
    ) {
        return Ok(None);
    }
    Ok(Some(actor))
}

pub(crate) fn step_up_is_fresh(step_up_at: Option<&str>) -> bool {
    let Some(stamp) = step_up_at else {
        return false;
    };
    step_up_age_secs(stamp).is_some_and(routes::step_up_fresh)
}

const PAST_DUE_SQL: &str = "SELECT effective_at FROM subscription_events
         WHERE company_id = ?1 AND to_status = 'past_due'
         ORDER BY effective_at DESC
         LIMIT 1";
const COMPANY_STATUS_SQL: &str = "SELECT status FROM companies WHERE id = ?1";

pub(crate) fn past_due_stmt(company_id: &str) -> Stmt {
    aequitas_store::batch::stmt(PAST_DUE_SQL, vec![company_id.into()])
}

pub(crate) fn company_status_stmt(company_id: &str) -> Stmt {
    aequitas_store::batch::stmt(COMPANY_STATUS_SQL, vec![company_id.into()])
}

/// The day of the past-due grace from the newest past-due event, or day 1 when there is none.
fn past_due_day_of(row: Option<&Value>) -> u32 {
    let Some(stamp) = row.and_then(|row| field(row, "effective_at")) else {
        return 1;
    };
    let effective = js_sys::Date::parse(&stamp);
    if !effective.is_finite() {
        return 1;
    }
    aequitas_core::access::past_due_day(js_sys::Date::now() as i64, effective as i64)
}

async fn past_due_day(db: &D1Database, company_id: &str) -> Result<u32> {
    let row = first(db, PAST_DUE_SQL, &[JsValue::from_str(company_id)]).await?;
    Ok(past_due_day_of(row.as_ref()))
}

/// Whether the company's subscription allows `action`, from the rows of `company_status_stmt` and `past_due_stmt`.
pub(crate) fn subscription_allows(
    company: Option<&Value>,
    past_due: Option<&Value>,
    action: aequitas_core::access::CompanyAction,
) -> bool {
    let state = company
        .and_then(|row| field(row, "status"))
        .as_deref()
        .and_then(aequitas_core::access::parse_subscription_state)
        .unwrap_or(aequitas_core::access::SubscriptionState::Ended);
    aequitas_core::access::subscription_allows(state, past_due_day_of(past_due), action)
}

pub(crate) async fn subscription_open(
    db: &D1Database,
    company_id: &str,
    action: aequitas_core::access::CompanyAction,
) -> Result<bool> {
    let company = first(db, COMPANY_STATUS_SQL, &[JsValue::from_str(company_id)]).await?;
    let past_due = first(db, PAST_DUE_SQL, &[JsValue::from_str(company_id)]).await?;
    Ok(subscription_allows(
        company.as_ref(),
        past_due.as_ref(),
        action,
    ))
}

/// Whether the statement at `index` of a batch changed exactly one row.
fn changed_one(results: &[D1Result], index: usize) -> Result<bool> {
    let Some(result) = results.get(index) else {
        return Ok(false);
    };
    Ok(result.meta()?.and_then(|meta| meta.changes) == Some(1))
}

fn number(row: &Value, name: &str) -> i64 {
    row.get(name).and_then(Value::as_i64).unwrap_or(0)
}

pub(crate) async fn actor_roles(
    db: &D1Database,
    company_id: &str,
    membership_id: &str,
) -> Result<Vec<aequitas_core::access::CustomerRole>> {
    let rows = all(
        db,
        "SELECT role FROM membership_roles WHERE company_id = ?1 AND membership_id = ?2 AND status = 'active'",
        &[JsValue::from_str(company_id), JsValue::from_str(membership_id)],
    )
    .await?;
    Ok(rows
        .iter()
        .filter_map(|row| field(row, "role"))
        .filter_map(|name| aequitas_core::access::parse_customer_role(&name))
        .collect())
}

pub(crate) async fn first(db: &D1Database, sql: &str, binds: &[JsValue]) -> Result<Option<Value>> {
    db.prepare(sql).bind(binds)?.first(None).await
}

async fn run(db: &D1Database, sql: &str, binds: &[JsValue]) -> Result<()> {
    db.prepare(sql).bind(binds)?.run().await?;
    Ok(())
}

async fn scalar(db: &D1Database, sql: &str, binds: &[JsValue]) -> Result<i64> {
    let row = first(db, sql, binds).await?;
    Ok(row
        .as_ref()
        .and_then(|row| row.as_object())
        .and_then(|object| object.values().next())
        .and_then(Value::as_i64)
        .unwrap_or(0))
}

pub(crate) async fn json_body<T: for<'de> Deserialize<'de>>(req: &mut Request) -> Result<T> {
    req.json().await
}

pub(crate) fn field(row: &Value, name: &str) -> Option<String> {
    row.get(name)?.as_str().map(str::to_string)
}

fn identity_kind(row: &Value) -> String {
    field(row, "kind").unwrap_or_else(|| "customer".to_string())
}

/// City and country from Cloudflare. Local requests have no `cf` object.
fn approximate_place(req: &Request) -> String {
    let Some(cf) = req.cf() else {
        return "unknown".to_string();
    };
    let city = cf.city().filter(|value| !value.is_empty());
    let country = cf.country().filter(|value| !value.is_empty());
    match (city, country) {
        (Some(city), Some(country)) => format!("{city}, {country}"),
        (Some(city), None) => city,
        (None, Some(country)) => country,
        (None, None) => "unknown".to_string(),
    }
}

pub(crate) fn error(status: u16, code: &str) -> Result<Response> {
    Ok(Response::from_json(&json!({"error": code}))?.with_status(status))
}

/// Like `error`, naming the line (from 1) of the request that has the problem.
pub(crate) fn error_at(status: u16, code: &str, line: usize) -> Result<Response> {
    Ok(Response::from_json(&json!({"error": code, "line": line}))?.with_status(status))
}

/// A missing or malformed pepper is a configuration failure, not a bad password.
async fn load_pepper(env: &Env) -> Result<std::result::Result<[u8; HASH_LEN], Response>> {
    match access::pepper_from_env(env).await {
        Ok(value) => Ok(Ok(value)),
        Err(_) => {
            let (status, code) = aequitas_core::password::pepper_misconfigured(None)
                .expect("a missing pepper is unavailable");
            worker::console_log!("{}", aequitas_core::password::PEPPER_MISCONFIGURED);
            Ok(Err(error(status, code)?))
        }
    }
}

pub(crate) fn now_iso() -> String {
    Date::new_0()
        .to_iso_string()
        .as_string()
        .unwrap_or_default()
}

fn shift_ms(delta: f64) -> String {
    Date::new(&JsValue::from_f64(Date::now() + delta))
        .to_iso_string()
        .as_string()
        .unwrap_or_default()
}

pub(crate) async fn new_id() -> Result<String> {
    let mut bytes = access::random_bytes(16).await?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    Ok(format!(
        "{}-{}-{}-{}-{}",
        password::encode_hex(&bytes[0..4]),
        password::encode_hex(&bytes[4..6]),
        password::encode_hex(&bytes[6..8]),
        password::encode_hex(&bytes[8..10]),
        password::encode_hex(&bytes[10..16]),
    ))
}

#[derive(Deserialize)]
struct LoginBody {
    email: String,
    password: String,
}

#[derive(Deserialize)]
struct EmailBody {
    email: String,
}

#[derive(Deserialize)]
struct TokenBody {
    token: String,
}

#[derive(Deserialize)]
struct AcceptBody {
    token: String,
    password: Option<String>,
}

#[derive(Deserialize)]
struct TransferBody {
    successor_membership_id: String,
    reason: String,
    #[serde(default)]
    keep_outgoing: bool,
}

#[derive(Deserialize)]
struct LoginRequestBody {
    email: String,
    roles: Vec<String>,
    purpose: String,
}

#[derive(Deserialize)]
struct DecideBody {
    decision: String,
    reason: Option<String>,
}

#[derive(Deserialize)]
struct PasswordBody {
    password: String,
}

#[derive(Deserialize)]
struct SwitchBody {
    company_id: String,
}

#[derive(Deserialize)]
struct NameBody {
    name: String,
}

#[derive(Deserialize)]
struct LocaleBody {
    locale: String,
}

#[derive(Deserialize)]
struct MemberChange {
    status: Option<String>,
    assign: Option<String>,
    remove: Option<String>,
    roles: Option<Vec<String>>,
    reason: Option<String>,
    expected_version: Option<String>,
}

#[derive(Deserialize)]
struct CompanyBody {
    name: String,
    owner_email: String,
    owner_name: String,
    seat_limit: u32,
}
