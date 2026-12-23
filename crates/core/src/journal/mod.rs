//! Pure domain rules for general journal entries (`journal` / Tabula).
//!
//! Money is whole rupiah in `i64`. Amounts arrive and leave as decimal strings: a string is parsed
//! with checked arithmetic, never through a float, and anything that is not plain digits (a
//! fraction, an exponent, a sign, a separator) is refused instead of being cleaned up.

use crate::access::{CustomerRole, PostDecision, check_post};
use crate::closing;
use crate::ledger::{Invalid, text};

pub const LINES_MAX: usize = 100;
pub const MEMO_MAX: usize = 300;
pub const LINE_MEMO_MAX: usize = 200;
pub const DOCUMENT_REF_MAX: usize = 60;
pub const KEY_MIN: usize = 16;
pub const KEY_MAX: usize = 64;

/// A whole-rupiah amount: ASCII digits only. `1.5`, `1e3`, `-1`, `+1`, `1,000` and `` are refused.
pub fn amount(raw: &str) -> Result<i64, Invalid> {
    if raw.is_empty() || raw.len() > 19 || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Invalid("invalid_amount"));
    }
    raw.parse::<i64>().map_err(|_| Invalid("amount_overflow"))
}

/// `YYYY-MM-DD` as a real calendar day between 2000 and 2100. `2026-02-30` and `2026-2-3` are refused.
pub fn civil_date(raw: &str) -> Result<(i32, u32, u32), Invalid> {
    let bad = Invalid("invalid_date");
    let bytes = raw.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return Err(bad);
    }
    let digits = |range: std::ops::Range<usize>| -> Result<u32, Invalid> {
        let part = &raw[range];
        if part.bytes().all(|b| b.is_ascii_digit()) {
            part.parse().map_err(|_| bad)
        } else {
            Err(bad)
        }
    };
    let (year, month, day) = (digits(0..4)?, digits(5..7)?, digits(8..10)?);
    let year = i32::try_from(year).map_err(|_| bad)?;
    let (year, month) = closing::period(year, i64::from(month)).map_err(|_| bad)?;
    if day == 0 || day > days_in_month(year, month) {
        return Err(bad);
    }
    Ok((year, month, day))
}

pub(crate) fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// One stored line: exactly one side is positive.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    pub account_id: String,
    pub contact_id: Option<String>,
    pub debit: i64,
    pub credit: i64,
    pub memo: String,
    /// The document an opening receivable or payable line stands for.
    pub document_ref: Option<String>,
    pub document_date: Option<String>,
}

