//! Tests for migration 0009 and the report reads: the month totals against a plain sum of the posted
//! lines, the backfill, the trial balance, the ledger pages and the query plans.

use crate::batch::{Actor, Stmt};
use crate::closing::{self, Ids};
use crate::journal_tests::{
    World, act, lines_json, make_draft, post, reverse, roles, sql, version_of, world, world_on,
};
use crate::reporting::{self, Position};
use crate::testkit::{batch, count, open_before_reporting, query, text};
use aequitas_core::access::Permission;
use aequitas_core::reporting::{
    AccountSums, Sides, Through, TrialBalance, before, range, restarts, through, trial_balance,
};
use rusqlite::Connection;

/// (account, debit, credit)
pub(crate) type Line<'a> = (&'a str, &'a str, &'a str);

pub(crate) fn save(w: &World, id: &str, date: &str, lines: &[Line]) -> i64 {
    let rows: Vec<_> = lines.iter().map(|(a, d, c)| (*a, None, *d, *c)).collect();
    let json = lines_json(&w.db, &rows);
    make_draft(w, id, date, &json, rows.len() as i64).expect(id);
    version_of(&w.db, "journal_entries", "co1", id)
}

pub(crate) fn record(w: &World, id: &str, date: &str, lines: &[Line]) {
    let version = save(w, id, date, lines);
    post(w, id, version).expect(id);
}

pub(crate) fn sale(w: &World, id: &str, date: &str, amount: &str) {
    record(
        w,
        id,
        date,
        &[("cash", amount, "0"), ("revenue", "0", amount)],
    );
}

pub(crate) fn cost(w: &World, id: &str, date: &str, amount: &str) {
    record(
        w,
        id,
        date,
        &[("operating-expense", amount, "0"), ("cash", "0", amount)],
    );
}

fn lock(w: &World, month: u32, lock: bool) {
    let roles = roles(Permission::PeriodReopen);
    let who: Actor = act(&w.manager, &roles);
    let version = count(
        &w.db,
        &format!(
            "SELECT row_version FROM periods WHERE period_year = 2026 AND period_month = {month}"
        ),
    );
    let ids = Ids {
        audit_id: &format!("audit-{month}-{lock}"),
        period_id: "2026-11",
    };
    batch(
        &w.db,
        &closing::set_locked(&who, &ids, 2026, month, lock, version, "uji"),
    )
    .expect("lock");
}

/// The totals table as text rows, and what a plain sum of the posted lines gives.
pub(crate) fn stored(db: &Connection) -> String {
    text(
        db,
        "SELECT COALESCE(group_concat(row, ';'), '') FROM (
           SELECT concat_ws('/', company_id, account_id, ym, debit_idr, credit_idr, last_seq) AS row
           FROM account_month_totals ORDER BY company_id, account_id, ym)",
    )
}

pub(crate) fn summed(db: &Connection) -> String {
    text(
        db,
        "SELECT COALESCE(group_concat(row, ';'), '') FROM (
           SELECT concat_ws('/', e.company_id, l.account_id,
                    CAST(strftime('%Y%m', e.entry_date) AS INTEGER),
                    sum(l.debit_idr), sum(l.credit_idr), max(e.ledger_seq)) AS row
           FROM journal_lines l
           JOIN journal_entries e ON e.company_id = l.company_id AND e.id = l.journal_entry_id
           WHERE e.status = 'posted'
           GROUP BY e.company_id, l.account_id, strftime('%Y%m', e.entry_date)
           ORDER BY e.company_id, l.account_id, strftime('%Y%m', e.entry_date))",
    )
}

/// Some books over two months, with a reversal, two lines of one account in one journal and a draft.
fn books(w: &World) {
    sale(w, "j1", "2026-11-30", "700");
    cost(w, "j2", "2026-12-05", "200");
    record(
        w,
        "j3",
        "2026-12-05",
        &[
            ("cash", "30", "0"),
            ("cash", "20", "0"),
            ("revenue", "0", "50"),
        ],
    );
    reverse(w, "j2", "j4").expect("reversal draft");
    post(w, "j4", 1).expect("reversal");
    save(
        w,
        "d1",
        "2026-12-06",
        &[("cash", "9", "0"), ("revenue", "0", "9")],
    );
}

#[test]
fn month_totals_equal_a_plain_sum_of_the_posted_lines() {
    let w = world();
    books(&w);
    assert_eq!(stored(&w.db), summed(&w.db));
    assert!(
        stored(&w.db).contains("co1/cash/202612/250/200/4"),
        "{}",
        stored(&w.db)
    );

    lock(&w, 11, true);
    lock(&w, 11, false);
    assert_eq!(
        stored(&w.db),
        summed(&w.db),
        "a lock and a reopen move nothing"
    );
}

