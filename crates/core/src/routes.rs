//! API route names. The Worker is the only caller that performs I/O.

pub const LINK_TTL_SECS: u64 = 4 * 60 * 60;
pub const SESSION_ABSOLUTE_SECS: u64 = 12 * 60 * 60;
pub const SESSION_IDLE_SECS: u64 = 2 * 60 * 60;
pub const STEP_UP_SECS: u64 = 10 * 60;
pub const LAST_SEEN_WRITE_SECS: u64 = 60;
pub const FAILURE_LIMIT: i64 = 10;
/// Password-recovery requests taken per email address per hour.
pub const RECOVERY_LIMIT: i64 = 3;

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
    RecoveryPreview,
    CreateCompany,
    SetupLink {
        identity_id: String,
    },
    SwitchCompany,
    SignIns,
    SetLocale,
    SetName,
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
    CancelTransfer {
        company_id: String,
    },
    OwnerInvitation {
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
    CompanyAudit {
        company_id: String,
    },
    RevokeContext {
        company_id: String,
        context_id: String,
    },
    CompanyMember {
        company_id: String,
        membership_id: String,
    },
    Books {
        company_id: String,
        route: BooksRoute,
    },
    NotFound,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Resource {
    Account,
    Contact,
    Period,
    Settings,
    Journal,
    TrialBalance,
    Ledger,
    Opening,
    Statements,
    StatementNotes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verb {
    List,
    Create,
    Get,
    Update,
    Archive,
    Reactivate,
    Lock,
    Reopen,
    History,
    Save,
    Discard,
    Post,
    Reverse,
    Emkm,
}

/// A chart, contact, period, ledger-settings, journal or report route under `/api/companies/:company`.
/// `id` is the record id, `YYYY-MM` for a period, or `YYYY-MM_YYYY-MM` for the notes of a range.
/// Settings and the reports have no id.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BooksRoute {
    pub resource: Resource,
    pub id: Option<String>,
    pub verb: Verb,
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
        ("POST", "/api/recovery/password/preview") => ApiRoute::RecoveryPreview,
        ("POST", "/api/admin/companies") => ApiRoute::CreateCompany,
        ("POST", "/api/session/company") => ApiRoute::SwitchCompany,
        ("GET", "/api/profile/sign-ins") => ApiRoute::SignIns,
        ("POST", "/api/profile/locale") => ApiRoute::SetLocale,
        ("POST", "/api/profile/name") => ApiRoute::SetName,
        ("POST", "/api/step-up") => ApiRoute::StepUp,
        ("GET", "/api/admin/requests") => ApiRoute::ListRequests,
        ("GET", "/api/admin/companies") => ApiRoute::ListCompanies,
        ("GET", "/api/admin/audit") => ApiRoute::ListAudit,
        ("GET", path) if path.starts_with("/api/admin/companies/") => admin_company(path),
        ("POST", path) if path.starts_with("/api/admin/requests/") => decide_request(path),
        ("GET" | "POST", path) => company_member(path)
            .or_else(|| company_audit(method, path))
            .or_else(|| books(method, path))
            .or_else(|| company_session(method, path))
            .or_else(|| {
                if method == "POST" {
                    setup_link(path).or_else(|| owner_invitation(path))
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
            Some("cancel") if parts.next().is_none() => Some(ApiRoute::CancelTransfer {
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

fn books(method: &str, path: &str) -> Option<ApiRoute> {
    let rest = path.strip_prefix("/api/companies/")?;
    let mut parts = rest.split('/');
    let company_id = parts.next().filter(|part| !part.is_empty())?;
    let resource = match parts.next()? {
        "accounts" => Resource::Account,
        "contacts" => Resource::Contact,
        "periods" => Resource::Period,
        "ledger-settings" => Resource::Settings,
        "journals" => Resource::Journal,
        "trial-balance" => Resource::TrialBalance,
        "ledger" => Resource::Ledger,
        "opening-balances" => Resource::Opening,
        "statements" => Resource::Statements,
        "statement-notes" => Resource::StatementNotes,
        _ => return None,
    };
    let rest: Vec<&str> = parts.collect();
    let get = method == "GET";
    let (id, verb) = match (resource, rest.as_slice()) {
        (Resource::Settings, []) => (None, if get { Verb::Get } else { Verb::Update }),
        (Resource::Settings, ["history"]) if get => (None, Verb::History),
        (Resource::Settings, ["emkm"]) if !get => (None, Verb::Emkm),
        (
            Resource::TrialBalance | Resource::Ledger | Resource::Opening | Resource::Statements,
            [],
        ) if get => (None, Verb::List),
        (Resource::Account | Resource::Contact | Resource::Period | Resource::Journal, []) => {
            (None, if get { Verb::List } else { Verb::Create })
        }
        (Resource::Journal, [id]) if get && !id.is_empty() => (Some(*id), Verb::Get),
        (Resource::StatementNotes, [id]) if !id.is_empty() => {
            (Some(*id), if get { Verb::Get } else { Verb::Update })
        }
        (Resource::StatementNotes, [id, "history"]) if get && !id.is_empty() => {
            (Some(*id), Verb::History)
        }
        (Resource::Journal, [id, action]) if !get && !id.is_empty() => {
            let verb = match *action {
                "save" => Verb::Save,
                "discard" => Verb::Discard,
                "post" => Verb::Post,
                "reverse" => Verb::Reverse,
                _ => return None,
            };
            (Some(*id), verb)
        }
        (Resource::Account | Resource::Contact, [id]) if !id.is_empty() => {
            (Some(*id), if get { Verb::Get } else { Verb::Update })
        }
        (
            Resource::Account | Resource::Contact | Resource::Period | Resource::Journal,
            [id, "history"],
        ) if get && !id.is_empty() => (Some(*id), Verb::History),
        (Resource::Account | Resource::Contact, [id, "archive"]) if !get && !id.is_empty() => {
            (Some(*id), Verb::Archive)
        }
        (Resource::Account | Resource::Contact, [id, "reactivate"]) if !get && !id.is_empty() => {
            (Some(*id), Verb::Reactivate)
        }
        (Resource::Period, [id, "lock"]) if !get && !id.is_empty() => (Some(*id), Verb::Lock),
        (Resource::Period, [id, "reopen"]) if !get && !id.is_empty() => (Some(*id), Verb::Reopen),
        _ => return None,
    };
    Some(ApiRoute::Books {
        company_id: company_id.to_string(),
        route: BooksRoute {
            resource,
            id: id.map(str::to_string),
            verb,
        },
    })
}

fn company_audit(method: &str, path: &str) -> Option<ApiRoute> {
    if method != "GET" {
        return None;
    }
    let company_id = path
        .strip_prefix("/api/companies/")?
        .strip_suffix("/audit")?;
    if company_id.is_empty() || company_id.contains('/') {
        return None;
    }
    Some(ApiRoute::CompanyAudit {
        company_id: company_id.to_string(),
    })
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

fn owner_invitation(path: &str) -> Option<ApiRoute> {
    let rest = path.strip_prefix("/api/admin/companies/")?;
    let company_id = rest.strip_suffix("/owner-invitation")?;
    if company_id.is_empty() || company_id.contains('/') {
        return None;
    }
    Some(ApiRoute::OwnerInvitation {
        company_id: company_id.to_string(),
    })
}

const LOCAL_ORIGINS: [&str; 4] = [
    "http://127.0.0.1:8787",
    "http://localhost:8787",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
];

/// Writes are taken from the environment's own origin, `PUBLIC_ORIGIN`. Only a local run, whose own
/// origin is a local one, also takes the other local origins. An empty `public_origin` refuses all.
pub fn origin_allowed(origin: &str, public_origin: &str) -> bool {
    if LOCAL_ORIGINS.contains(&public_origin) {
        LOCAL_ORIGINS.contains(&origin)
    } else {
        !public_origin.is_empty() && origin == public_origin
    }
}

/// The longest full name a person can give themselves.
pub const NAME_MAX: usize = 100;

/// A person's full name: trimmed, 1 to `NAME_MAX` characters, no control characters.
pub fn person_name(raw: &str) -> Result<String, crate::ledger::Invalid> {
    crate::ledger::text(raw, 1, NAME_MAX, "invalid_name")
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
    fn a_full_name_is_one_trimmed_line_of_at_most_100_characters() {
        assert_eq!(person_name("  Siti Rahayu "), Ok("Siti Rahayu".to_string()));
        assert_eq!(
            person_name(&"é".repeat(NAME_MAX)).map(|name| name.chars().count()),
            Ok(NAME_MAX)
        );
        for bad in ["", "   ", "a\nb", "a\tb", "a\u{7}b"] {
            assert_eq!(
                person_name(bad),
                Err(crate::ledger::Invalid("invalid_name")),
                "{bad:?}"
            );
        }
        assert!(person_name(&"a".repeat(NAME_MAX + 1)).is_err());
    }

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
        assert_eq!(match_route("POST", "/api/profile/name"), ApiRoute::SetName);
        assert_eq!(match_route("GET", "/api/profile/name"), ApiRoute::NotFound);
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

    fn books_route(method: &str, path: &str) -> Option<(Resource, Option<String>, Verb)> {
        match match_route(method, path) {
            ApiRoute::Books { route, .. } => Some((route.resource, route.id, route.verb)),
            _ => None,
        }
    }

    #[test]
    fn books_routes_carry_resource_id_and_verb() {
        let id = |value: &str| Some(value.to_string());
        let base = "/api/companies/co-1";
        let cases = [
            ("GET", "accounts", Resource::Account, None, Verb::List),
            ("POST", "accounts", Resource::Account, None, Verb::Create),
            ("GET", "accounts/a1", Resource::Account, id("a1"), Verb::Get),
            (
                "POST",
                "accounts/a1",
                Resource::Account,
                id("a1"),
                Verb::Update,
            ),
            (
                "POST",
                "accounts/a1/archive",
                Resource::Account,
                id("a1"),
                Verb::Archive,
            ),
            (
                "POST",
                "accounts/a1/reactivate",
                Resource::Account,
                id("a1"),
                Verb::Reactivate,
            ),
            (
                "GET",
                "accounts/a1/history",
                Resource::Account,
                id("a1"),
                Verb::History,
            ),
            ("GET", "contacts", Resource::Contact, None, Verb::List),
            (
                "POST",
                "contacts/c1/archive",
                Resource::Contact,
                id("c1"),
                Verb::Archive,
            ),
            ("GET", "periods", Resource::Period, None, Verb::List),
            ("POST", "periods", Resource::Period, None, Verb::Create),
            (
                "POST",
                "periods/2026-12/lock",
                Resource::Period,
                id("2026-12"),
                Verb::Lock,
            ),
            (
                "POST",
                "periods/2026-12/reopen",
                Resource::Period,
                id("2026-12"),
                Verb::Reopen,
            ),
            (
                "GET",
                "periods/2026-12/history",
                Resource::Period,
                id("2026-12"),
                Verb::History,
            ),
            (
                "GET",
                "ledger-settings",
                Resource::Settings,
                None,
                Verb::Get,
            ),
            (
                "POST",
                "ledger-settings",
                Resource::Settings,
                None,
                Verb::Update,
            ),
            (
                "GET",
                "ledger-settings/history",
                Resource::Settings,
                None,
                Verb::History,
            ),
            (
                "GET",
                "trial-balance?from=2026-12-01&to=2026-12-31",
                Resource::TrialBalance,
                None,
                Verb::List,
            ),
            ("GET", "ledger", Resource::Ledger, None, Verb::List),
            (
                "GET",
                "statements?from=2026-01&to=2026-12",
                Resource::Statements,
                None,
                Verb::List,
            ),
            (
                "POST",
                "ledger-settings/emkm",
                Resource::Settings,
                None,
                Verb::Emkm,
            ),
            (
                "GET",
                "opening-balances",
                Resource::Opening,
                None,
                Verb::List,
            ),
            ("GET", "journals", Resource::Journal, None, Verb::List),
            ("POST", "journals", Resource::Journal, None, Verb::Create),
            ("GET", "journals/j1", Resource::Journal, id("j1"), Verb::Get),
            (
                "GET",
                "journals/j1/history",
                Resource::Journal,
                id("j1"),
                Verb::History,
            ),
            (
                "POST",
                "journals/j1/save",
                Resource::Journal,
                id("j1"),
                Verb::Save,
            ),
            (
                "POST",
                "journals/j1/discard",
                Resource::Journal,
                id("j1"),
                Verb::Discard,
            ),
            (
                "POST",
                "journals/j1/post",
                Resource::Journal,
                id("j1"),
                Verb::Post,
            ),
            (
                "POST",
                "journals/j1/reverse",
                Resource::Journal,
                id("j1"),
                Verb::Reverse,
            ),
        ];
        for (method, tail, resource, record, verb) in cases {
            assert_eq!(
                books_route(method, &format!("{base}/{tail}")),
                Some((resource, record, verb)),
                "{method} {tail}"
            );
        }
        assert_eq!(
            match_route("GET", "/api/companies/co-1/accounts"),
            ApiRoute::Books {
                company_id: "co-1".to_string(),
                route: BooksRoute {
                    resource: Resource::Account,
                    id: None,
                    verb: Verb::List
                },
            }
        );
    }

    #[test]
    fn books_routes_reject_wrong_method_and_shape() {
        let base = "/api/companies/co-1";
        for (method, tail) in [
            ("POST", "journals/j1"),
            ("GET", "journals/j1/post"),
            ("POST", "journals/j1/restore"),
            ("POST", "journals/j1/history"),
            ("GET", "journals/j1/save"),
            ("POST", "journals/j1/post/extra"),
            ("GET", "accounts/a1/archive"),
            ("POST", "accounts/a1/history"),
            ("POST", "accounts/a1/lock"),
            ("GET", "periods/2026-12"),
            ("POST", "periods/2026-12"),
            ("POST", "periods/2026-12/archive"),
            ("POST", "ledger-settings/history"),
            ("GET", "ledger-settings/x"),
            ("GET", "accounts/a1/extra/more"),
            ("GET", "accounts/"),
            ("DELETE", "accounts"),
            ("DELETE", "journals"),
            ("POST", "trial-balance"),
            ("GET", "trial-balance/x"),
            ("POST", "ledger"),
            ("GET", "ledger/cash"),
            ("POST", "opening-balances"),
            ("GET", "opening-balances/x"),
            ("POST", "statements"),
            ("GET", "statements/x"),
            ("GET", "ledger-settings/emkm"),
            ("POST", "ledger-settings/emkm/x"),
        ] {
            assert_eq!(
                books_route(method, &format!("{base}/{tail}")),
                None,
                "{method} {tail}"
            );
        }
        assert_eq!(
            match_route("GET", "/api/companies//accounts"),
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
    fn owner_invitation_and_transfer_cancel_are_posts_only() {
        assert_eq!(
            match_route("POST", "/api/admin/companies/co-1/owner-invitation"),
            ApiRoute::OwnerInvitation {
                company_id: "co-1".to_string(),
            }
        );
        assert_eq!(
            match_route("POST", "/api/companies/co-1/transfer/cancel"),
            ApiRoute::CancelTransfer {
                company_id: "co-1".to_string(),
            }
        );
        for (method, path) in [
            ("GET", "/api/admin/companies/co-1/owner-invitation"),
            ("POST", "/api/admin/companies//owner-invitation"),
            ("POST", "/api/companies/co-1/transfer/cancel/x"),
        ] {
            assert_eq!(
                match_route(method, path),
                ApiRoute::NotFound,
                "{method} {path}"
            );
        }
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
    fn writes_come_from_this_environment_only() {
        let production = "https://aequitas.andresholivin.tech";
        let staging = "https://aequitas.staging.andresholivin.tech";
        assert!(origin_allowed(production, production));
        assert!(origin_allowed(staging, staging));
        for other in [
            staging,
            "http://localhost:3000",
            "http://127.0.0.1:8787",
            "https://evil.example",
            "",
        ] {
            assert!(!origin_allowed(other, production), "{other}");
        }
        assert!(!origin_allowed(production, staging));
        for local in LOCAL_ORIGINS {
            assert!(origin_allowed(local, "http://localhost:3000"), "{local}");
        }
        assert!(!origin_allowed(production, "http://localhost:3000"));
        // A Worker without PUBLIC_ORIGIN refuses every write.
        assert!(!origin_allowed(production, ""));
        assert!(!origin_allowed("", ""));
    }
}
