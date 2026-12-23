//! The trial balance, the general ledger and the statements under `/api/companies/:company`.
//!
//! Each request is one D1 call: the reads travel in the authorization batch, so the caller, the
//! figures and the accounts come from one snapshot. Money and ledger numbers are decimal strings, a
//! balance is debit minus credit, and sums are `i128`. `opening_cut_off` is the date of the active
//! opening set, or null: figures up to it are one opening total, not monthly activity.

pub(crate) mod notes;
mod statements;

use crate::books::{authorize, denied, limit, page, query, text_of, with_line};
use crate::http::{error, field};
use aequitas_core::access::{CompanyAction, Permission};
use aequitas_core::closing::parse_period;
use aequitas_core::journal as rules;
use aequitas_core::ledger::Invalid;
use aequitas_core::reporting::{
    AccountSums, Columns, Day, Sides, Through, before, date, fiscal_year_start, range, restarts,
    statements::columns as statement_columns, through, trial_balance,
};
use aequitas_core::routes::Resource;
use aequitas_store::batch::Stmt;
use aequitas_store::reporting::{self as store, Position};
use aequitas_store::{accounts, journal, ledger as settings};
use serde_json::{Value, json};
use worker::{D1Database, Request, Response, Result};

enum Report {
    TrialBalance {
        from: Day,
        to: Day,
    },
    Ledger {
        account: String,
        from: Day,
        to: Day,
        after: Option<Position>,
        limit: usize,
    },
    /// The chosen months and the comparative ones.
    Statements {
        ranges: [(Day, Day); 2],
    },
}

/// The query of a request, or the status and code it is refused with.
fn parse(req: &Request, resource: Resource) -> std::result::Result<Report, (u16, &'static str)> {
    let of = |name: &str| query(req, name).unwrap_or_default();
    let bad = (400, "invalid_request");
    if resource == Resource::Statements {
        let month = |name| parse_period(&of(name)).map_err(|_| bad);
        let ranges =
            statement_columns(month("from")?, month("to")?).map_err(|Invalid(code)| (422, code))?;
        return Ok(Report::Statements { ranges });
    }
    let (from, to) = range(&of("from"), &of("to")).map_err(|Invalid(code)| (422, code))?;
    if resource == Resource::TrialBalance {
        return Ok(Report::TrialBalance { from, to });
    }
    let account = query(req, "account").ok_or(bad)?;
    let cursor = ["after_date", "after_seq", "after_line"].map(|name| query(req, name));
    let after = match cursor {
        [None, None, None] => None,
        [Some(day), Some(seq), Some(line)] => {
            // A cursor outside the range would list lines that the range leaves out.
            let inside = rules::civil_date(&day).is_ok_and(|day| from <= day && day <= to);
            match (inside, rules::amount(&seq), rules::amount(&line)) {
                (true, Ok(ledger_seq), Ok(line_no)) => Some(Position {
                    entry_date: day,
                    ledger_seq,
                    line_no,
                }),
                _ => return Err(bad),
            }
        }
        _ => return Err(bad),
    };
    Ok(Report::Ledger {
        account,
        from,
        to,
        after,
        limit: limit(req),
    })
}

/// Where a ledger page starts: the point its opening balance is taken at, and the line it follows.
fn page_start(from: Day, after: Option<&Position>) -> (Through, Position) {
    let day = after.and_then(|at| rules::civil_date(&at.entry_date).ok());
    match (after, day) {
        (Some(at), Some((year, month, _))) => {
            let first = (year, month, 1);
            let point = Through {
                ym: before(first).ym,
                days: Some((date(first), at.entry_date.clone())),
            };
            (point, at.clone())
        }
        _ => {
            let start = Position {
                entry_date: date(from),
                ledger_seq: 0,
                line_no: 0,
            };
            (before(from), start)
        }
    }
}

impl Report {
    fn reads(&self, company_id: &str) -> Vec<Stmt> {
        match self {
            Report::TrialBalance { from, to } => vec![
                settings::get(company_id),
                journal::active_opening(company_id),
                store::trial_balance(company_id, *to, &before(*from), &through(*to)),
            ],
            Report::Ledger {
                account,
                from,
                to,
                after,
                limit,
            } => {
                let (opening, start) = page_start(*from, after.as_ref());
                vec![
                    settings::get(company_id),
                    journal::active_opening(company_id),
                    accounts::get(company_id, account),
                    store::posted_seq(company_id),
                    store::account_balance(company_id, account, *to, &opening, after.as_ref()),
                    store::account_balance(company_id, account, *to, &through(*to), None),
                    store::ledger_lines(company_id, account, &date(*to), &start, *limit),
                ]
            }
            Report::Statements { ranges } => vec![
                settings::get(company_id),
                journal::statement_books(company_id),
                store::statements(company_id, *ranges),
            ],
        }
    }
}

