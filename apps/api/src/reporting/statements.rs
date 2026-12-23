//! `GET statements?from=YYYY-MM&to=YYYY-MM`: the SAK EMKM financial position and income statement of
//! the chosen months and of the same number of months before them. A column that cannot be shown has
//! `null` figures and names why; books that do not tie give no figures at all.

use super::{broken, sum};
use crate::http::{error, field};
use aequitas_core::accounts::{Control, Kind, effective_line};
use aequitas_core::journal::civil_date;
use aequitas_core::ledger::Invalid;
use aequitas_core::reporting::statements::{
    Account, Amounts, Books, Line, Sums, column, statements,
};
use aequitas_core::reporting::{Day, date, fiscal_year_start};
use serde_json::{Value, json};
use worker::{Response, Result};

fn account(row: &Value) -> Option<Account> {
    let kind = Kind::parse(&field(row, "kind")?)?;
    let control = Control::parse(&field(row, "control_subledger")?)?;
    let stored = field(row, "statement_line");
    let sums = |at: usize| {
        Some(Sums {
            all: sum(row, &format!("all_{at}"))?,
            year: sum(row, &format!("year_{at}"))?,
            range: sum(row, &format!("range_{at}"))?,
        })
    };
    Some(Account {
        kind,
        line: effective_line(stored.as_deref(), &field(row, "account_id")?, kind, control)?,
        sums: [sums(0)?, sums(1)?],
    })
}

/// The books row of `journal::statement_books`. `None` when a date in it cannot be read.
fn books(row: &Value, emkm_from: Day, start_month: u32) -> Option<Books> {
    let day = |name| match field(row, name) {
        Some(raw) => civil_date(&raw).ok().map(Some),
        None => Some(None),
    };
    Some(Books {
        emkm_from,
        cut_off: day("cut_off")?,
        set_has_result: row.get("set_has_result")?.as_u64()? == 1,
        first_entry: day("first_entry")?,
        fiscal_year_start_month: start_month,
    })
}

fn amounts(amounts: Amounts) -> Value {
    json!(amounts.map(|amount| amount.map(|amount| amount.to_string())))
}

fn lines(lines: &[Line], accounts: &[Value]) -> Vec<Value> {
    lines
        .iter()
        .map(|line| {
            let rows: Vec<Value> = line
                .accounts
                .iter()
                .map(|(at, figures)| {
                    let account = &accounts[*at];
                    json!({
                        "account_id": account["account_id"],
                        "code": account["code"],
                        "name": account["name"],
                        "status": account["status"],
                        "amounts": amounts(*figures),
                    })
                })
                .collect();
            json!({ "line": line.line, "amounts": amounts(line.amounts), "accounts": rows })
        })
        .collect()
}

/// `ranges` are the chosen and the comparative months, `settings` the ledger settings row.
pub(super) fn respond(
    company_id: &str,
    ranges: [(Day, Day); 2],
    settings: &Value,
    start_month: u32,
    books_row: Option<Value>,
    rows: Vec<Value>,
) -> Result<Response> {
    let [(from, to), _] = ranges;
    let year_start = match fiscal_year_start(from, to, start_month) {
        Ok(start) => start,
        Err(Invalid(code)) => return error(422, code),
    };
    let Some(recorded) = field(settings, "emkm_from") else {
        return error(409, "framework_not_recorded");
    };
    let Ok(emkm_from) = civil_date(&recorded) else {
        return broken(company_id, "the SAK EMKM date cannot be read");
    };
    if from < emkm_from {
        return error(409, "framework_not_effective");
    }
    let Some(books) = books_row
        .as_ref()
        .and_then(|row| books(row, emkm_from, start_month))
    else {
        return broken(company_id, "the books row cannot be read");
    };
    let Some(accounts) = rows.iter().map(account).collect::<Option<Vec<_>>>() else {
        return broken(company_id, "an account figure or statement line is missing");
    };
    let columns = ranges.map(|range| column(&books, range));
    let Some(result) = statements(&accounts, &columns) else {
        return broken(company_id, "the statements do not tie");
    };
    let columns: Vec<Value> = columns
        .iter()
        .map(|column| {
            json!({
                "from": date(column.from),
                "to": date(column.to),
                "position": column.position.unwrap_or("ok"),
                "income": column.income.unwrap_or("ok"),
                "opening_total": column.opening_total,
            })
        })
        .collect();
    let (position, income) = (result.position, result.income);
    Response::from_json(&json!({
        "emkm_from": recorded,
        "fiscal_year_start": year_start,
        "opening_cut_off": books.cut_off.map(date),
        "columns": columns,
        "position": {
            "lines": lines(&position.lines, &rows),
            "prior_earnings": amounts(position.prior_earnings),
            "retained_earnings": amounts(position.retained_earnings),
            "current_earnings": amounts(position.current_earnings),
            "assets": amounts(position.assets),
            "liabilities": amounts(position.liabilities),
            "equity": amounts(position.equity),
        },
        "income": {
            "lines": lines(&income.lines, &rows),
            "revenue": amounts(income.revenue),
            "expenses": amounts(income.expenses),
            "before_tax": amounts(income.before_tax),
            "income_tax": amounts(income.income_tax),
            "profit": amounts(income.profit),
        },
    }))
}