#[test]
fn a_failed_post_leaves_no_totals() {
    let w = world();
    books(&w);
    let kept = stored(&w.db);

    // Refused by a guard, before the promotion.
    let unbalanced = save(
        &w,
        "bad",
        "2026-12-07",
        &[("cash", "5", "0"), ("revenue", "0", "4")],
    );
    assert!(post(&w, "bad", unbalanced).is_err());
    assert_eq!(stored(&w.db), kept);

    // Fails after the promotion, when the trigger has already run: the batch takes it back.
    sql(
        &w.db,
        "CREATE TRIGGER test_no_receipt BEFORE INSERT ON post_receipts BEGIN SELECT RAISE(ABORT, 'no'); END",
    )
    .unwrap();
    let version = save(
        &w,
        "late",
        "2026-12-07",
        &[("cash", "5", "0"), ("revenue", "0", "5")],
    );
    assert!(post(&w, "late", version).is_err());
    assert_eq!(stored(&w.db), kept);
    assert_eq!(stored(&w.db), summed(&w.db));
}

#[test]
fn a_month_total_beyond_i64_stops_the_post() {
    let w = world();
    let max = i64::MAX.to_string();
    sale(&w, "huge", "2026-12-01", &max);
    let kept = stored(&w.db);
    let version = save(
        &w,
        "more",
        "2026-12-02",
        &[("cash", "1", "0"), ("revenue", "0", "1")],
    );
    assert!(post(&w, "more", version).is_err());
    assert_eq!(stored(&w.db), kept);
}

/// 0009 goes to a database that already has posted journals, while the old Worker keeps posting:
/// a post may land between any two of its statements.
#[test]
fn the_backfill_equals_the_trigger_and_a_rebuild_changes_nothing() {
    let migration = reporting::MIGRATION_SQL;
    let trigger_at = migration.find("CREATE TRIGGER").unwrap();
    let backfill_at = migration.find("\n-- Backfill").unwrap();

    let w = world_on(open_before_reporting());
    books(&w);
    w.db.execute_batch(&migration[..trigger_at]).unwrap();
    sale(&w, "between1", "2026-12-08", "11");
    w.db.execute_batch(&migration[trigger_at..backfill_at])
        .unwrap();
    sale(&w, "between2", "2026-12-08", "13");
    w.db.execute_batch(&migration[backfill_at..]).unwrap();
    assert_eq!(stored(&w.db), summed(&w.db));
    sale(&w, "after", "2027-01-02", "17");
    assert_eq!(stored(&w.db), summed(&w.db));

    let built = stored(&w.db);
    w.db.execute_batch(&migration[backfill_at..]).unwrap();
    assert_eq!(stored(&w.db), built);

    // The same books, with the trigger in place from the start.
    let fresh = world();
    books(&fresh);
    sale(&fresh, "between1", "2026-12-08", "11");
    sale(&fresh, "between2", "2026-12-08", "13");
    sale(&fresh, "after", "2027-01-02", "17");
    assert_eq!(stored(&fresh.db), built);
}

/// The trial balance as the Worker reads and folds it: (account id, its figures) and the fold.
pub(crate) fn report(
    w: &World,
    from: &str,
    to: &str,
) -> (Vec<(String, AccountSums)>, TrialBalance) {
    let (from, to) = range(from, to).unwrap();
    let rows = query(
        &w.db,
        &reporting::trial_balance("co1", to, &before(from), &through(to)),
    );
    let accounts: Vec<(String, AccountSums)> = rows
        .iter()
        .map(|row| {
            let n = |at: usize| row[at].parse::<i128>().unwrap();
            let sides = |at: usize| Sides {
                debit: n(at),
                credit: n(at + 1),
            };
            let sums = AccountSums {
                restarts: restarts(&row[3]),
                earlier: sides(6),
                opening: sides(8),
                closing: sides(10),
            };
            (row[0].clone(), sums)
        })
        .collect();
    let sums: Vec<AccountSums> = accounts.iter().map(|(_, sums)| *sums).collect();
    let balance = trial_balance(&sums).expect("ties");
    (accounts, balance)
}

