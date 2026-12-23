//! Pure domain rules for general ledger and trial balance (`ledger` / Codex & Libra).
//! Today it holds the validation shared by the reference records and the settings rules.

use crate::access::Permission;
use crate::routes::{BooksRoute, Resource, Verb};

/// A rejected input. The code is the API error code the screen translates.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Invalid(pub &'static str);

pub const REASON_MAX: usize = 300;
pub const PAGE_DEFAULT: usize = 50;
pub const PAGE_MAX: usize = 100;

/// Trimmed text of `min..=max` characters with no control characters.
pub fn text(value: &str, min: usize, max: usize, code: &'static str) -> Result<String, Invalid> {
    clean(value, min, max, code, false)
}

/// Like `text` for an address: CRLF becomes LF and LF stays. Any other control character is refused.
pub fn multiline(
    value: &str,
    min: usize,
    max: usize,
    code: &'static str,
) -> Result<String, Invalid> {
    clean(&value.replace("\r\n", "\n"), min, max, code, true)
}

fn clean(
    value: &str,
    min: usize,
    max: usize,
    code: &'static str,
    newline: bool,
) -> Result<String, Invalid> {
    let value = value.trim();
    let length = value.chars().count();
    if length < min
        || length > max
        || value
            .chars()
            .any(|c| c.is_control() && !(newline && c == '\n'))
    {
        return Err(Invalid(code));
    }
    Ok(value.to_string())
}

/// A reason is required for lock, reopen and settings changes.
pub fn reason(value: &str) -> Result<String, Invalid> {
    text(value, 1, REASON_MAX, "reason_required")
}

/// An absent or unreadable limit gives the default. A large one is cut to the maximum.
pub fn page_limit(raw: Option<&str>) -> usize {
    raw.and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .map_or(PAGE_DEFAULT, |value| value.min(PAGE_MAX))
}

/// The permission a books route needs. Reads need BooksRead. Contacts follow the draft roles.
pub fn route_permission(route: &BooksRoute) -> Permission {
    match (route.resource, route.verb) {
        (_, Verb::List | Verb::Get | Verb::History) => Permission::BooksRead,
        (Resource::Journal, Verb::Discard) => Permission::DraftDiscardOwn,
        (Resource::Journal, Verb::Post) => Permission::JournalPost,
        // Create, save and the reversal draft are drafting.
        (Resource::Journal, _) => Permission::DraftCreate,
        (Resource::Account, _) => Permission::ChartManage,
        // The preparer, manager and owner: who drafts also writes the notes.
        (Resource::Contact | Resource::StatementNotes, _) => Permission::DraftCreate,
        (Resource::Period, Verb::Reopen) => Permission::PeriodReopen,
        (Resource::Period, _) => Permission::PeriodLock,
        (Resource::Settings, _) => Permission::CompanySettings,
        // Reports and the opening sets are only ever listed; a set is written as a journal.
        (
            Resource::TrialBalance | Resource::Ledger | Resource::Opening | Resource::Statements,
            _,
        ) => Permission::BooksRead,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::access::{CustomerRole, has_permission};
    use crate::routes::{ApiRoute, match_route};

    fn permission(method: &str, path: &str) -> Permission {
        match match_route(method, path) {
            ApiRoute::Books { route, .. } => route_permission(&route),
            other => panic!("not a books route: {other:?}"),
        }
    }

    #[test]
    fn text_trims_and_bounds() {
        assert_eq!(text("  Kas  ", 1, 5, "x"), Ok("Kas".to_string()));
        assert_eq!(text("   ", 1, 5, "x"), Err(Invalid("x")));
        assert_eq!(text("abcdef", 1, 5, "x"), Err(Invalid("x")));
        assert_eq!(text("a\nb", 1, 5, "x"), Err(Invalid("x")));
        assert!(text("Beban Äß", 1, 8, "x").is_ok());
    }

    #[test]
    fn reason_is_required_and_bounded() {
        assert_eq!(reason(" "), Err(Invalid("reason_required")));
        assert!(reason("Tutup buku").is_ok());
        assert!(reason(&"a".repeat(REASON_MAX)).is_ok());
        assert!(reason(&"a".repeat(REASON_MAX + 1)).is_err());
    }

    #[test]
    fn limits_default_and_clamp() {
        assert_eq!(page_limit(None), 50);
        assert_eq!(page_limit(Some("abc")), 50);
        assert_eq!(page_limit(Some("0")), 50);
        assert_eq!(page_limit(Some("20")), 20);
        assert_eq!(page_limit(Some("5000")), 100);
    }

    /// The decided role matrix for every book route, for every role.
    #[test]
    fn role_matrix() {
        use CustomerRole::*;
        let cases = [
            (
                "GET",
                "/api/companies/c/accounts",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/accounts/a/history",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/contacts",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/periods",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/ledger-settings",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/journals",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/journals/j/history",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/trial-balance",
                [true, true, true, true, true, true],
            ),
            (
                "GET",
                "/api/companies/c/ledger",
                [true, true, true, true, true, true],
            ),
            // Order: preparer, reviewer, closer, manager, auditor, owner.
            (
                "POST",
                "/api/companies/c/journals",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/journals/j/save",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/journals/j/discard",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/journals/j/reverse",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/journals/j/post",
                [false, true, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/accounts",
                [false, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/accounts/a/archive",
                [false, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/contacts",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/contacts/a/archive",
                [true, false, false, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/periods",
                [false, false, true, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/periods/2026-12/lock",
                [false, false, true, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/periods/2026-12/reopen",
                [false, false, true, true, false, true],
            ),
            (
                "POST",
                "/api/companies/c/ledger-settings",
                [false, false, false, true, false, true],
            ),
        ];
        let roles = [Preparer, Reviewer, Closer, Manager, Auditor, Owner];
        for (method, path, expect) in cases {
            let needed = permission(method, path);
            for (role, expect) in roles.iter().zip(expect) {
                assert_eq!(
                    has_permission(&[*role], needed),
                    expect,
                    "{role:?} {method} {path}"
                );
            }
        }
    }
}
