//! Pure domain rules for contacts (customers, suppliers and others).
//! Tax and bank fields are not stored yet: they wait for the encryption policy.

use crate::ledger::{Invalid, multiline, text};

pub const KINDS: [&str; 4] = ["customer", "supplier", "both", "other"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContactFields {
    pub name: String,
    pub kind: &'static str,
    pub address: String,
    pub email: String,
}

fn email(value: &str) -> Result<String, Invalid> {
    let value = text(value, 0, 254, "invalid_email")?;
    if value.is_empty() {
        return Ok(value);
    }
    let shaped = value.split_once('@').is_some_and(|(local, domain)| {
        !local.is_empty()
            && !domain.contains('@')
            && domain.contains('.')
            && !domain.starts_with('.')
            && !domain.ends_with('.')
    });
    if shaped && !value.contains(char::is_whitespace) {
        Ok(value)
    } else {
        Err(Invalid("invalid_email"))
    }
}

pub fn validate(
    name: &str,
    kind: &str,
    address: Option<&str>,
    email_text: Option<&str>,
) -> Result<ContactFields, Invalid> {
    let kind = KINDS
        .iter()
        .copied()
        .find(|known| *known == kind)
        .ok_or(Invalid("invalid_kind"))?;
    Ok(ContactFields {
        name: text(name, 1, 120, "invalid_name")?,
        kind,
        address: multiline(address.unwrap_or(""), 0, 300, "invalid_address")?,
        email: email(email_text.unwrap_or(""))?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_minimal_contact_is_valid() {
        let fields = validate(" PT Maju ", "customer", None, None).unwrap();
        assert_eq!(fields.name, "PT Maju");
        assert_eq!(fields.kind, "customer");
        assert_eq!(fields.address, "");
        assert_eq!(fields.email, "");
    }

    #[test]
    fn rejects_bad_fields() {
        assert_eq!(
            validate("", "customer", None, None),
            Err(Invalid("invalid_name"))
        );
        assert_eq!(
            validate("A", "vendor", None, None),
            Err(Invalid("invalid_kind"))
        );
        assert_eq!(
            validate("A", "other", Some(&"x".repeat(301)), None),
            Err(Invalid("invalid_address"))
        );
        for bad in [
            "a", "a@b", "@b.co", "a@@b.co", "a b@c.co", "a@.co", "a@b.", "a@b@c.co",
        ] {
            assert_eq!(
                validate("A", "both", None, Some(bad)),
                Err(Invalid("invalid_email")),
                "{bad}"
            );
        }
        assert!(validate("A", "both", None, Some("keuangan@maju.co.id")).is_ok());
    }

    #[test]
    fn an_address_keeps_line_breaks_and_normalizes_crlf() {
        let fields = validate("A", "other", Some("Jl. Mawar 1\nJakarta"), None).unwrap();
        assert_eq!(fields.address, "Jl. Mawar 1\nJakarta");
        let fields = validate("A", "other", Some("Jl. Mawar 1\r\nJakarta\r\n"), None).unwrap();
        assert_eq!(fields.address, "Jl. Mawar 1\nJakarta");
    }

    #[test]
    fn an_address_still_refuses_other_control_characters() {
        for bad in ["a\rb", "a\tb", "a\u{0}b", "a\u{7f}b", "a\u{85}b"] {
            assert_eq!(
                validate("A", "other", Some(bad), None),
                Err(Invalid("invalid_address")),
                "{bad:?}"
            );
        }
        // Line breaks are not allowed in a name or an email.
        assert_eq!(
            validate("A\nB", "other", None, None),
            Err(Invalid("invalid_name"))
        );
        assert_eq!(
            validate("A", "other", Some(&"x\n".repeat(151)), None),
            Err(Invalid("invalid_address"))
        );
    }
}