/// Opening, movement debit, movement credit and closing of one account, debit positive.
fn figures(w: &World, from: &str, to: &str, account: &str) -> [i128; 4] {
    let (accounts, balance) = report(w, from, to);
    let at = accounts.iter().position(|(id, _)| id == account).unwrap();
    let row = balance.rows[at].unwrap_or_default();
    [
        row.opening.debit - row.opening.credit,
        row.movement.debit,
        row.movement.credit,
        row.closing.debit - row.closing.credit,
    ]
}

fn prior(w: &World, from: &str, to: &str) -> i128 {
    let sides = report(w, from, to).1.prior_earnings.unwrap_or_default();
    sides.debit - sides.credit
}

#[test]
fn partial_months_month_ends_and_february_are_read_to_the_day() {
    let w = world();
    // Amounts are powers of two, so a figure names the days it includes.
    for (id, date, amount) in [
        ("a", "2027-12-31", "1"),
        ("b", "2028-01-31", "2"),
        ("c", "2028-02-01", "4"),
        ("d", "2028-02-15", "8"),
        ("e", "2028-02-28", "16"),
        ("f", "2028-02-29", "32"),
        ("g", "2028-03-01", "64"),
    ] {
        sale(&w, id, date, amount);
    }
    let cash = |from, to| figures(&w, from, to, "cash");
    assert_eq!(cash("2028-02-01", "2028-02-29"), [3, 60, 0, 63]);
    assert_eq!(cash("2028-02-01", "2028-02-28"), [3, 28, 0, 31]);
    assert_eq!(cash("2028-02-02", "2028-02-27"), [7, 8, 0, 15]);
    assert_eq!(cash("2028-02-29", "2028-02-29"), [31, 32, 0, 63]);
    assert_eq!(cash("2028-03-01", "2028-03-01"), [63, 64, 0, 127]);
    assert_eq!(cash("2028-01-31", "2028-03-15"), [1, 126, 0, 127]);
    // Income restarts in January, so 2027 is the computed row and not this year's revenue.
    assert_eq!(
        figures(&w, "2028-02-01", "2028-02-29", "revenue"),
        [-2, 0, 60, -62]
    );
    assert_eq!(prior(&w, "2028-02-01", "2028-02-29"), -1);
}

#[test]
fn a_fiscal_year_from_april_restarts_income_in_april() {
    let w = world();
    sql(
        &w.db,
        "UPDATE ledger_settings SET fiscal_year_start_month = 4",
    )
    .unwrap();
    cost(&w, "old", "2026-03-31", "100");
    sale(&w, "apr", "2026-04-01", "30");
    sale(&w, "jan", "2027-01-10", "5");
    let range = ("2027-01-01", "2027-03-31");
    assert_eq!(figures(&w, range.0, range.1, "revenue"), [-30, 0, 5, -35]);
    assert_eq!(figures(&w, range.0, range.1, "operating-expense"), [0; 4]);
    assert_eq!(prior(&w, range.0, range.1), 100, "a loss is a debit");
    // The year before: March belongs to it, and there is nothing earlier.
    assert_eq!(
        figures(&w, "2026-03-01", "2026-03-31", "operating-expense"),
        [0, 100, 0, 100]
    );
    assert_eq!(prior(&w, "2026-03-01", "2026-03-31"), 0);
    // A profit is a credit.
    assert_eq!(prior(&w, "2027-04-01", "2027-04-30"), 100 - 35);
}

fn balance_at(w: &World, to: &str, at: &Through, cursor: Option<&Position>) -> [i128; 2] {
    let (_, to) = range(to, to).unwrap();
    let row = &query(
        &w.db,
        &reporting::account_balance("co1", "cash", to, at, cursor),
    )[0];
    let n = |i: usize| row[i].parse::<i128>().unwrap();
    [n(0) - n(1), n(2) - n(3)]
}