/// A line as the caller sends it. Amounts are decimal strings.
#[derive(Debug, Clone)]
pub struct LineInput {
    pub account_id: String,
    pub contact_id: Option<String>,
    pub debit: String,
    pub credit: String,
    pub memo: Option<String>,
    pub document_ref: Option<String>,
    pub document_date: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Header {
    pub entry_date: String,
    pub period_year: i32,
    pub period_month: u32,
    pub document_date: Option<String>,
    pub memo: String,
}

/// Header fields of a draft: both dates are real days, the memo is one trimmed line.
pub fn header(
    entry_date: &str,
    document_date: Option<&str>,
    memo: Option<&str>,
) -> Result<Header, Invalid> {
    let (year, month, _) = civil_date(entry_date)?;
    let document_date = match document_date.map(str::trim) {
        None | Some("") => None,
        Some(raw) => Some(civil_date(raw).map(|_| raw.to_string())?),
    };
    Ok(Header {
        entry_date: entry_date.to_string(),
        period_year: year,
        period_month: month,
        document_date,
        memo: text(memo.unwrap_or(""), 0, MEMO_MAX, "invalid_memo")?,
    })
}

/// Lines of a draft. A draft may be unbalanced or short, but every stored line has exactly one
/// positive side, so the caller leaves out empty rows. Totals are summed in `i128` and must fit `i64`.
/// An error carries the number (from 1) of the line that has it, when one line does.
pub fn lines(inputs: &[LineInput]) -> Result<Vec<Line>, (Invalid, Option<usize>)> {
    if inputs.len() > LINES_MAX {
        return Err((Invalid("too_many_lines"), None));
    }
    let mut found = Vec::with_capacity(inputs.len());
    for (index, input) in inputs.iter().enumerate() {
        found.push(line(input).map_err(|rule| (rule, Some(index + 1)))?);
    }
    totals(&found).map_err(|rule| (rule, None))?;
    Ok(found)
}

fn line(input: &LineInput) -> Result<Line, Invalid> {
    let (debit, credit) = (amount(&input.debit)?, amount(&input.credit)?);
    if (debit > 0) == (credit > 0) {
        return Err(Invalid("line_one_side"));
    }
    if input.account_id.is_empty() || input.account_id.len() > 64 {
        return Err(Invalid("invalid_account"));
    }
    let contact_id = input.contact_id.clone().filter(|id| !id.is_empty());
    if contact_id.as_ref().is_some_and(|id| id.len() > 64) {
        return Err(Invalid("invalid_contact"));
    }
    let memo = text(
        input.memo.as_deref().unwrap_or(""),
        0,
        LINE_MEMO_MAX,
        "invalid_memo",
    )?;
    let document_ref = text(
        input.document_ref.as_deref().unwrap_or(""),
        0,
        DOCUMENT_REF_MAX,
        "invalid_document",
    )?;
    let document_date = match input.document_date.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(raw) => {
            civil_date(raw).map_err(|_| Invalid("invalid_document"))?;
            Some(raw.to_string())
        }
    };
    Ok(Line {
        account_id: input.account_id.clone(),
        contact_id,
        debit,
        credit,
        memo,
        document_ref: Some(document_ref).filter(|text| !text.is_empty()),
        document_date,
    })
}

/// What the account of a line allows. `control` is `none`, `ar` or `ap`; `cut_off` is the date of an
/// opening set and `None` for a manual journal. Only an opening line on a receivable or payable control
/// account names a document, and there it must, with a contact.
pub fn line_fits(line: &Line, control: &str, cut_off: Option<&str>) -> Result<(), Invalid> {
    let document = line.document_ref.is_some() || line.document_date.is_some();
    let Some(cut_off) = cut_off else {
        // Receivable and payable control accounts are filled by documents, not by hand.
        if control != "none" {
            return Err(Invalid("control_account"));
        }
        return if document {
            Err(Invalid("document_not_allowed"))
        } else {
            Ok(())
        };
    };
    if control == "none" {
        return if document || line.contact_id.is_some() {
            Err(Invalid("document_not_allowed"))
        } else {
            Ok(())
        };
    }
    if line.contact_id.is_none() {
        return Err(Invalid("contact_required"));
    }
    match (&line.document_ref, &line.document_date) {
        (Some(_), Some(date)) if date.as_str() <= cut_off => Ok(()),
        (Some(_), Some(_)) => Err(Invalid("document_after_cutoff")),
        _ => Err(Invalid("document_required")),
    }
}

/// The memo of an opening set that was given none: "Saldo awal per 30 November 2026".
pub fn opening_memo((year, month, day): (i32, u32, u32)) -> String {
    const MONTHS: [&str; 12] = [
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember",
    ];
    let month = MONTHS[(month as usize - 1) % 12];
    format!("Saldo awal per {day} {month} {year}")
}

/// The parts of a create or save request that its digest covers: the header and each line's content.
/// An opening set, or a request that names a document, adds them after the last line, so the text of a
/// manual journal never changes.
pub fn request_parts(header: &Header, lines: &[Line], opening: bool) -> Vec<String> {
    let mut parts = vec![
        header.entry_date.clone(),
        header.document_date.clone().unwrap_or_default(),
        header.memo.clone(),
    ];
    for line in lines {
        parts.push(line.account_id.clone());
        parts.push(line.contact_id.clone().unwrap_or_default());
        parts.push(line.debit.to_string());
        parts.push(line.credit.to_string());
        parts.push(line.memo.clone());
    }
    let documents = lines
        .iter()
        .any(|line| line.document_ref.is_some() || line.document_date.is_some());
    if opening || documents {
        parts.push("documents".to_string());
        // A save does not say what the draft is: its entry id already does.
        parts.push(if opening { "opening" } else { "" }.to_string());
        for (index, line) in lines.iter().enumerate() {
            parts.push((index + 1).to_string());
            parts.push(line.document_ref.clone().unwrap_or_default());
            parts.push(line.document_date.clone().unwrap_or_default());
        }
    }
    parts
}

