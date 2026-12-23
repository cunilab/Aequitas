//! Pure domain rules for financial reporting (`reporting` / Veritas): the trial balance and the date
//! rules it shares with the general ledger. Amounts are whole rupiah. A sum is an `i128`, so no total
//! of `i64` amounts can overflow.

pub mod notes;
pub mod statements;

use crate::accounts::Kind;
use crate::journal::{civil_date, days_in_month};
use crate::ledger::Invalid;

const BAD_RANGE: Invalid = Invalid("invalid_range");

/// A day, as (year, month, day).
pub type Day = (i32, u32, u32);

/// Two real dates, `from <= to`.
pub fn range(from: &str, to: &str) -> Result<(Day, Day), Invalid> {
    let from = civil_date(from).map_err(|_| BAD_RANGE)?;
    let to = civil_date(to).map_err(|_| BAD_RANGE)?;
    if from > to {
        return Err(BAD_RANGE);
    }
    Ok((from, to))
}

/// The year in which the fiscal year of (`year`, `month`) began, for one starting in `start_month`.
fn fiscal_year((year, month, _): Day, start_month: u32) -> i32 {
    if month >= start_month { year } else { year - 1 }
}

/// A report covers one fiscal year at most, so income and expense have one meaning and the largest
/// read is a year. Returns the first day of that year.
pub fn fiscal_year_start(from: Day, to: Day, start_month: u32) -> Result<String, Invalid> {
    let year = fiscal_year(to, start_month);
    if fiscal_year(from, start_month) != year {
        return Err(BAD_RANGE);
    }
    Ok(date((year, start_month, 1)))
}

pub fn date((year, month, day): Day) -> String {
    format!("{year:04}-{month:02}-{day:02}")
}

/// Everything up to a point: the whole months through `ym` (year * 100 + month), then the days of
/// the next month from its first to `days.1`, when that month is only partly covered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Through {
    pub ym: i64,
    pub days: Option<(String, String)>,
}

fn month_number(year: i32, month: u32) -> i64 {
    i64::from(year) * 100 + i64::from(month)
}

fn month_before(year: i32, month: u32) -> i64 {
    if month == 1 {
        month_number(year - 1, 12)
    } else {
        month_number(year, month - 1)
    }
}

/// Everything up to and including `day`.
pub fn through((year, month, day): Day) -> Through {
    if day == days_in_month(year, month) {
        Through {
            ym: month_number(year, month),
            days: None,
        }
    } else {
        Through {
            ym: month_before(year, month),
            days: Some((date((year, month, 1)), date((year, month, day)))),
        }
    }
}

/// Everything before `day`.
pub fn before((year, month, day): Day) -> Through {
    if day == 1 {
        Through {
            ym: month_before(year, month),
            days: None,
        }
    } else {
        through((year, month, day - 1))
    }
}

/// Revenue and expense restart at zero every fiscal year. The other kinds keep their balance.
pub fn restarts(kind: &str) -> bool {
    matches!(Kind::parse(kind), Some(Kind::Revenue | Kind::Expense))
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Sides {
    pub debit: i128,
    pub credit: i128,
}

impl Sides {
    fn plus(self, other: Sides) -> Sides {
        Sides {
            debit: self.debit + other.debit,
            credit: self.credit + other.credit,
        }
    }

    /// Debit minus credit, on the one side it falls on.
    fn net(self) -> Sides {
        let balance = self.debit - self.credit;
        Sides {
            debit: balance.max(0),
            credit: (-balance).max(0),
        }
    }
}

/// One account's posted debits and credits: before the fiscal year, then from its first day to the
/// day before the range, and to the last day of the range.
#[derive(Debug, Clone, Copy, Default)]
pub struct AccountSums {
    pub restarts: bool,
    pub earlier: Sides,
    pub opening: Sides,
    pub closing: Sides,
}

/// `opening` and `closing` are one net figure each. `movement` keeps both gross sides.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Columns {
    pub opening: Sides,
    pub movement: Sides,
    pub closing: Sides,
}

