//! API route names. The Worker is the only caller that performs I/O.

pub const LINK_TTL_SECS: u64 = 4 * 60 * 60;
pub const SESSION_ABSOLUTE_SECS: u64 = 12 * 60 * 60;
pub const SESSION_IDLE_SECS: u64 = 2 * 60 * 60;
pub const STEP_UP_SECS: u64 = 10 * 60;
pub const LAST_SEEN_WRITE_SECS: u64 = 60;
pub const FAILURE_LIMIT: i64 = 10;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ApiRoute {
    Health,
    Login,
    Logout,
    Session,
    InvitationPreview,
    InvitationAccept,
    RecoveryStart,
    RecoveryConfirm,
    CreateCompany,
    SetupLink {
        identity_id: String,
    },
    SwitchCompany,
    SignIns,
    SetLocale,
    StepUp,
    CompanySessions {
        company_id: String,
    },
    LoginRequest {
        company_id: String,
    },
    StartTransfer {
        company_id: String,
    },
    AcceptTransfer {
        company_id: String,
    },
    DecideRequest {
        request_id: String,
    },
    ListRequests,
    ListCompanies,
    CompanyAdmin {
        company_id: String,
    },
    ListAudit,
    RevokeContext {
        company_id: String,
        context_id: String,
    },
    CompanyMember {
        company_id: String,
        membership_id: String,
    },
    NotFound,
}

pub fn match_route(method: &str, path: &str) -> ApiRoute {
    let path = path.split('?').next().unwrap_or(path);
    match (method, path) {
        ("GET", "/health" | "/api/health") => ApiRoute::Health,
        ("POST", "/api/login") => ApiRoute::Login,
        ("POST", "/api/logout") => ApiRoute::Logout,
        ("GET", "/api/session") => ApiRoute::Session,
        ("POST", "/api/invitations/preview") => ApiRoute::InvitationPreview,
        ("POST", "/api/invitations/accept") => ApiRoute::InvitationAccept,
        ("POST", "/api/recovery/password") => ApiRoute::RecoveryStart,
        ("POST", "/api/recovery/password/confirm") => ApiRoute::RecoveryConfirm,
        ("POST", "/api/admin/companies") => ApiRoute::CreateCompany,
        ("POST", "/api/session/company") => ApiRoute::SwitchCompany,
        ("GET", "/api/profile/sign-ins") => ApiRoute::SignIns,
        ("POST", "/api/profile/locale") => ApiRoute::SetLocale,
        ("POST", "/api/step-up") => ApiRoute::StepUp,
        ("GET", "/api/admin/requests") => ApiRoute::ListRequests,
        ("GET", "/api/admin/companies") => ApiRoute::ListCompanies,
        ("GET", "/api/admin/audit") => ApiRoute::ListAudit,
        ("GET", path) if path.starts_with("/api/admin/companies/") => admin_company(path),
        ("POST", path) if path.starts_with("/api/admin/requests/") => decide_request(path),
        ("GET" | "POST", path) => company_member(path)
            .or_else(|| company_session(method, path))
            .or_else(|| {
                if method == "POST" {
                    setup_link(path)
                } else {
                    None
                }
            })
            .unwrap_or(ApiRoute::NotFound),
        _ => ApiRoute::NotFound,
    }
}

fn admin_company(path: &str) -> ApiRoute {
    let Some(company_id) = path.strip_prefix("/api/admin/companies/") else {
        return ApiRoute::NotFound;
    };
    if company_id.is_empty() || company_id.contains('/') {
        ApiRoute::NotFound
    } else {
        ApiRoute::CompanyAdmin {
            company_id: company_id.to_string(),
        }
    }
}

fn decide_request(path: &str) -> ApiRoute {
    let Some(request_id) = path.strip_prefix("/api/admin/requests/") else {
        return ApiRoute::NotFound;
    };
    if request_id.is_empty() || request_id.contains('/') {
        ApiRoute::NotFound
    } else {
        ApiRoute::DecideRequest {
            request_id: request_id.to_string(),
        }
    }
}

fn company_session(method: &str, path: &str) -> Option<ApiRoute> {
    let mut parts = path.split('/');
    if parts.next() != Some("") || parts.next() != Some("api") || parts.next() != Some("companies")
    {
        return None;
    }
    let company_id = parts.next()?;
    if company_id.is_empty() {
        return None;
    }
    let kind = parts.next()?;
    if kind == "login-requests" && method == "POST" && parts.next().is_none() {
        return Some(ApiRoute::LoginRequest {
            company_id: company_id.to_string(),
        });
    }
    if kind == "transfer" && method == "POST" {
        return match parts.next() {
            None => Some(ApiRoute::StartTransfer {
                company_id: company_id.to_string(),
            }),
            Some("accept") if parts.next().is_none() => Some(ApiRoute::AcceptTransfer {
                company_id: company_id.to_string(),
            }),
            _ => None,
        };
    }
    if kind != "sessions" {
        return None;
    }
    match (method, parts.next(), parts.next(), parts.next()) {
        ("GET", None, _, _) => Some(ApiRoute::CompanySessions {
            company_id: company_id.to_string(),
        }),
        ("POST", Some(context_id), Some("revoke"), None) if !context_id.is_empty() => {
            Some(ApiRoute::RevokeContext {
                company_id: company_id.to_string(),
                context_id: context_id.to_string(),
            })
        }
        _ => None,
    }
}

