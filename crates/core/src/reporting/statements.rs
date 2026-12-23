//! The SAK EMKM financial position and income statement, in two columns: the chosen months and the
//! same number of months before them. A figure that is missing is `None` with a reason, never zero.
//! Amounts are whole rupiah and carry the sign of their own section, so a normal balance is positive.

use super::{BAD_RANGE, Day, fiscal_year};
use crate::accounts::{Kind, STATEMENT_LINES};
use crate::journal::days_in_month;
use crate::ledger::Invalid;

/// The chosen months, then the same number of months just before them, each from its first day to its
/// last. `from` and `to` are (year, month).
pub fn columns(from: (i32, u32), to: (i32, u32)) -> Result<[(Day, Day); 2], Invalid> {
    let number = |(year, month): (i32, u32)| i64::from(year) * 12 + i64::from(month) - 1;
    let (first, last) = (number(from), number(to));
    if first > last {
        return Err(BAD_RANGE);
    }
    let month = |number: i64| {
        (
            number.div_euclid(12) as i32,
            number.rem_euclid(12) as u32 + 1,
        )
    };
    let column = |first: i64, last: i64| {
        let ((from_year, from_month), (to_year, to_month)) = (month(first), month(last));
        (
            (from_year, from_month, 1),
            (to_year, to_month, days_in_month(to_year, to_month)),
        )
    };
    let months = last - first + 1;
    Ok([column(first, last), column(first - months, first - 1)])
}

/// What decides whether a column of a statement can be shown.
#[derive(Debug, Clone, Copy)]
pub struct Books {
    /// The first day the company may use SAK EMKM.
    pub emkm_from: Day,
    /// The date of the active opening set. Figures up to it are one total.
    pub cut_off: Option<Day>,
    /// Whether that set has a revenue or expense line.
    pub set_has_result: bool,
    /// The earliest posted entry that is neither an opening set nor the reversal of one.
    pub first_entry: Option<Day>,
    pub fiscal_year_start_month: u32,
}

/// One column: `position` (at `to`) and `income` (`from` to `to`) are `None` when shown, otherwise the
/// reason they are not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Column {
    pub from: Day,
    pub to: Day,
    pub position: Option<&'static str>,
    pub income: Option<&'static str>,
    /// The income includes the opening total of the months up to the cut-off.
    pub opening_total: bool,
}

/// `from` is the first day of a month and `to` the last day of one.
pub fn column(books: &Books, (from, to): (Day, Day)) -> Column {
    let mut column = Column {
        from,
        to,
        position: None,
        income: None,
        opening_total: false,
    };
    let none = if from < books.emkm_from {
        Some("before_framework")
    } else {
        match books.cut_off {
            Some(cut_off) if to < cut_off => Some("before_cut_off"),
            Some(_) => None,
            None => books
                .first_entry
                .is_none_or(|first| to < first)
                .then_some("no_entries"),
        }
    };
    if none.is_some() {
        column.position = none;
        column.income = none;
    } else if let Some(cut_off) = books.cut_off.filter(|cut_off| from <= *cut_off) {
        // The set holds one total for its fiscal year up to the cut-off: it is income only of a range
        // that starts with that year. The month of the cut-off is never shown on its own.
        let start = books.fiscal_year_start_month;
        let year_start = (fiscal_year(cut_off, start), start, 1);
        if from == year_start && books.set_has_result && (to.0, to.1) > (from.0, from.1) {
            column.opening_total = true;
        } else {
            column.income = Some("opening_total_only");
        }
    }
    column
}

/// One account's debits minus credits in one column: up to its end (`all`), in the fiscal year of its
/// end up to there (`year`) and in its months (`range`).
#[derive(Debug, Clone, Copy, Default)]
pub struct Sums {
    pub all: i128,
    pub year: i128,
    pub range: i128,
}

#[derive(Debug, Clone, Copy)]
pub struct Account {
    pub kind: Kind,
    /// Its effective statement line.
    pub line: &'static str,
    pub sums: [Sums; 2],
}

/// One figure in both columns; `None` in a column that is not shown.
pub type Amounts = [Option<i128>; 2];

