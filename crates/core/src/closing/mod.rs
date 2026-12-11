//! Pure domain rules for period closing (`closing` / Sigillum).

use crate::ledger::Invalid;

pub const YEAR_MIN: i32 = 2000;
pub const YEAR_MAX: i32 = 2100;

/// `2026-12` as (year, month). Anything else, including `2026-1` or month 13, is rejected.
pub fn parse_period(id: &str) -> Result<(i32, u32), Invalid> {
    let bad = Invalid("invalid_period");
    let (year, month) = id.split_once('-').ok_or(bad)?;
    if year.len() != 4 || month.len() != 2 {
        return Err(bad);
    }
    if !year
        .bytes()
        .chain(month.bytes())
        .all(|b| b.is_ascii_digit())
    {
        return Err(bad);
    }
    let year: i32 = year.parse().map_err(|_| bad)?;
    let month: u32 = month.parse().map_err(|_| bad)?;
    period(year, i64::from(month))
}

/// Year and month from a JSON body, bounded like the table.
pub fn period(year: i32, month: i64) -> Result<(i32, u32), Invalid> {
    let bad = Invalid("invalid_period");
    if !(YEAR_MIN..=YEAR_MAX).contains(&year) {
        return Err(bad);
    }
    match u32::try_from(month) {
        Ok(month) if (1..=12).contains(&month) => Ok((year, month)),
        _ => Err(bad),
    }
}

pub fn period_id(year: i32, month: u32) -> String {
    format!("{year:04}-{month:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_year_month() {
        assert_eq!(parse_period("2026-12"), Ok((2026, 12)));
        assert_eq!(parse_period("2000-01"), Ok((2000, 1)));
        assert_eq!(period_id(2026, 3), "2026-03");
        for bad in [
            "2026-1", "2026-13", "2026-00", "1999-12", "2101-01", "26-12", "2026/12", "2026-1a",
            "+026-12", "",
        ] {
            assert_eq!(parse_period(bad), Err(Invalid("invalid_period")), "{bad}");
        }
    }

    #[test]
    fn body_values_are_bounded() {
        assert_eq!(period(2026, 12), Ok((2026, 12)));
        assert!(period(2026, 0).is_err());
        assert!(period(2026, -1).is_err());
        assert!(period(2026, 4_294_967_297).is_err());
    }
}