fn company_member(path: &str) -> Option<ApiRoute> {
    let mut parts = path.split('/');
    if parts.next() != Some("") || parts.next() != Some("api") || parts.next() != Some("companies")
    {
        return None;
    }
    let company_id = parts.next()?;
    if parts.next() != Some("members") {
        return None;
    }
    let membership_id = parts.next()?;
    if parts.next().is_some() || company_id.is_empty() || membership_id.is_empty() {
        return None;
    }
    Some(ApiRoute::CompanyMember {
        company_id: company_id.to_string(),
        membership_id: membership_id.to_string(),
    })
}

fn setup_link(path: &str) -> Option<ApiRoute> {
    let rest = path.strip_prefix("/api/admin/identities/")?;
    let identity_id = rest.strip_suffix("/setup-link")?;
    if identity_id.is_empty() || identity_id.contains('/') {
        return None;
    }
    Some(ApiRoute::SetupLink {
        identity_id: identity_id.to_string(),
    })
}

pub fn origin_allowed(origin: &str) -> bool {
    matches!(
        origin,
        "https://aequitas.andresholivin.tech"
            | "https://aequitas.staging.andresholivin.tech"
            | "http://127.0.0.1:8787"
            | "http://localhost:8787"
            | "http://127.0.0.1:3000"
            | "http://localhost:3000"
    )
}

pub fn normalize_email(email: &str) -> String {
    email.trim().to_lowercase()
}

pub fn session_live(idle_age_secs: u64, absolute_age_secs: u64) -> bool {
    idle_age_secs <= SESSION_IDLE_SECS && absolute_age_secs <= SESSION_ABSOLUTE_SECS
}

pub fn step_up_fresh(age_secs: u64) -> bool {
    age_secs <= STEP_UP_SECS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_auth_routes_are_absent() {
        assert_eq!(match_route("POST", "/api/register"), ApiRoute::NotFound);
        assert_eq!(match_route("POST", "/api/login/totp"), ApiRoute::NotFound);
        assert_eq!(match_route("GET", "/api/profile/mfa"), ApiRoute::NotFound);
        assert_eq!(
            match_route("POST", "/api/profile/locale"),
            ApiRoute::SetLocale
        );
        assert_eq!(
            match_route("GET", "/api/profile/locale"),
            ApiRoute::NotFound
        );
        assert_eq!(
            match_route("POST", "/api/profile/locale/en"),
            ApiRoute::NotFound
        );
        assert_eq!(match_route("POST", "/api/login"), ApiRoute::Login);
        assert_eq!(
            match_route("GET", "/api/admin/requests"),
            ApiRoute::ListRequests
        );
        assert_eq!(
            match_route("GET", "/api/admin/companies"),
            ApiRoute::ListCompanies
        );
        assert_eq!(match_route("GET", "/api/admin/audit"), ApiRoute::ListAudit);
        assert_eq!(
            match_route("GET", "/api/admin/companies/co-1"),
            ApiRoute::CompanyAdmin {
                company_id: "co-1".to_string(),
            }
        );
        assert_eq!(
            match_route("GET", "/api/admin/companies/co-1/extra"),
            ApiRoute::NotFound
        );
        assert_eq!(
            match_route("GET", "/api/companies/co-b/members/mem-b"),
            ApiRoute::CompanyMember {
                company_id: "co-b".to_string(),
                membership_id: "mem-b".to_string(),
            }
        );
    }

    #[test]
    fn company_session_revoke_reuses_one_route() {
        assert_eq!(
            match_route("POST", "/api/companies/co-1/sessions/ctx-1/revoke"),
            ApiRoute::RevokeContext {
                company_id: "co-1".to_string(),
                context_id: "ctx-1".to_string(),
            }
        );
        assert_eq!(
            match_route("POST", "/api/companies/co-1/sessions/ctx-1"),
            ApiRoute::NotFound
        );
    }

    #[test]
    fn setup_link_keeps_the_identity_id() {
        assert_eq!(
            match_route("POST", "/api/admin/identities/person-1/setup-link"),
            ApiRoute::SetupLink {
                identity_id: "person-1".to_string(),
            }
        );
    }

    #[test]
    fn clocks() {
        assert!(session_live(SESSION_IDLE_SECS, 0));
        assert!(!session_live(SESSION_IDLE_SECS + 60, 0));
        assert!(!session_live(0, SESSION_ABSOLUTE_SECS + 1));
        assert!(step_up_fresh(STEP_UP_SECS));
        assert!(!step_up_fresh(11 * 60));
    }

    #[test]
    fn origin_list() {
        assert!(origin_allowed("https://aequitas.andresholivin.tech"));
        assert!(origin_allowed(
            "https://aequitas.staging.andresholivin.tech"
        ));
        assert!(origin_allowed("http://127.0.0.1:8787"));
        assert!(!origin_allowed("https://evil.example"));
        assert!(!origin_allowed(""));
    }
}