#[derive(Debug, PartialEq, Eq)]
pub struct Line {
    pub line: &'static str,
    pub amounts: Amounts,
    /// (index of the account given, its figures)
    pub accounts: Vec<(usize, Amounts)>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Position {
    pub lines: Vec<Line>,
    /// The result of the fiscal years before the column's, never posted anywhere (D-52).
    pub prior_earnings: Amounts,
    /// The `retained_earnings` line and `prior_earnings` together: screens add nothing up.
    pub retained_earnings: Amounts,
    pub current_earnings: Amounts,
    pub assets: Amounts,
    pub liabilities: Amounts,
    pub equity: Amounts,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Income {
    pub lines: Vec<Line>,
    pub revenue: Amounts,
    /// Without income tax.
    pub expenses: Amounts,
    pub before_tax: Amounts,
    pub income_tax: Amounts,
    pub profit: Amounts,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Statements {
    pub position: Position,
    pub income: Income,
}

/// Debit balances are positive in assets and expenses, credit balances in the other sections.
fn sign(kind: Kind) -> i128 {
    match kind {
        Kind::Asset | Kind::Expense => 1,
        Kind::Liability | Kind::Equity | Kind::Revenue => -1,
    }
}

fn result(kind: Kind) -> bool {
    matches!(kind, Kind::Revenue | Kind::Expense)
}

/// The lines of the kinds `takes`, in their fixed order. An account with no figure in either column,
/// and a line with no account, are left out.
fn lines(
    accounts: &[Account],
    shown: [bool; 2],
    takes: impl Fn(Kind) -> bool,
    figure: impl Fn(&Sums) -> i128,
) -> Vec<Line> {
    STATEMENT_LINES
        .iter()
        .filter(|(kind, _)| takes(*kind))
        .filter_map(|&(kind, line)| {
            let rows: Vec<(usize, Amounts)> = accounts
                .iter()
                .enumerate()
                .filter(|(_, account)| account.kind == kind && account.line == line)
                .filter_map(|(index, account)| {
                    let amounts: Amounts = std::array::from_fn(|at| {
                        shown[at].then(|| sign(kind) * figure(&account.sums[at]))
                    });
                    amounts
                        .iter()
                        .any(|amount| amount.is_some_and(|amount| amount != 0))
                        .then_some((index, amounts))
                })
                .collect();
            let amounts = std::array::from_fn(|at| {
                shown[at].then(|| rows.iter().filter_map(|r| r.1[at]).sum())
            });
            (!rows.is_empty()).then_some(Line {
                line,
                amounts,
                accounts: rows,
            })
        })
        .collect()
}

/// `None` when the figures do not tie: such statements are never shown.
pub fn statements(accounts: &[Account], columns: &[Column; 2]) -> Option<Statements> {
    // Every account is on exactly one line.
    let placed = accounts
        .iter()
        .all(|account| STATEMENT_LINES.contains(&(account.kind, account.line)));
    // Every journal balances inside one month, so each sum over all accounts is zero.
    let balanced = (0..2).all(|at| {
        let total = |figure: fn(&Sums) -> i128| {
            accounts
                .iter()
                .map(|account| figure(&account.sums[at]))
                .sum::<i128>()
        };
        total(|s| s.all) == 0 && total(|s| s.year) == 0 && total(|s| s.range) == 0
    });
    if !placed || !balanced {
        return None;
    }
    let at_position = columns.map(|column| column.position.is_none());
    let at_income = columns.map(|column| column.income.is_none());
    let position = lines(accounts, at_position, |kind| !result(kind), |s| s.all);
    let income = lines(accounts, at_income, result, |s| s.range);

    // A figure over the source accounts, not over the rows shown.
    let source =
        |shown: [bool; 2], takes: fn(Kind) -> bool, figure: fn(&Sums) -> i128| -> Amounts {
            std::array::from_fn(|at| {
                shown[at].then(|| {
                    accounts
                        .iter()
                        .filter(|account| takes(account.kind))
                        .map(|account| figure(&account.sums[at]))
                        .sum()
                })
            })
        };
    // The rows shown, of the lines `takes`.
    let rows = |shown: [bool; 2], lines: &[Line], takes: &dyn Fn(Kind, &str) -> bool| -> Amounts {
        std::array::from_fn(|at| {
            shown[at].then(|| {
                lines
                    .iter()
                    .filter(|line| {
                        STATEMENT_LINES
                            .iter()
                            .any(|&(kind, name)| name == line.line && takes(kind, name))
                    })
                    .filter_map(|line| line.amounts[at])
                    .sum()
            })
        })
    };
    let zip = |a: Amounts, b: Amounts, op: fn(i128, i128) -> i128| -> Amounts {
        std::array::from_fn(|at| a[at].zip(b[at]).map(|(a, b)| op(a, b)))
    };
    let negated = |amounts: Amounts| amounts.map(|amount| amount.map(|amount| -amount));

    let prior_earnings = negated(source(at_position, result, |s| s.all - s.year));
    let current_earnings = negated(source(at_position, result, |s| s.year));
    let retained_earnings = zip(
        rows(at_position, &position, &|_, line| {
            line == "retained_earnings"
        }),
        prior_earnings,
        |a, b| a + b,
    );
    let assets = rows(at_position, &position, &|kind, _| kind == Kind::Asset);
    let liabilities = rows(at_position, &position, &|kind, _| kind == Kind::Liability);
    let equity = zip(
        rows(at_position, &position, &|kind, _| kind == Kind::Equity),
        zip(prior_earnings, current_earnings, |a, b| a + b),
        |a, b| a + b,
    );
    let revenue = rows(at_income, &income, &|kind, _| kind == Kind::Revenue);
    let expenses = rows(at_income, &income, &|kind, line| {
        kind == Kind::Expense && line != "income_tax"
    });
    let income_tax = rows(at_income, &income, &|_, line| line == "income_tax");
    let before_tax = zip(revenue, expenses, |a, b| a - b);
    let profit = zip(before_tax, income_tax, |a, b| a - b);

    let ties = assets == zip(liabilities, equity, |a, b| a + b)
        && revenue == negated(source(at_income, |k| k == Kind::Revenue, |s| s.range))
        && profit == negated(source(at_income, result, |s| s.range));
    ties.then_some(Statements {
        position: Position {
            lines: position,
            prior_earnings,
            retained_earnings,
            current_earnings,
            assets,
            liabilities,
            equity,
        },
        income: Income {
            lines: income,
            revenue,
            expenses,
            before_tax,
            income_tax,
            profit,
        },
    })
}

#[cfg(test)]
#[path = "statements_tests.rs"]
mod tests;
