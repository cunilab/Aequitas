//! Pure domain rules for chart of accounts (`accounts` / Ordo).

use crate::ledger::{Invalid, text};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Asset,
    Liability,
    Equity,
    Revenue,
    Expense,
}

impl Kind {
    pub fn parse(name: &str) -> Option<Kind> {
        match name {
            "asset" => Some(Kind::Asset),
            "liability" => Some(Kind::Liability),
            "equity" => Some(Kind::Equity),
            "revenue" => Some(Kind::Revenue),
            "expense" => Some(Kind::Expense),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Asset => "asset",
            Kind::Liability => "liability",
            Kind::Equity => "equity",
            Kind::Revenue => "revenue",
            Kind::Expense => "expense",
        }
    }
}

/// Control accounts are filled from the receivable and payable documents, not by hand.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Control {
    None,
    Ar,
    Ap,
}

impl Control {
    pub fn parse(name: &str) -> Option<Control> {
        match name {
            "none" => Some(Control::None),
            "ar" => Some(Control::Ar),
            "ap" => Some(Control::Ap),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Control::None => "none",
            Control::Ar => "ar",
            Control::Ap => "ap",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ParentInfo {
    pub kind: Kind,
    pub active: bool,
}

/// The SAK EMKM statement lines in the order they are shown. Every account is on one line of its own
/// kind. Migration 0011 holds the same list in a CHECK.
pub const STATEMENT_LINES: [(Kind, &str); 17] = [
    (Kind::Asset, "cash"),
    (Kind::Asset, "receivable"),
    (Kind::Asset, "inventory"),
    (Kind::Asset, "fixed_asset"),
    (Kind::Asset, "other_asset"),
    (Kind::Liability, "payable"),
    (Kind::Liability, "bank_loan"),
    (Kind::Liability, "other_liability"),
    (Kind::Equity, "capital"),
    (Kind::Equity, "retained_earnings"),
    (Kind::Equity, "other_equity"),
    (Kind::Revenue, "operating_revenue"),
    (Kind::Revenue, "other_revenue"),
    (Kind::Expense, "operating_expense"),
    (Kind::Expense, "finance_cost"),
    (Kind::Expense, "other_expense"),
    (Kind::Expense, "income_tax"),
];

/// The line called `value`, when it is one of `kind`.
pub fn statement_line(value: &str, kind: Kind) -> Result<&'static str, Invalid> {
    STATEMENT_LINES
        .iter()
        .find(|(of, line)| *of == kind && *line == value)
        .map(|(_, line)| *line)
        .ok_or(Invalid("invalid_statement_line"))
}

/// The line of an account nobody chose one for. The ids are the fixed ones of the starter chart.
fn default_line(id: &str, kind: Kind, control: Control) -> &'static str {
    match (kind, control, id) {
        (Kind::Asset, Control::Ar, _) => "receivable",
        (Kind::Asset, _, "cash" | "bank") => "cash",
        (Kind::Asset, ..) => "other_asset",
        (Kind::Liability, Control::Ap, _) => "payable",
        (Kind::Liability, ..) => "other_liability",
        (Kind::Equity, _, "paid-in-capital") => "capital",
        (Kind::Equity, _, "retained-earnings") => "retained_earnings",
        (Kind::Equity, ..) => "other_equity",
        (Kind::Revenue, ..) => "operating_revenue",
        (Kind::Expense, ..) => "operating_expense",
    }
}

/// The line an account is on: the chosen one (`stored`), else its default. `None` when the chosen one
/// does not fit the kind.
pub fn effective_line(
    stored: Option<&str>,
    id: &str,
    kind: Kind,
    control: Control,
) -> Option<&'static str> {
    match stored {
        Some(value) => statement_line(value, kind).ok(),
        None => Some(default_line(id, kind, control)),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewAccount {
    pub code: String,
    pub name: String,
    pub kind: Kind,
    pub control: Control,
    /// `None` for the default line.
    pub statement_line: Option<&'static str>,
}

/// Digits, dots and hyphens, starting with a digit: `1-1010`.
pub fn code(value: &str) -> Result<String, Invalid> {
    let value = text(value, 1, 12, "invalid_code")?;
    let first_is_digit = value.chars().next().is_some_and(|c| c.is_ascii_digit());
    if !first_is_digit
        || !value
            .chars()
            .all(|c| c.is_ascii_digit() || c == '-' || c == '.')
    {
        return Err(Invalid("invalid_code"));
    }
    Ok(value)
}

pub fn name(value: &str) -> Result<String, Invalid> {
    text(value, 1, 120, "invalid_name")
}

/// A new account. A parent, when given, is active and has the same kind. A control account
/// is an asset (receivable) or a liability (payable).
pub fn new_account(
    code_text: &str,
    name_text: &str,
    kind: &str,
    control: Option<&str>,
    parent: Option<ParentInfo>,
) -> Result<NewAccount, Invalid> {
    let kind = Kind::parse(kind).ok_or(Invalid("invalid_kind"))?;
    let control = match control {
        None => Control::None,
        Some(name) => Control::parse(name).ok_or(Invalid("invalid_control"))?,
    };
    let control_fits = matches!(
        (control, kind),
        (Control::None, _) | (Control::Ar, Kind::Asset) | (Control::Ap, Kind::Liability)
    );
    if !control_fits {
        return Err(Invalid("invalid_control"));
    }
    if let Some(parent) = parent
        && (parent.kind != kind || !parent.active)
    {
        return Err(Invalid("invalid_parent"));
    }
    Ok(NewAccount {
        code: code(code_text)?,
        name: name(name_text)?,
        kind,
        control,
        statement_line: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make(
        kind: &str,
        control: Option<&str>,
        parent: Option<ParentInfo>,
    ) -> Result<NewAccount, Invalid> {
        new_account("1-1010", "Kas", kind, control, parent)
    }

    #[test]
    fn codes() {
        assert_eq!(code(" 1-1010 "), Ok("1-1010".to_string()));
        assert_eq!(code("5.1"), Ok("5.1".to_string()));
        for bad in ["", "-1", "1 0", "abc", "1_0", "1234567890123"] {
            assert_eq!(code(bad), Err(Invalid("invalid_code")), "{bad}");
        }
    }

    #[test]
    fn kinds_and_controls() {
        assert_eq!(make("asset", None, None).unwrap().control, Control::None);
        assert_eq!(
            make("asset", Some("ar"), None).unwrap().control,
            Control::Ar
        );
        assert_eq!(
            make("liability", Some("ap"), None).unwrap().control,
            Control::Ap
        );
        assert_eq!(
            make("equity", Some("ar"), None),
            Err(Invalid("invalid_control"))
        );
        assert_eq!(
            make("asset", Some("ap"), None),
            Err(Invalid("invalid_control"))
        );
        assert_eq!(
            make("asset", Some("x"), None),
            Err(Invalid("invalid_control"))
        );
        assert_eq!(make("profit", None, None), Err(Invalid("invalid_kind")));
    }

    #[test]
    fn a_parent_must_be_active_and_share_the_kind() {
        let ok = ParentInfo {
            kind: Kind::Asset,
            active: true,
        };
        assert!(make("asset", None, Some(ok)).is_ok());
        let other = ParentInfo {
            kind: Kind::Liability,
            active: true,
        };
        assert_eq!(
            make("asset", None, Some(other)),
            Err(Invalid("invalid_parent"))
        );
        let archived = ParentInfo {
            kind: Kind::Asset,
            active: false,
        };
        assert_eq!(
            make("asset", None, Some(archived)),
            Err(Invalid("invalid_parent"))
        );
    }

    #[test]
    fn every_kind_and_starter_id_has_a_default_line_of_its_kind() {
        let cases = [
            ("cash", Kind::Asset, Control::None, "cash"),
            ("bank", Kind::Asset, Control::None, "cash"),
            (
                "accounts-receivable",
                Kind::Asset,
                Control::Ar,
                "receivable",
            ),
            ("x", Kind::Asset, Control::None, "other_asset"),
            ("accounts-payable", Kind::Liability, Control::Ap, "payable"),
            ("x", Kind::Liability, Control::None, "other_liability"),
            ("paid-in-capital", Kind::Equity, Control::None, "capital"),
            (
                "retained-earnings",
                Kind::Equity,
                Control::None,
                "retained_earnings",
            ),
            ("x", Kind::Equity, Control::None, "other_equity"),
            ("revenue", Kind::Revenue, Control::None, "operating_revenue"),
            ("x", Kind::Revenue, Control::None, "operating_revenue"),
            (
                "operating-expense",
                Kind::Expense,
                Control::None,
                "operating_expense",
            ),
            (
                "bank-fees",
                Kind::Expense,
                Control::None,
                "operating_expense",
            ),
        ];
        for (id, kind, control, line) in cases {
            assert_eq!(effective_line(None, id, kind, control), Some(line), "{id}");
            assert_eq!(statement_line(line, kind), Ok(line), "{id}");
        }
    }

    #[test]
    fn a_chosen_line_must_fit_the_kind() {
        let choose = |value| effective_line(Some(value), "cash", Kind::Asset, Control::None);
        assert_eq!(choose("inventory"), Some("inventory"));
        for bad in ["payable", "income_tax", "", "Cash"] {
            assert_eq!(choose(bad), None, "{bad}");
        }
    }

    #[test]
    fn kind_names_round_trip() {
        for name in ["asset", "liability", "equity", "revenue", "expense"] {
            assert_eq!(Kind::parse(name).unwrap().as_str(), name);
        }
        for name in ["none", "ar", "ap"] {
            assert_eq!(Control::parse(name).unwrap().as_str(), name);
        }
    }
}
