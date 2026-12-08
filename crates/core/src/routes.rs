//! API route names. The Worker is the only caller that performs I/O.

pub const LINK_TTL_SECS: u64 = 4 * 60 * 60;
pub const SESSION_ABSOLUTE_SECS: u64 = 12 * 60 * 60;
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
        ("GET" | "POST", path) => company_member(path)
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
            | "http://127.0.0.1:8787"
            | "http://localhost:8787"
            | "http://127.0.0.1:3000"
            | "http://localhost:3000"
    )
}

pub fn normalize_email(email: &str) -> String {
    email.trim().to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_auth_routes_are_absent() {
        assert_eq!(match_route("POST", "/api/register"), ApiRoute::NotFound);
        assert_eq!(match_route("POST", "/api/login/totp"), ApiRoute::NotFound);
        assert_eq!(match_route("GET", "/api/profile/mfa"), ApiRoute::NotFound);
        assert_eq!(match_route("POST", "/api/login"), ApiRoute::Login);
        assert_eq!(
            match_route("GET", "/api/companies/co-b/members/mem-b"),
            ApiRoute::CompanyMember {
                company_id: "co-b".to_string(),
                membership_id: "mem-b".to_string(),
            }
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
    fn origin_list() {
        assert!(origin_allowed("https://aequitas.andresholivin.tech"));
        assert!(origin_allowed("http://127.0.0.1:8787"));
        assert!(!origin_allowed("https://evil.example"));
        assert!(!origin_allowed(""));
    }
}