#[derive(Debug, PartialEq, Eq)]
pub struct TrialBalance {
    /// One entry for each account given, in order. `None` for an account with nothing to show.
    pub rows: Vec<Option<Columns>>,
    /// Profit or loss of the fiscal years before this one, never posted anywhere: a profit is a
    /// credit, a loss a debit. `None` when it is zero.
    pub prior_earnings: Option<Sides>,
    pub totals: Columns,
}

/// `None` when a pair of totals does not tie: such figures are never shown.
pub fn trial_balance(accounts: &[AccountSums]) -> Option<TrialBalance> {
    let mut earlier_result = Sides::default();
    let mut totals = Columns::default();
    let mut rows = Vec::with_capacity(accounts.len());
    for account in accounts {
        let (opening, closing) = if account.restarts {
            earlier_result = earlier_result.plus(account.earlier);
            (account.opening, account.closing)
        } else {
            (
                account.earlier.plus(account.opening),
                account.earlier.plus(account.closing),
            )
        };
        let row = Columns {
            opening: opening.net(),
            movement: Sides {
                debit: closing.debit - opening.debit,
                credit: closing.credit - opening.credit,
            },
            closing: closing.net(),
        };
        totals = Columns {
            opening: totals.opening.plus(row.opening),
            movement: totals.movement.plus(row.movement),
            closing: totals.closing.plus(row.closing),
        };
        rows.push((row != Columns::default()).then_some(row));
    }
    let prior = earlier_result.net();
    totals.opening = totals.opening.plus(prior);
    totals.closing = totals.closing.plus(prior);
    let ties = [totals.opening, totals.movement, totals.closing]
        .iter()
        .all(|pair| pair.debit == pair.credit);
    ties.then(|| TrialBalance {
        rows,
        prior_earnings: (prior != Sides::default()).then_some(prior),
        totals,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sides(debit: i128, credit: i128) -> Sides {
        Sides { debit, credit }
    }

    fn days(first: &str, last: &str) -> Option<(String, String)> {
        Some((first.to_string(), last.to_string()))
    }

    #[test]
    fn a_point_is_whole_months_and_the_days_of_a_partial_one() {
        let at = |ym, days| Through { ym, days };
        assert_eq!(through((2026, 12, 31)), at(202612, None));
        assert_eq!(
            through((2026, 12, 10)),
            at(202611, days("2026-12-01", "2026-12-10"))
        );
        assert_eq!(
            through((2027, 1, 30)),
            at(202612, days("2027-01-01", "2027-01-30"))
        );
        assert_eq!(through((2027, 2, 28)), at(202702, None));
        assert_eq!(
            through((2028, 2, 28)),
            at(202801, days("2028-02-01", "2028-02-28"))
        );
        assert_eq!(through((2028, 2, 29)), at(202802, None));
        assert_eq!(before((2027, 1, 1)), at(202612, None));
        assert_eq!(before((2028, 3, 1)), at(202802, None));
        assert_eq!(
            before((2026, 12, 2)),
            at(202611, days("2026-12-01", "2026-12-01"))
        );
        assert_eq!(
            before((2028, 2, 29)),
            at(202801, days("2028-02-01", "2028-02-28"))
        );
        assert_eq!(before((2000, 1, 1)), at(199912, None));
    }

    #[test]
    fn a_range_is_two_real_dates_in_order_within_one_fiscal_year() {
        assert!(range("2026-12-01", "2026-12-01").is_ok());
        for (from, to) in [
            ("2026-12-02", "2026-12-01"),
            ("2027-02-29", "2027-03-01"),
            ("2026-12-1", "2026-12-31"),
            ("", "2026-12-31"),
            ("2026-12-01", ""),
        ] {
            assert_eq!(range(from, to), Err(BAD_RANGE), "{from} {to}");
        }
        let within = |from, to, start| {
            let (from, to) = range(from, to).unwrap();
            fiscal_year_start(from, to, start)
        };
        assert_eq!(
            within("2026-01-01", "2026-12-31", 1),
            Ok("2026-01-01".into())
        );
        assert_eq!(within("2026-12-31", "2027-01-01", 1), Err(BAD_RANGE));
        assert_eq!(
            within("2026-04-01", "2027-03-31", 4),
            Ok("2026-04-01".into())
        );
        assert_eq!(
            within("2027-01-15", "2027-02-15", 4),
            Ok("2026-04-01".into())
        );
        assert_eq!(within("2027-03-31", "2027-04-01", 4), Err(BAD_RANGE));
    }

    #[test]
    fn only_revenue_and_expense_restart() {
        for kind in ["revenue", "expense"] {
            assert!(restarts(kind), "{kind}");
        }
        for kind in ["asset", "liability", "equity"] {
            assert!(!restarts(kind), "{kind}");
        }
    }

    fn account(restarts: bool, earlier: Sides, opening: Sides, closing: Sides) -> AccountSums {
        AccountSums {
            restarts,
            earlier,
            opening,
            closing,
        }
    }

    #[test]
    fn totals_tie_with_the_earlier_result_on_its_own_row() {
        let none = Sides::default();
        // Cash 100 earned last year, 10 spent this year, 4 more in the range.
        let cash = account(false, sides(100, 0), sides(0, 10), sides(0, 14));
        let sales = account(true, sides(0, 100), none, none);
        let costs = account(true, none, sides(10, 0), sides(14, 0));
        let unused = account(false, sides(5, 5), none, none);
        let result = trial_balance(&[cash, sales, costs, unused]).unwrap();
        assert_eq!(result.prior_earnings, Some(sides(0, 100)));
        assert_eq!(
            result.rows[0],
            Some(Columns {
                opening: sides(90, 0),
                movement: sides(0, 4),
                closing: sides(86, 0),
            })
        );
        assert_eq!(
            result.rows[1], None,
            "last year's revenue is not this year's"
        );
        assert_eq!(result.rows[3], None);
        assert_eq!(result.totals.opening, sides(100, 100));
        assert_eq!(result.totals.movement, sides(4, 4));
        assert_eq!(result.totals.closing, sides(100, 100));
    }

    #[test]
    fn an_earlier_loss_is_a_debit() {
        let none = Sides::default();
        let cash = account(false, sides(0, 30), none, none);
        let costs = account(true, sides(30, 0), none, none);
        let result = trial_balance(&[cash, costs]).unwrap();
        assert_eq!(result.prior_earnings, Some(sides(30, 0)));
        assert_eq!(result.totals.closing, sides(30, 30));
    }

    #[test]
    fn sums_beyond_i64_tie_exactly() {
        let big = i128::from(i64::MAX);
        let none = Sides::default();
        let debit = account(false, none, none, sides(big, 0));
        let credit = account(false, none, none, sides(0, big));
        let result = trial_balance(&[debit, debit, credit, credit]).unwrap();
        assert_eq!(result.totals.closing, sides(2 * big, 2 * big));
    }

    #[test]
    fn untied_totals_are_refused() {
        let none = Sides::default();
        // Opening, movement and closing each fail on their own.
        for bad in [
            account(false, sides(1, 0), none, none),
            account(false, none, sides(1, 0), sides(1, 0)),
            account(false, none, none, sides(1, 0)),
            account(true, sides(1, 0), none, none),
        ] {
            assert_eq!(trial_balance(&[bad]), None, "{bad:?}");
        }
        // Net figures that tie while the gross movement does not.
        let gross = account(false, none, none, sides(5, 0));
        let other = account(false, none, sides(5, 0), sides(5, 10));
        assert_eq!(trial_balance(&[gross, other]), None);
    }
}
