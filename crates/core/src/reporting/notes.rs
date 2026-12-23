//! The notes to the financial statements (CALK): the limits of what a person writes for a period. A note
//! is text. It is stored and shown as typed, never read as markup.

use crate::ledger::{Invalid, multiline, text};

pub const SECTIONS_MAX: usize = 20;
/// The longest stored JSON the database takes. Quotes, backslashes and line breaks take two characters
/// there, so twenty long sections of those can pass the limits of one section and still be too long.
pub const STORED_MAX: usize = 100_000;

const INVALID: Invalid = Invalid("invalid_notes");

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub title: String,
    pub body: String,
}

/// At most twenty sections, each a title of 1 to 120 characters on one line and a body of 1 to 4,000
/// characters that may have line breaks. Both are trimmed.
pub fn sections(input: Vec<Section>) -> Result<Vec<Section>, Invalid> {
    if input.len() > SECTIONS_MAX {
        return Err(INVALID);
    }
    input
        .into_iter()
        .map(|section| {
            Ok(Section {
                title: text(&section.title, 1, 120, INVALID.0)?,
                body: multiline(&section.body, 1, 4_000, INVALID.0)?,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(title: &str, body: &str) -> Result<Vec<Section>, Invalid> {
        sections(vec![Section {
            title: title.into(),
            body: body.into(),
        }])
    }

    #[test]
    fn a_section_is_trimmed_text_within_its_limits() {
        let kept = one("  Umum ", " <script>alert(1)</script>\r\nbaris dua ").unwrap();
        assert_eq!(kept[0].title, "Umum");
        assert_eq!(kept[0].body, "<script>alert(1)</script>\nbaris dua");
        assert!(one(&"é".repeat(120), &"é".repeat(4_000)).is_ok());
        for (title, body) in [
            ("", "isi"),
            ("  ", "isi"),
            ("Judul", ""),
            ("Judul", " \n "),
            ("dua\nbaris", "isi"),
            ("Judul", "tab\tdi sini"),
            ("Judul", "nol\0"),
        ] {
            assert_eq!(one(title, body), Err(INVALID), "{title:?} {body:?}");
        }
        assert_eq!(one(&"a".repeat(121), "isi"), Err(INVALID));
        assert_eq!(one("Judul", &"a".repeat(4_001)), Err(INVALID));
    }

    #[test]
    fn up_to_twenty_sections_and_none_clears() {
        let many = |count| {
            sections(vec![
                Section {
                    title: "a".into(),
                    body: "b".into()
                };
                count
            ])
        };
        assert_eq!(many(0), Ok(Vec::new()));
        assert_eq!(many(20).map(|kept| kept.len()), Ok(20));
        assert_eq!(many(21), Err(INVALID));
    }
}
