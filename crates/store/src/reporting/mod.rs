//! Persistence adapters for financial reporting (`reporting`): the reads of the trial balance, the
//! general ledger and the SAK EMKM statements. Whole months come from `account_month_totals`, a partly covered month from its
//! posted lines, so no report reads every line ever posted. Sums leave the database as decimal text.

pub mod notes;

use crate::batch::{Param, Stmt, stmt};
use crate::journal::Binder;
use aequitas_core::reporting::{Day, Through};

pub const MIGRATION_SQL: &str = include_str!("../../migrations/0009_account_month_totals.sql");
pub const STATEMENTS_MIGRATION_SQL: &str =
    include_str!("../../migrations/0011_emkm_statements.sql");

/// The CTE `fy`: the first month (year * 100 + month) of the fiscal year that holds `to`.
fn fiscal_year(b: &mut Binder, c: &str, (year, month, _): Day) -> String {
    let (year, month) = (b.bind(i64::from(year)), b.bind(i64::from(month)));
    format!(
        "fy AS (SELECT (CASE WHEN {month} >= fiscal_year_start_month THEN {year} ELSE {year} - 1 END) * 100
           + fiscal_year_start_month AS ym FROM ledger_settings WHERE company_id = {c})"
    )
}

/// The ledger number of a cursor, as decimal text with no `CAST`: the column's affinity reads it
/// exactly, and SQLite uses a row value on the whole date index only for a bare parameter.
fn seq(b: &mut Binder, value: i64) -> String {
    b.bind(value.to_string())
}

/// One account's lines are sought by account: by the primary key, every line of every journal in
/// the range would be read.
const ACCOUNT_LINES: &str = "journal_lines l INDEXED BY journal_lines_by_account";

/// Posted lines `l` of the entries `e` dated from `first` to `last`, read through the date index.
/// `lines` names `journal_lines` and, for one account, its index.
fn posted(b: &mut Binder, c: &str, (first, last): &(String, String), lines: &str) -> String {
    let (first, last) = (b.bind(first.as_str()), b.bind(last.as_str()));
    format!(
        "FROM journal_entries e INDEXED BY journal_entries_posted_by_date CROSS JOIN {lines}
         WHERE e.company_id = {c} AND e.status = 'posted' AND e.entry_date BETWEEN {first} AND {last}
           AND l.company_id = e.company_id AND l.journal_entry_id = e.id"
    )
}

/// `CAST(sum ... AS TEXT)` of one side, over the rows that `filter` takes.
fn total(column: &str, filter: &str, name: &str) -> String {
    format!("CAST(COALESCE(sum({column}) FILTER (WHERE {filter}), 0) AS TEXT) AS {name}")
}

/// Every account of the company in code order, with its debits and credits before the fiscal year of
/// `to` (`earlier_*`), from there to `opening` (`opening_*`) and to `closing` (`closing_*`).
pub fn trial_balance(company_id: &str, to: Day, opening: &Through, closing: &Through) -> Stmt {
    let mut b = Binder::new();
    let c = b.bind(company_id);
    let fy = fiscal_year(&mut b, &c, to);
    let (open_ym, close_ym) = (b.bind(opening.ym), b.bind(closing.ym));
    let mut moves = vec![format!(
        "SELECT t.account_id, t.ym <= {open_ym}, 1, t.ym < fy.ym, t.debit_idr, t.credit_idr
         FROM fy CROSS JOIN account_month_totals t WHERE t.company_id = {c} AND t.ym <= {close_ym}"
    )];
    // The days of a partial month are in the fiscal year of the range, so never `earlier`.
    for (days, flags) in [(&opening.days, "1, 0, 0"), (&closing.days, "0, 1, 0")] {
        if let Some(days) = days {
            let from = posted(&mut b, &c, days, "journal_lines l");
            moves.push(format!(
                "SELECT l.account_id, {flags}, l.debit_idr, l.credit_idr {from}"
            ));
        }
    }
    let sums = [
        total("m.debit", "m.earlier", "earlier_debit"),
        total("m.credit", "m.earlier", "earlier_credit"),
        total("m.debit", "m.opens AND NOT m.earlier", "opening_debit"),
        total("m.credit", "m.opens AND NOT m.earlier", "opening_credit"),
        total("m.debit", "m.closes AND NOT m.earlier", "closing_debit"),
        total("m.credit", "m.closes AND NOT m.earlier", "closing_credit"),
    ]
    .join(",\n  ");
    let moves = moves.join("\n  UNION ALL ");
    b.finish(format!(
        "WITH {fy},
         moves (account_id, opens, closes, earlier, debit, credit) AS (
           {moves})
         SELECT a.id AS account_id, a.code AS code, a.name_id AS name, a.kind AS kind,
           a.control_subledger AS control_subledger, a.status AS status,
           {sums}
         FROM accounts a LEFT JOIN moves m ON m.account_id = a.id
         WHERE a.company_id = {c}
         GROUP BY a.code ORDER BY a.code"
    ))
}