#[test]
fn ledger_pages_of_one_line_carry_the_balance_across_pages_and_inside_a_journal() {
    let w = world();
    books(&w);
    let lines = |after: &Position, limit| {
        query(
            &w.db,
            &reporting::ledger_lines("co1", "cash", "2026-12-31", after, limit),
        )
    };
    let mut after = Position {
        entry_date: "2026-12-01".into(),
        ledger_seq: 0,
        line_no: 0,
    };
    assert_eq!(lines(&after, 100).len(), 4);
    let (_, from) = range("2026-12-01", "2026-12-01").unwrap();
    let mut balance = balance_at(&w, "2026-12-31", &before(from), None)[0];
    assert_eq!(balance, 700);
    let mut seen = Vec::new();
    loop {
        let page = lines(&after, 1);
        let Some(row) = page.first() else { break };
        after = Position {
            entry_date: row[1].clone(),
            ledger_seq: row[2].parse().unwrap(),
            line_no: row[5].parse().unwrap(),
        };
        balance += row[8].parse::<i128>().unwrap() - row[9].parse::<i128>().unwrap();
        // The opening of the next page is the balance through this line.
        let (_, day) = range(&after.entry_date, &after.entry_date).unwrap();
        let upto = Through {
            days: Some(("2026-12-01".into(), after.entry_date.clone())),
            ym: before((day.0, day.1, 1)).ym,
        };
        assert_eq!(
            balance_at(&w, "2026-12-31", &upto, Some(&after))[0],
            balance,
            "{after:?}"
        );
        seen.push((row[0].clone(), after.line_no, balance));
        assert!(seen.len() <= 4, "the cursor does not move");
    }
    let expected = [
        ("j2", 2, 500),
        ("j3", 1, 530),
        ("j3", 2, 550),
        ("j4", 2, 750),
    ]
    .map(|(id, line, balance)| (id.to_string(), line, balance));
    // j4 is dated 2026-12-12 and so sorts after both journals of the 5th.
    assert_eq!(seen, expected);
    let (_, last) = range("2026-12-31", "2026-12-31").unwrap();
    assert_eq!(
        balance_at(&w, "2026-12-31", &through(last), None),
        [750, 750]
    );
}

#[test]
fn a_cursor_compares_ledger_numbers_exactly() {
    let w = world();
    sale(&w, "a", "2026-12-05", "1");
    let after = |ledger_seq| {
        let at = Position {
            entry_date: "2026-12-05".into(),
            ledger_seq,
            line_no: 9,
        };
        let lines = reporting::ledger_lines("co1", "cash", "2026-12-31", &at, 10);
        query(&w.db, &lines).len()
    };
    // Journal 1: a text comparison would put "10" before "9" and after "0".
    assert_eq!(
        [after(0), after(1), after(10), after(i64::MAX)],
        [1, 0, 0, 0]
    );
}

#[test]
fn no_report_read_scans_the_journals_or_the_totals() {
    let w = world();
    books(&w);
    let (from, to) = range("2026-12-02", "2026-12-20").unwrap();
    let at = Position {
        entry_date: "2026-12-05".into(),
        ledger_seq: 2,
        line_no: 1,
    };
    let statements: [Stmt; 5] = [
        reporting::trial_balance("co1", to, &before(from), &through(to)),
        reporting::account_balance("co1", "cash", to, &through(to), None),
        reporting::account_balance("co1", "cash", to, &through(to), Some(&at)),
        reporting::ledger_lines("co1", "cash", "2026-12-20", &at, 50),
        reporting::posted_seq("co1"),
    ];
    for statement in statements {
        let plan = query(
            &w.db,
            &Stmt {
                sql: format!("EXPLAIN QUERY PLAN {}", statement.sql),
                params: statement.params,
            },
        );
        let steps: Vec<&str> = plan.iter().map(|row| row[3].as_str()).collect();
        for step in &steps {
            // `e` and `l` are the journals, `t` the totals.
            let scanned = step
                .strip_prefix("SCAN ")
                .map(|rest| rest.split(' ').next());
            assert!(
                !matches!(
                    scanned.flatten(),
                    Some(
                        "e" | "l"
                            | "t"
                            | "journal_entries"
                            | "journal_lines"
                            | "account_month_totals"
                    )
                ),
                "{steps:#?}"
            );
        }
    }
    // One account's lines are looked up by account: the primary key would read every line of every
    // journal in the range.
    for statement in [
        reporting::account_balance("co1", "cash", to, &through(to), None),
        reporting::ledger_lines("co1", "cash", "2026-12-20", &at, 50),
    ] {
        let plan = query(
            &w.db,
            &Stmt {
                sql: format!("EXPLAIN QUERY PLAN {}", statement.sql),
                params: statement.params,
            },
        );
        assert!(
            plan.iter()
                .any(|row| row[3].starts_with("SEARCH l USING INDEX journal_lines_by_account")),
            "{plan:#?}"
        );
    }
    // A page deep into a busy day starts at its cursor, not at the first journal of the day.
    let lines = reporting::ledger_lines("co1", "cash", "2026-12-20", &at, 50);
    let plan = query(
        &w.db,
        &Stmt {
            sql: format!("EXPLAIN QUERY PLAN {}", lines.sql),
            params: lines.params,
        },
    );
    assert!(
        plan[0][3].contains("(entry_date,ledger_seq)>(?,?)"),
        "{plan:?}"
    );
}