/// Total debits and total credits. Either one past `i64` is a numeric-range error.
pub fn totals(lines: &[Line]) -> Result<(i64, i64), Invalid> {
    let sum = |side: fn(&Line) -> i64| -> Result<i64, Invalid> {
        let total: i128 = lines.iter().map(|line| i128::from(side(line))).sum();
        i64::try_from(total).map_err(|_| Invalid("amount_overflow"))
    };
    Ok((sum(|line| line.debit)?, sum(|line| line.credit)?))
}

/// What posting needs from the saved lines: at least two, and debits equal credits.
pub fn postable(lines: &[Line]) -> Result<(), Invalid> {
    let (debit, credit) = if lines.len() < 2 {
        (0, 0)
    } else {
        let (debit, credit) = totals(lines)?;
        (i128::from(debit), i128::from(credit))
    };
    postable_totals(lines.len(), debit, credit)
}

/// The same rule from the count and the two totals alone, so a post does not need to read every line:
/// the database sums them. A total past `i64` is a numeric-range error, as in `totals`.
pub fn postable_totals(count: usize, debit: i128, credit: i128) -> Result<(), Invalid> {
    if count < 2 {
        return Err(Invalid("too_few_lines"));
    }
    if i64::try_from(debit).is_err() || i64::try_from(credit).is_err() {
        return Err(Invalid("amount_overflow"));
    }
    if debit != credit || debit == 0 {
        return Err(Invalid("unbalanced"));
    }
    Ok(())
}

/// Maker-checker for a post. `creator` says the poster drafted the journal. A person who posts
/// their own draft needs the solo mode and the draft right as well as the post right.
pub fn post_decision(roles: &[CustomerRole], creator: bool, solo_override: bool) -> PostDecision {
    check_post(roles, creator, solo_override)
}

/// Why a journal cannot be reversed, if it cannot. A reversal is a new draft that swaps the
/// original's lines. The original must be posted, must not itself be a reversal, and may be
/// reversed once.
pub fn can_reverse(status: &str, source_type: &str, has_reversal: bool) -> Result<(), Invalid> {
    if status != "posted" {
        return Err(Invalid("not_posted"));
    }
    if source_type == "reversal" {
        return Err(Invalid("cannot_reverse_reversal"));
    }
    if has_reversal {
        return Err(Invalid("already_reversed"));
    }
    Ok(())
}

/// The lines of a reversal: same order, accounts, contacts and memos, with each side swapped.
pub fn reversal_lines(original: &[Line]) -> Vec<Line> {
    original
        .iter()
        .map(|line| Line {
            debit: line.credit,
            credit: line.debit,
            ..line.clone()
        })
        .collect()
}

/// Draft memo of a reversal when the caller gives none.
pub fn reversal_memo(original_number: &str) -> String {
    format!("Pembalikan {original_number}")
}

/// `J-000001` from the company's posted sequence (a decimal string). Never resets, grows past six digits.
pub fn number(sequence: &str) -> String {
    format!("J-{sequence:0>6}")
}

/// The text whose digest identifies one request: each part with its length, so no two different lists of
/// parts make the same text (`["ab", "c"]` and `["a", "bc"]` differ). A retry under the same key must
/// produce the same text, a different request another.
pub fn request_canonical(action: &str, parts: &[&str]) -> String {
    let mut out = String::new();
    for part in std::iter::once(&action).chain(parts) {
        out.push_str(&part.len().to_string());
        out.push(':');
        out.push_str(part);
        out.push('|');
    }
    out
}

/// An idempotency key: 16..=64 of `A-Z a-z 0-9 _ -`.
pub fn idempotency_key(raw: &str) -> Result<&str, Invalid> {
    if (KEY_MIN..=KEY_MAX).contains(&raw.len())
        && raw
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        Ok(raw)
    } else {
        Err(Invalid("invalid_key"))
    }
}