pub(crate) async fn handle(
    req: &Request,
    db: &D1Database,
    company_id: &str,
    resource: Resource,
) -> Result<Response> {
    let report = parse(req, resource);
    let reads = report
        .as_ref()
        .map_or_else(|_| Vec::new(), |report| report.reads(company_id));
    let sets = match authorize(
        req,
        db,
        company_id,
        Permission::BooksRead,
        CompanyAction::BooksRead,
        reads,
    )
    .await?
    {
        Ok((_, sets)) => sets,
        Err(reason) => return denied(reason),
    };
    let report = match report {
        Ok(report) => report,
        Err((status, code)) => return error(status, code),
    };
    let mut sets = sets.into_iter();
    let mut next_set = || sets.next().unwrap_or_default();
    let settings_row = next_set().pop().unwrap_or_default();
    let Some(start_month) = settings_row
        .get("fiscal_year_start_month")
        .and_then(Value::as_u64)
        .and_then(|month| u32::try_from(month).ok())
    else {
        return broken(company_id, "no ledger settings");
    };
    // The statements read their own books row; the other reports, the active opening set.
    let books_row = next_set().pop();
    let cut_off = books_row.as_ref().and_then(|row| field(row, "entry_date"));
    match report {
        Report::Statements { ranges } => statements::respond(
            company_id,
            ranges,
            &settings_row,
            start_month,
            books_row,
            next_set(),
        ),
        Report::TrialBalance { from, to } => {
            let year_start = match fiscal_year_start(from, to, start_month) {
                Ok(start) => start,
                Err(Invalid(code)) => return error(422, code),
            };
            trial_balance_response(company_id, (from, to), year_start, cut_off, next_set())
        }
        Report::Ledger {
            from, to, limit, ..
        } => {
            let year_start = match fiscal_year_start(from, to, start_month) {
                Ok(start) => start,
                Err(Invalid(code)) => return error(422, code),
            };
            let Some(account) = next_set().pop() else {
                return error(404, "not_found");
            };
            let posted_seq = next_set().pop();
            let result = restarts(&text_of(&account, "kind"));
            let balance = |rows: Vec<Value>| {
                let row = rows.first()?;
                let (debit, credit) = if result {
                    ("year_debit", "year_credit")
                } else {
                    ("debit", "credit")
                };
                Some(sum(row, debit)? - sum(row, credit)?)
            };
            let (Some(posted_seq), Some(opening), Some(closing)) =
                (posted_seq, balance(next_set()), balance(next_set()))
            else {
                return broken(company_id, "a ledger figure is missing");
            };
            let (rows, more) = page(next_set(), limit);
            let mut running = opening;
            let mut items = Vec::with_capacity(rows.len());
            for mut row in rows {
                let (Some(debit), Some(credit)) = (sum(&row, "debit"), sum(&row, "credit")) else {
                    return broken(company_id, "a ledger line has no amount");
                };
                running += debit - credit;
                row["balance"] = json!(running.to_string());
                row["number"] = json!(rules::number(&text_of(&row, "ledger_seq")));
                items.push(row);
            }
            let next = items.last().filter(|_| more).map(|row| {
                json!({
                    "after_date": row["entry_date"],
                    "after_seq": row["ledger_seq"],
                    "after_line": row["line_no"],
                })
            });
            Response::from_json(&json!({
                "account": with_line(account),
                "from": date(from),
                "to": date(to),
                "fiscal_year_start": year_start,
                "opening_cut_off": cut_off,
                "opening": opening.to_string(),
                "closing": closing.to_string(),
                "posted_seq": field(&posted_seq, "posted_seq"),
                "items": items,
                "next": next,
            }))
        }
    }
}

/// Figures that cannot be trusted are never shown: the reason goes to the private log only.
fn broken(company_id: &str, reason: &str) -> Result<Response> {
    worker::console_log!("report refused for company {company_id}: {reason}");
    error(500, "server_error")
}

fn sum(row: &Value, name: &str) -> Option<i128> {
    field(row, name)?.parse().ok()
}

fn sides(sides: Sides) -> Value {
    json!({ "debit": sides.debit.to_string(), "credit": sides.credit.to_string() })
}

fn columns(columns: Columns) -> Value {
    json!({
        "opening": sides(columns.opening),
        "movement": sides(columns.movement),
        "closing": sides(columns.closing),
    })
}

fn account_sums(row: &Value) -> Option<AccountSums> {
    let pair = |debit, credit| {
        Some(Sides {
            debit: sum(row, debit)?,
            credit: sum(row, credit)?,
        })
    };
    Some(AccountSums {
        restarts: restarts(&field(row, "kind")?),
        earlier: pair("earlier_debit", "earlier_credit")?,
        opening: pair("opening_debit", "opening_credit")?,
        closing: pair("closing_debit", "closing_credit")?,
    })
}

fn trial_balance_response(
    company_id: &str,
    (from, to): (Day, Day),
    year_start: String,
    cut_off: Option<String>,
    accounts: Vec<Value>,
) -> Result<Response> {
    let Some(sums) = accounts
        .iter()
        .map(account_sums)
        .collect::<Option<Vec<_>>>()
    else {
        return broken(company_id, "an account figure is missing");
    };
    let Some(balance) = trial_balance(&sums) else {
        return broken(company_id, "the trial balance does not tie");
    };
    let rows: Vec<Value> = accounts
        .into_iter()
        .zip(balance.rows)
        .filter_map(|(account, figures)| {
            let mut row = columns(figures?);
            for name in [
                "account_id",
                "code",
                "name",
                "kind",
                "control_subledger",
                "status",
            ] {
                row[name] = account[name].clone();
            }
            Some(row)
        })
        .collect();
    Response::from_json(&json!({
        "from": date(from),
        "to": date(to),
        "fiscal_year_start": year_start,
        "opening_cut_off": cut_off,
        "rows": rows,
        "prior_earnings": balance.prior_earnings.map(sides),
        "totals": columns(balance.totals),
    }))
}