/// Every account of the company in code order, with debits minus credits for each of the two columns
/// of the statements: through its last month (`all_*`), from the fiscal year of that month (`year_*`)
/// and in its months (`range_*`). The columns are whole months, so only the month totals are read.
/// The first column ends no earlier than the second.
pub fn statements(company_id: &str, columns: [(Day, Day); 2]) -> Stmt {
    let mut b = Binder::new();
    let c = b.bind(company_id);
    let mut year_starts = Vec::new();
    let mut sums = Vec::new();
    let mut through = Vec::new();
    for (at, ((from_year, from_month, _), (to_year, to_month, _))) in
        columns.into_iter().enumerate()
    {
        let (year, month) = (b.bind(i64::from(to_year)), b.bind(i64::from(to_month)));
        year_starts.push(format!(
            "(CASE WHEN {month} >= fiscal_year_start_month THEN {year} ELSE {year} - 1 END) * 100
               + fiscal_year_start_month AS y{at}"
        ));
        let from = b.bind(i64::from(from_year) * 100 + i64::from(from_month));
        let to = b.bind(i64::from(to_year) * 100 + i64::from(to_month));
        for (name, filter) in [
            ("all", format!("t.ym <= {to}")),
            ("year", format!("t.ym >= fy.y{at} AND t.ym <= {to}")),
            ("range", format!("t.ym >= {from} AND t.ym <= {to}")),
        ] {
            sums.push(total(
                "t.debit_idr - t.credit_idr",
                &filter,
                &format!("{name}_{at}"),
            ));
        }
        through.push(to);
    }
    let (year_starts, sums, last) = (year_starts.join(", "), sums.join(",\n  "), &through[0]);
    b.finish(format!(
        "WITH fy AS (SELECT {year_starts} FROM ledger_settings WHERE company_id = {c})
         SELECT a.id AS account_id, a.code AS code, a.name_id AS name, a.kind AS kind,
           a.control_subledger AS control_subledger, a.status AS status,
           a.statement_line AS statement_line,
           {sums}
         FROM fy CROSS JOIN accounts a
         LEFT JOIN account_month_totals t
           ON t.company_id = a.company_id AND t.account_id = a.id AND t.ym <= {last}
         WHERE a.company_id = {c}
         GROUP BY a.code ORDER BY a.code"
    ))
}

/// A position in an account's ledger: the order is (entry date, ledger number, line number).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Position {
    pub entry_date: String,
    pub ledger_seq: i64,
    pub line_no: i64,
}

/// One account's debits and credits through a point: all of them (`debit`, `credit`) and those of the
/// fiscal year of `to` (`year_debit`, `year_credit`). With `cursor`, the days of the partial month
/// stop at that line, which is on their last day.
pub fn account_balance(
    company_id: &str,
    account_id: &str,
    to: Day,
    through: &Through,
    cursor: Option<&Position>,
) -> Stmt {
    let mut b = Binder::new();
    let (c, a) = (b.bind(company_id), b.bind(account_id));
    let fy = fiscal_year(&mut b, &c, to);
    let ym = b.bind(through.ym);
    let mut moves = format!(
        "SELECT t.ym >= fy.ym, t.debit_idr, t.credit_idr
         FROM fy CROSS JOIN account_month_totals t
         WHERE t.company_id = {c} AND t.account_id = {a} AND t.ym <= {ym}"
    );
    if let Some(days) = &through.days {
        let from = posted(&mut b, &c, days, ACCOUNT_LINES);
        moves.push_str(&format!(
            " UNION ALL SELECT 1, l.debit_idr, l.credit_idr {from} AND l.account_id = {a}"
        ));
        if let Some(at) = cursor {
            let (date, seq, line) = (
                b.bind(at.entry_date.as_str()),
                seq(&mut b, at.ledger_seq),
                b.dec(at.line_no),
            );
            moves.push_str(&format!(
                " AND (e.entry_date, e.ledger_seq) <= ({date}, {seq})
                  AND ((e.entry_date, e.ledger_seq) < ({date}, {seq}) OR l.line_no <= {line})"
            ));
        }
    }
    let sums = [
        total("debit", "1", "debit"),
        total("credit", "1", "credit"),
        total("debit", "this_year", "year_debit"),
        total("credit", "this_year", "year_credit"),
    ]
    .join(", ");
    b.finish(format!(
        "WITH {fy}, moves (this_year, debit, credit) AS ({moves}) SELECT {sums} FROM moves"
    ))
}

/// The posted lines of one account after `after` and dated up to `to`, `limit + 1` of them.
pub fn ledger_lines(
    company_id: &str,
    account_id: &str,
    to: &str,
    after: &Position,
    limit: usize,
) -> Stmt {
    let mut b = Binder::new();
    let (c, a, to) = (b.bind(company_id), b.bind(account_id), b.bind(to));
    let (date, seq, line) = (
        b.bind(after.entry_date.as_str()),
        seq(&mut b, after.ledger_seq),
        b.dec(after.line_no),
    );
    let limit = b.bind(Param::Int(limit as i64 + 1));
    b.finish(format!(
        "SELECT e.id AS entry_id, e.entry_date AS entry_date, CAST(e.ledger_seq AS TEXT) AS ledger_seq,
           e.memo AS memo, e.source_type AS source_type, l.line_no AS line_no,
           l.memo AS line_memo, l.contact_name_snapshot AS contact_name,
           CAST(l.debit_idr AS TEXT) AS debit, CAST(l.credit_idr AS TEXT) AS credit
         FROM journal_entries e INDEXED BY journal_entries_posted_by_date CROSS JOIN {ACCOUNT_LINES}
         WHERE e.company_id = {c} AND e.status = 'posted' AND e.entry_date <= {to}
           AND (e.entry_date, e.ledger_seq) >= ({date}, {seq})
           AND l.company_id = e.company_id AND l.account_id = {a} AND l.journal_entry_id = e.id
           AND ((e.entry_date, e.ledger_seq) > ({date}, {seq}) OR l.line_no > {line})
         ORDER BY e.entry_date, e.ledger_seq, l.line_no LIMIT {limit}"
    ))
}

/// The number of the company's newest posted journal. A ledger page carries it, so a reader can tell
/// that something was posted between two pages.
pub fn posted_seq(company_id: &str) -> Stmt {
    stmt(
        "SELECT CAST(last_seq AS TEXT) AS posted_seq FROM ledger_counters WHERE company_id = ?1",
        vec![company_id.into()],
    )
}