/// A line as stored, with the names copied at drafting time. Part of the post hash.
pub struct StoredLine<'a> {
    pub line_no: i64,
    pub account_id: &'a str,
    pub contact_id: Option<&'a str>,
    pub debit: &'a str,
    pub credit: &'a str,
    pub memo: &'a str,
    pub account_code: &'a str,
    pub account_name: &'a str,
    pub contact_name: Option<&'a str>,
    pub document_ref: Option<&'a str>,
    pub document_date: Option<&'a str>,
}

pub struct StoredEntry<'a> {
    pub entry_id: &'a str,
    pub entry_date: &'a str,
    pub document_date: Option<&'a str>,
    pub memo: &'a str,
    pub source_type: &'a str,
    pub source_id: Option<&'a str>,
    pub reversal_of: Option<&'a str>,
    pub lines: Vec<StoredLine<'a>>,
}

/// Text that the post hash is taken over. Every field is length-prefixed, so no value can run into
/// the next. It names the company, the action, the entry, the saved version and the whole saved
/// content in line order. It is built from what the server stored, never from client input.
pub fn post_canonical(company_id: &str, version: &str, entry: &StoredEntry) -> String {
    let mut out = String::new();
    let mut put = |value: &str| {
        out.push_str(&value.len().to_string());
        out.push(':');
        out.push_str(value);
        out.push('|');
    };
    put("journal_post");
    put(company_id);
    put(entry.entry_id);
    put(version);
    put(entry.entry_date);
    put(entry.document_date.unwrap_or(""));
    put(entry.memo);
    put(entry.source_type);
    put(entry.source_id.unwrap_or(""));
    put(entry.reversal_of.unwrap_or(""));
    for line in &entry.lines {
        put(&line.line_no.to_string());
        put(line.account_id);
        put(line.contact_id.unwrap_or(""));
        put(line.debit);
        put(line.credit);
        put(line.memo);
        put(line.account_code);
        put(line.account_name);
        put(line.contact_name.unwrap_or(""));
    }
    // Only an opening set and its reversal add their documents, so a manual journal reads as before.
    let documents = entry
        .lines
        .iter()
        .any(|line| line.document_ref.is_some() || line.document_date.is_some());
    if entry.source_type == "opening" || documents {
        put("documents");
        put(entry.source_type);
        for line in &entry.lines {
            put(&line.line_no.to_string());
            put(line.document_ref.unwrap_or(""));
            put(line.document_date.unwrap_or(""));
        }
    }
    out
}

/// Who posted a journal, for the posted snapshot.
pub struct Posted<'a> {
    pub by: &'a str,
    pub at: &'a str,
    pub self_posted: bool,
}

fn json_string(out: &mut String, value: &str) {
    out.push('"');
    for c in value.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

fn json_option(out: &mut String, value: Option<&str>) {
    match value {
        Some(value) => json_string(out, value),
        None => out.push_str("null"),
    }
}

/// The complete header and lines as one JSON text, kept for every version. Amounts are strings.
/// The sequence is left null here: the posting batch writes the number from the counter.
pub fn snapshot(status: &str, entry: &StoredEntry, posted: Option<&Posted>) -> String {
    let mut out = String::from("{");
    let mut field = |name: &str, value: Option<&str>| {
        json_string(&mut out, name);
        out.push(':');
        json_option(&mut out, value);
        out.push(',');
    };
    field("status", Some(status));
    field("entry_date", Some(entry.entry_date));
    field("document_date", entry.document_date);
    field("memo", Some(entry.memo));
    field("source_type", Some(entry.source_type));
    field("source_id", entry.source_id);
    field("reversal_of_entry_id", entry.reversal_of);
    field("posted_by", posted.map(|p| p.by));
    field("posted_at", posted.map(|p| p.at));
    out.push_str("\"self_posted\":");
    out.push_str(match posted {
        Some(p) if p.self_posted => "true",
        Some(_) => "false",
        None => "null",
    });
    out.push_str(",\"ledger_seq\":null,\"lines\":[");
    for (index, line) in entry.lines.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push('{');
        out.push_str(&format!("\"line_no\":{},", line.line_no));
        for (name, value) in [
            ("account_id", Some(line.account_id)),
            ("account_code", Some(line.account_code)),
            ("account_name", Some(line.account_name)),
            ("contact_id", line.contact_id),
            ("contact_name", line.contact_name),
            ("debit", Some(line.debit)),
            ("credit", Some(line.credit)),
            ("document_ref", line.document_ref),
            ("document_date", line.document_date),
        ] {
            json_string(&mut out, name);
            out.push(':');
            json_option(&mut out, value);
            out.push(',');
        }
        out.push_str("\"memo\":");
        json_string(&mut out, line.memo);
        out.push('}');
    }
    out.push_str("]}");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(account: &str, debit: &str, credit: &str) -> LineInput {
        LineInput {
            account_id: account.to_string(),
            contact_id: None,
            debit: debit.to_string(),
            credit: credit.to_string(),
            memo: None,
            document_ref: None,
            document_date: None,
        }
    }

    #[test]
    fn a_request_text_tells_its_parts_apart() {
        assert_ne!(
            request_canonical("journal_save", &["ab", "c"]),
            request_canonical("journal_save", &["a", "bc"])
        );
        assert_ne!(
            request_canonical("journal_save", &["x"]),
            request_canonical("journal_discard", &["x"])
        );
        assert_eq!(
            request_canonical("journal_save", &["x", ""]),
            request_canonical("journal_save", &["x", ""])
        );
    }

    #[test]
    fn amounts_are_plain_digits_and_fit_i64() {
        assert_eq!(amount("0"), Ok(0));
        assert_eq!(amount("1500000"), Ok(1_500_000));
        assert_eq!(amount("9223372036854775807"), Ok(i64::MAX));
        assert_eq!(
            amount("9223372036854775808"),
            Err(Invalid("amount_overflow"))
        );
        assert_eq!(
            amount("99999999999999999999"),
            Err(Invalid("invalid_amount"))
        );
        for bad in [
            "",
            " ",
            "1.5",
            "1,5",
            "1e3",
            "1E3",
            "-1",
            "+1",
            "1 000",
            "١٢٣",
            "0x10",
            "1.000.000",
            "NaN",
            " 5",
            "5 ",
        ] {
            assert_eq!(amount(bad), Err(Invalid("invalid_amount")), "{bad:?}");
        }
    }

    #[test]
    fn dates_are_real_calendar_days() {
        assert_eq!(civil_date("2026-12-31"), Ok((2026, 12, 31)));
        assert_eq!(civil_date("2028-02-29"), Ok((2028, 2, 29)));
        assert_eq!(civil_date("2000-02-29"), Ok((2000, 2, 29)));
        for bad in [
            "2026-02-29",
            "2100-02-29",
            "2026-02-30",
            "2026-04-31",
            "2026-13-01",
            "2026-00-10",
            "2026-12-00",
            "2026-1-01",
            "2026-12-1",
            "26-12-01",
            "1999-12-31",
            "2101-01-01",
            "2026/12/01",
            "2026-12-01 ",
            "",
            "+026-12-01",
            "2026-12-0a",
        ] {
            assert_eq!(civil_date(bad), Err(Invalid("invalid_date")), "{bad:?}");
        }
    }

    #[test]
    fn header_checks_both_dates_and_memo() {
        let found = header("2026-12-31", Some("2026-12-30"), Some("  Biaya bank  ")).unwrap();
        assert_eq!(
            (found.period_year, found.period_month, found.memo.as_str()),
            (2026, 12, "Biaya bank")
        );
        assert_eq!(found.document_date.as_deref(), Some("2026-12-30"));
        assert_eq!(
            header("2026-12-31", Some(" "), None).unwrap().document_date,
            None
        );
        assert!(header("2026-12-32", None, None).is_err());
        assert!(header("2026-12-31", Some("2026-02-30"), None).is_err());
        assert!(header("2026-12-31", None, Some("a\nb")).is_err());
        assert!(header("2026-12-31", None, Some(&"a".repeat(MEMO_MAX + 1))).is_err());
    }

    #[test]
    fn a_line_has_exactly_one_positive_side() {
        assert!(lines(&[input("a", "5", "0"), input("b", "0", "5")]).is_ok());
        for (d, c) in [("0", "0"), ("5", "5"), ("-5", "0"), ("1.5", "0")] {
            assert!(lines(&[input("a", d, c)]).is_err(), "{d} {c}");
        }
        assert_eq!(
            lines(&[input("a", "5", "0"), input("", "5", "0")]),
            Err((Invalid("invalid_account"), Some(2)))
        );
    }

    #[test]
    fn a_draft_may_be_short_or_unbalanced_but_not_overflow_or_too_long() {
        assert!(lines(&[]).is_ok());
        assert!(lines(&[input("a", "5", "0")]).is_ok());
        let max = i64::MAX.to_string();
        assert!(lines(&[input("a", &max, "0"), input("b", "0", &max)]).is_ok());
        // Two lines that are each valid but add up past i64.
        assert_eq!(
            lines(&[input("a", &max, "0"), input("b", "1", "0")]),
            Err((Invalid("amount_overflow"), None))
        );
        let many: Vec<LineInput> = (0..=LINES_MAX).map(|_| input("a", "1", "0")).collect();
        assert_eq!(lines(&many), Err((Invalid("too_many_lines"), None)));
        assert!(lines(&many[..LINES_MAX]).is_ok());
    }

    #[test]
    fn postable_needs_two_lines_and_balance() {
        let ok = lines(&[input("a", "5", "0"), input("b", "0", "5")]).unwrap();
        assert_eq!(postable(&ok), Ok(()));
        assert_eq!(postable(&ok[..1]), Err(Invalid("too_few_lines")));
        assert_eq!(postable(&[]), Err(Invalid("too_few_lines")));
        let skewed = lines(&[input("a", "5", "0"), input("b", "0", "4")]).unwrap();
        assert_eq!(postable(&skewed), Err(Invalid("unbalanced")));
        let one_side = lines(&[input("a", "5", "0"), input("b", "5", "0")]).unwrap();
        assert_eq!(postable(&one_side), Err(Invalid("unbalanced")));
        // The count-and-totals form says the same about the same lines.
        assert_eq!(postable_totals(2, 5, 5), Ok(()));
        assert_eq!(postable_totals(1, 5, 5), Err(Invalid("too_few_lines")));
        assert_eq!(postable_totals(2, 5, 4), Err(Invalid("unbalanced")));
        assert_eq!(postable_totals(2, 0, 0), Err(Invalid("unbalanced")));
        assert_eq!(
            postable_totals(2, i128::from(i64::MAX) + 1, i128::from(i64::MAX) + 1),
            Err(Invalid("amount_overflow"))
        );
    }

    #[test]
    fn maker_checker_and_solo_mode() {
        use CustomerRole::*;
        // A reviewer posts someone else's draft.
        let other = post_decision(&[Reviewer], false, false);
        assert!(other.allowed && !other.self_posted);
        // Nobody posts their own draft by default, whatever the role.
        for role in [Owner, Manager, Reviewer] {
            assert!(!post_decision(&[role], true, false).allowed, "{role:?}");
        }
        // Solo mode: a person with both draft and post rights may, and it is marked.
        for role in [Owner, Manager] {
            let own = post_decision(&[role], true, true);
            assert!(own.allowed && own.self_posted, "{role:?}");
        }
        // A reviewer cannot draft, so solo mode does not let them approve their own old draft.
        assert!(!post_decision(&[Reviewer], true, true).allowed);
        // Posting needs the post right in any mode.
        for role in [Preparer, Closer, Auditor] {
            assert!(!post_decision(&[role], false, true).allowed, "{role:?}");
            assert!(!post_decision(&[role], true, true).allowed, "{role:?}");
        }
        // Solo mode changes nothing for someone else's draft.
        assert!(!post_decision(&[Reviewer], false, true).self_posted);
    }

    #[test]
    fn reversal_rules() {
        assert_eq!(can_reverse("posted", "manual", false), Ok(()));
        assert_eq!(can_reverse("posted", "opening", false), Ok(()));
        assert_eq!(
            can_reverse("draft", "manual", false),
            Err(Invalid("not_posted"))
        );
        assert_eq!(
            can_reverse("discarded", "manual", false),
            Err(Invalid("not_posted"))
        );
        assert_eq!(
            can_reverse("posted", "reversal", false),
            Err(Invalid("cannot_reverse_reversal"))
        );
        assert_eq!(
            can_reverse("posted", "manual", true),
            Err(Invalid("already_reversed"))
        );
    }

    #[test]
    fn a_reversal_swaps_each_line_exactly() {
        let mut original = lines(&[input("a", "7", "0"), input("b", "0", "7")]).unwrap();
        original[0].contact_id = Some("p1".into());
        original[1].memo = "kas".into();
        let swapped = reversal_lines(&original);
        assert_eq!(swapped.len(), 2);
        assert_eq!((swapped[0].debit, swapped[0].credit), (0, 7));
        assert_eq!((swapped[1].debit, swapped[1].credit), (7, 0));
        assert_eq!(swapped[0].contact_id.as_deref(), Some("p1"));
        assert_eq!(swapped[1].memo, "kas");
        assert_eq!(reversal_lines(&swapped), original);
        assert_eq!(totals(&swapped), totals(&original));
    }

    #[test]
    fn numbers_come_from_the_sequence() {
        assert_eq!(number("1"), "J-000001");
        assert_eq!(number("123456"), "J-123456");
        assert_eq!(number("1234567"), "J-1234567");
        assert_eq!(number("9223372036854775807"), "J-9223372036854775807");
    }

    #[test]
    fn idempotency_keys_are_bounded_tokens() {
        assert!(idempotency_key("0123456789abcdef").is_ok());
        assert!(idempotency_key("0123456789abcde").is_err());
        assert!(idempotency_key(&"a".repeat(65)).is_err());
        assert!(idempotency_key("0123456789abcde!").is_err());
        assert!(idempotency_key("0123456789abcde ").is_err());
    }

    fn stored<'a>(memo: &'a str, debit: &'a str) -> StoredEntry<'a> {
        StoredEntry {
            entry_id: "e1",
            entry_date: "2026-12-31",
            document_date: None,
            memo,
            source_type: "manual",
            source_id: None,
            reversal_of: None,
            lines: vec![StoredLine {
                line_no: 1,
                account_id: "a",
                contact_id: None,
                debit,
                credit: "0",
                memo: "",
                account_code: "1-1010",
                account_name: "Kas",
                contact_name: None,
                document_ref: None,
                document_date: None,
            }],
        }
    }

    #[test]
    fn the_post_text_changes_with_any_saved_field() {
        let base = post_canonical("c1", "3", &stored("m", "5"));
        assert_eq!(base, post_canonical("c1", "3", &stored("m", "5")));
        assert_ne!(base, post_canonical("c2", "3", &stored("m", "5")));
        assert_ne!(base, post_canonical("c1", "4", &stored("m", "5")));
        assert_ne!(base, post_canonical("c1", "3", &stored("n", "5")));
        assert_ne!(base, post_canonical("c1", "3", &stored("m", "6")));
    }

    /// A retry that is in flight while a new Worker deploys carries the digest of this text.
    #[test]
    fn the_post_text_of_a_manual_journal_is_byte_for_byte_what_it_was() {
        assert_eq!(
            post_canonical("c1", "3", &stored("m", "5")),
            "12:journal_post|2:c1|2:e1|1:3|10:2026-12-31|0:|1:m|6:manual|0:|0:|1:1|1:a|0:|1:5|1:0|0:|6:1-1010|3:Kas|0:|"
        );
    }

    fn document(control: &str, reference: &str, date: &str, cut_off: Option<&str>) -> String {
        let mut raw = input("a", "5", "0");
        raw.contact_id = Some("p1".into());
        raw.document_ref = Some(reference.into());
        raw.document_date = Some(date.into());
        match lines(&[raw]) {
            Err((rule, line)) => format!("{} {line:?}", rule.0),
            Ok(found) => line_fits(&found[0], control, cut_off)
                .map_or_else(|rule| rule.0.to_string(), |()| "ok".to_string()),
        }
    }

    #[test]
    fn documents_go_on_opening_receivable_and_payable_lines_only() {
        let cut = Some("2026-11-30");
        assert_eq!(document("ar", "INV-1", "2026-11-30", cut), "ok");
        assert_eq!(document("ap", " B-55 ", "2026-01-02", cut), "ok");
        assert_eq!(
            document("ar", "INV-1", "2026-12-01", cut),
            "document_after_cutoff"
        );
        assert_eq!(document("ar", " ", "2026-11-30", cut), "document_required");
        assert_eq!(document("ar", "INV-1", "", cut), "document_required");
        for (reference, date) in [("a\nb", ""), (&"x".repeat(61), ""), ("A", "2026-02-30")] {
            assert_eq!(
                document("ar", reference, date, cut),
                "invalid_document Some(1)"
            );
        }
        assert_eq!(document("none", "", "", cut), "document_not_allowed"); // the contact
        assert_eq!(document("none", "", "", None), "ok");
        assert_eq!(document("none", "INV-1", "", None), "document_not_allowed");
        assert_eq!(document("ar", "", "", None), "control_account");

        let mut line = lines(&[input("a", "5", "0")]).unwrap().remove(0);
        assert_eq!(
            line_fits(&line, "ar", cut),
            Err(Invalid("contact_required"))
        );
        assert_eq!(line_fits(&line, "none", cut), Ok(()));
        line.document_date = Some("2026-11-01".into());
        assert_eq!(
            line_fits(&line, "none", cut),
            Err(Invalid("document_not_allowed"))
        );
    }

    #[test]
    fn an_opening_or_a_document_adds_to_the_texts_and_nothing_else_does() {
        let header = header("2026-11-30", None, Some("m")).unwrap();
        let plain = lines(&[input("a", "5", "0")]).unwrap();
        assert_eq!(
            request_parts(&header, &plain, false),
            ["2026-11-30", "", "m", "a", "", "5", "0", ""]
        );
        assert_eq!(
            request_parts(&header, &plain, true)[8..],
            ["documents", "opening", "1", "", ""]
        );
        let mut named = plain.clone();
        named[0].document_ref = Some("INV-1".into());
        assert_eq!(
            request_parts(&header, &named, false)[8..],
            ["documents", "", "1", "INV-1", ""]
        );

        let mut entry = stored("m", "5");
        let manual = post_canonical("c1", "3", &entry);
        entry.source_type = "opening";
        let opening = post_canonical("c1", "3", &entry);
        assert!(
            opening.ends_with("9:documents|7:opening|1:1|0:|0:|"),
            "{opening}"
        );
        assert!(!manual.contains("documents"));
        entry.lines[0].document_ref = Some("INV-1");
        assert_ne!(post_canonical("c1", "3", &entry), opening);
        let text = snapshot("draft", &entry, None);
        assert!(
            text.contains("\"document_ref\":\"INV-1\",\"document_date\":null,"),
            "{text}"
        );
    }

    #[test]
    fn an_opening_memo_names_its_cut_off() {
        assert_eq!(
            opening_memo((2026, 11, 30)),
            "Saldo awal per 30 November 2026"
        );
        assert_eq!(opening_memo((2027, 1, 1)), "Saldo awal per 1 Januari 2027");
    }

    #[test]
    fn the_snapshot_holds_everything_and_escapes_text() {
        let mut entry = stored("Biaya \"bank\"\n", "5");
        entry.lines[0].memo = "a\\b";
        let text = snapshot("draft", &entry, None);
        assert!(text.starts_with("{\"status\":\"draft\","));
        assert!(text.contains("\"memo\":\"Biaya \\\"bank\\\"\\u000a\""));
        assert!(text.contains("\"memo\":\"a\\\\b\""));
        assert!(text.contains("\"debit\":\"5\",\"credit\":\"0\""));
        assert!(text.contains("\"self_posted\":null,\"ledger_seq\":null"));
        assert!(text.contains("\"contact_id\":null"));
        let posted = snapshot(
            "posted",
            &entry,
            Some(&Posted {
                by: "u1",
                at: "2026-12-11T00:00:00.000Z",
                self_posted: true,
            }),
        );
        assert!(posted.contains("\"posted_by\":\"u1\""));
        assert!(posted.contains("\"self_posted\":true"));
    }
}
