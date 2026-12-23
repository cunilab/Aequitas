//! Tests for migration 0011 and the statement reads: the worked example of the plan, the ties to the
//! trial balance on the same books, the statement line and the SAK EMKM record, and the query plan.

use crate::batch::{Stmt, stmt};
use crate::journal::{self, active_opening};
use crate::journal_tests::{World, act, post, reverse, reverse_on, roles, sql, world};
use crate::opening_tests::{contact, opening};
use crate::reporting_tests::{cost, record, report, sale};
use crate::testkit::{batch, count, member, query, run, text};
use crate::{accounts, ledger, reporting};
use aequitas_core::access::Permission;
use aequitas_core::accounts::{Control, Kind, STATEMENT_LINES, effective_line};
use aequitas_core::journal::civil_date;
use aequitas_core::reporting::statements::{
    Account, Amounts, Books, Column, Line, Statements, Sums, column, columns, statements,
};
use aequitas_core::reporting::{Day, date, fiscal_year_start};

struct Read {
    /// Account ids, in the order given to the fold.
    ids: Vec<String>,
    columns: [Column; 2],
    start_month: u32,
    result: Statements,
}

fn books_of(w: &World, emkm_from: &str, start_month: u32) -> Books {
    let row = &query(&w.db, &journal::statement_books("co1"))[0];
    let day = |raw: &str| (raw != "NULL").then(|| civil_date(raw).unwrap());
    Books {
        emkm_from: civil_date(emkm_from).unwrap(),
        cut_off: day(&row[0]),
        set_has_result: row[1] == "1",
        first_entry: day(&row[2]),
        fiscal_year_start_month: start_month,
    }
}

/// The statements as the Worker reads and folds them, for a company that records SAK EMKM since
/// `since`.
fn read_since(w: &World, since: &str, from: (i32, u32), to: (i32, u32)) -> Read {
    let start_month = count(
        &w.db,
        "SELECT fiscal_year_start_month FROM ledger_settings WHERE company_id = 'co1'",
    ) as u32;
    let ranges = columns(from, to).unwrap();
    let books = books_of(w, since, start_month);
    let shown = ranges.map(|range| column(&books, range));
    let rows = query(&w.db, &reporting::statements("co1", ranges));
    let accounts: Vec<Account> = rows
        .iter()
        .map(|row| {
            let kind = Kind::parse(&row[3]).unwrap();
            let control = Control::parse(&row[4]).unwrap();
            let stored = (row[6] != "NULL").then_some(row[6].as_str());
            let n = |at: usize| row[at].parse::<i128>().unwrap();
            let sums = |at: usize| Sums {
                all: n(at),
                year: n(at + 1),
                range: n(at + 2),
            };
            Account {
                kind,
                line: effective_line(stored, &row[0], kind, control).unwrap(),
                sums: [sums(7), sums(10)],
            }
        })
        .collect();
    Read {
        ids: rows.iter().map(|row| row[0].clone()).collect(),
        columns: shown,
        start_month,
        result: statements(&accounts, &shown).expect("ties"),
    }
}

fn read(w: &World, from: (i32, u32), to: (i32, u32)) -> Read {
    read_since(w, "2000-01-01", from, to)
}

impl Read {
    fn row(&self, lines: &[Line], account: &str) -> Option<(&'static str, Amounts)> {
        lines.iter().find_map(|line| {
            line.accounts
                .iter()
                .find(|(at, _)| self.ids[*at] == account)
                .map(|(_, amounts)| (line.line, *amounts))
        })
    }

    fn position(&self, account: &str) -> Option<(&'static str, Amounts)> {
        self.row(&self.result.position.lines, account)
    }

    fn income(&self, account: &str) -> Option<(&'static str, Amounts)> {
        self.row(&self.result.income.lines, account)
    }

    fn reasons(&self) -> [(Option<&'static str>, Option<&'static str>, bool); 2] {
        self.columns
            .map(|c| (c.position, c.income, c.opening_total))
    }
}

/// Every figure of the statements against the trial balance of the same books, for each column that
/// is shown and lies inside one fiscal year (ties 1 to 6 of the plan).
fn ties(w: &World, read: &Read) {
    let position = &read.result.position;
    let income = &read.result.income;
    for (at, shown) in read.columns.iter().enumerate() {
        if shown.position.is_some() {
            continue;
        }
        let year_start = (
            if shown.to.1 >= read.start_month {
                shown.to.0
            } else {
                shown.to.0 - 1
            },
            read.start_month,
            1,
        );
        let (accounts, balance) = report(w, &date(year_start), &date(shown.to));
        let closing = |index: usize| {
            let row = balance.rows[index].unwrap_or_default().closing;
            row.debit - row.credit
        };
        let prior = balance.prior_earnings.unwrap_or_default();
        let prior = prior.credit - prior.debit;
        let (mut assets, mut liabilities, mut equity, mut revenue, mut expenses, mut retained) =
            (0, 0, 0, 0, 0, 0);
        for (index, (id, _)) in accounts.iter().enumerate() {
            let kind = text(
                &w.db,
                &format!("SELECT kind FROM accounts WHERE id = '{id}'"),
            );
            let net = closing(index);
            match kind.as_str() {
                "asset" => assets += net,
                "liability" => liabilities -= net,
                "equity" => equity -= net,
                "revenue" => revenue -= net,
                _ => expenses += net,
            }
            if id == "retained-earnings" {
                retained = -net;
            }
            // 1 and 5: each account with a figure is on exactly one row, with its closing net.
            if matches!(kind.as_str(), "asset" | "liability" | "equity") {
                let rows: Vec<i128> = position
                    .lines
                    .iter()
                    .flat_map(|line| &line.accounts)
                    .filter(|(i, _)| &read.ids[*i] == id)
                    .map(|(_, amounts)| amounts[at].unwrap())
                    .collect();
                let signed = if kind == "asset" { net } else { -net };
                assert!(rows.len() <= 1, "{id}");
                assert_eq!(rows.first().copied().unwrap_or(0), signed, "{id} at {at}");
            } else if shown.from == year_start && shown.income.is_none() {
                let signed = if kind == "expense" { net } else { -net };
                let row = read
                    .income(id)
                    .map_or(0, |(_, amounts)| amounts[at].unwrap());
                assert_eq!(row, signed, "{id} at {at}");
            }
        }
        // 2: it balances.
        assert_eq!(
            position.assets[at].unwrap(),
            position.liabilities[at].unwrap() + position.equity[at].unwrap()
        );
        assert_eq!(position.assets[at], Some(assets));
        assert_eq!(position.liabilities[at], Some(liabilities));
        // 3: retained earnings and the computed row.
        assert_eq!(position.prior_earnings[at], Some(prior));
        assert_eq!(position.retained_earnings[at], Some(retained + prior));
        let line = position
            .lines
            .iter()
            .find(|line| line.line == "retained_earnings")
            .map_or(0, |line| line.amounts[at].unwrap());
        assert_eq!(line, retained);
        // 4: the year's result.
        assert_eq!(position.current_earnings[at], Some(revenue - expenses));
        if shown.from == year_start && shown.income.is_none() {
            assert_eq!(income.profit[at], position.current_earnings[at]);
        }
        // 6.
        assert_eq!(assets + expenses, liabilities + equity + prior + revenue);
    }
}

/// The worked example of the plan: cut-off 30 November 2026, then a cash sale and a bank fee.
fn example() -> World {
    let w = world();
    contact(&w);
    let party = Some("p1");
    let doc = |number| Some((number, "2026-11-01"));
    let version = opening(
        &w,
        "o1",
        "2026-11-30",
        &[
            ("cash", None, "12000000", "0", None),
            ("bank", None, "30000000", "0", None),
            ("accounts-receivable", party, "13000000", "0", doc("INV-1")),
            ("operating-expense", None, "25500000", "0", None),
            ("bank-fees", None, "500000", "0", None),
            ("accounts-payable", party, "0", "6000000", doc("B-1")),
            ("paid-in-capital", None, "0", "25000000", None),
            ("retained-earnings", None, "0", "10000000", None),
            ("revenue", None, "0", "40000000", None),
        ],
    );
    post(&w, "o1", version).expect("opening");
    sale(&w, "j1", "2026-12-05", "3000000");
    record(
        &w,
        "j2",
        "2026-12-10",
        &[("bank-fees", "50000", "0"), ("bank", "0", "50000")],
    );
    w
}

/// Cash, bank, receivables, total assets, payables, capital, retained earnings account, the computed
/// row, the year's result, total liabilities and equity.
fn position_column(read: &Read, at: usize) -> [Option<i128>; 10] {
    let row = |id: &str| read.position(id).and_then(|(_, amounts)| amounts[at]);
    let p = &read.result.position;
    [
        row("cash"),
        row("bank"),
        row("accounts-receivable"),
        p.assets[at],
        row("accounts-payable"),
        row("paid-in-capital"),
        row("retained-earnings"),
        p.prior_earnings[at],
        p.current_earnings[at],
        p.liabilities[at].zip(p.equity[at]).map(|(a, b)| a + b),
    ]
}

/// Revenue, expenses, profit.
fn income_column(read: &Read, at: usize) -> [Option<i128>; 3] {
    let i = &read.result.income;
    [i.revenue[at], i.expenses[at], i.profit[at]]
}

#[test]
fn the_worked_example_to_the_rupiah_in_every_column() {
    let w = example();
    let millions = |figures: [i128; 10]| figures.map(Some);
    let december = millions([
        15_000_000, 29_950_000, 13_000_000, 57_950_000, 6_000_000, 25_000_000, 10_000_000, 0,
        16_950_000, 57_950_000,
    ]);

    let year = read(&w, (2026, 1), (2026, 12));
    assert_eq!(
        year.reasons(),
        [
            (None, None, true),
            (Some("before_cut_off"), Some("before_cut_off"), false)
        ]
    );
    assert_eq!(position_column(&year, 0), december);
    assert_eq!(position_column(&year, 1), [None; 10]);
    assert_eq!(
        income_column(&year, 0),
        [43_000_000, 26_050_000, 16_950_000].map(Some)
    );
    assert_eq!(income_column(&year, 1), [None; 3]);
    ties(&w, &year);

    // December against November: the month of the cut-off alone is not a number.
    let month = read(&w, (2026, 12), (2026, 12));
    assert_eq!(
        month.reasons(),
        [
            (None, None, false),
            (None, Some("opening_total_only"), false)
        ]
    );
    assert_eq!(position_column(&month, 0), december);
    assert_eq!(
        position_column(&month, 1),
        millions([
            12_000_000, 30_000_000, 13_000_000, 55_000_000, 6_000_000, 25_000_000, 10_000_000, 0,
            14_000_000, 55_000_000,
        ])
    );
    assert_eq!(
        income_column(&month, 0),
        [3_000_000, 50_000, 2_950_000].map(Some)
    );
    assert_eq!(income_column(&month, 1), [None; 3]);
    ties(&w, &month);

    // January 2027, nothing new: last year moves to the computed row and the month is a true zero.
    let january = read(&w, (2027, 1), (2027, 1));
    assert_eq!(
        january.reasons(),
        [(None, None, false), (None, None, false)]
    );
    assert_eq!(
        position_column(&january, 0),
        millions([
            15_000_000, 29_950_000, 13_000_000, 57_950_000, 6_000_000, 25_000_000, 10_000_000,
            16_950_000, 0, 57_950_000,
        ])
    );
    assert_eq!(position_column(&january, 1), december);
    assert_eq!(income_column(&january, 0), [Some(0); 3]);
    assert_eq!(
        income_column(&january, 1),
        [3_000_000, 50_000, 2_950_000].map(Some)
    );
    assert!(
        january
            .result
            .income
            .lines
            .iter()
            .all(|line| line.amounts.iter().any(|a| a.is_some_and(|a| a != 0)))
    );
    ties(&w, &january);

    // Rows sit on their default lines, one for each account in code order.
    assert_eq!(year.position("bank").unwrap().0, "cash");
    assert_eq!(year.position("accounts-payable").unwrap().0, "payable");
    assert_eq!(year.income("bank-fees").unwrap().0, "operating_expense");
    let cash = &year.result.position.lines[0];
    assert_eq!(
        (cash.line, cash.amounts, cash.accounts.len()),
        ("cash", [Some(44_950_000), None], 2)
    );
}

#[test]
fn a_loss_year_a_tax_refund_and_an_archived_account_tie() {
    let w = world();
    // 2025: a loss of 90, with 10 of tax in it. Only 2025 has the tax until the refund of 2026.
    record(
        &w,
        "c",
        "2025-02-01",
        &[("cash", "100", "0"), ("paid-in-capital", "0", "100")],
    );
    cost(&w, "e", "2025-03-01", "80");
    sql(
        &w.db,
        "INSERT INTO accounts (company_id, id, code, name_id, kind, statement_line)
         VALUES ('co1', 'tax', '5-9000', 'Pajak', 'expense', 'income_tax')",
    )
    .unwrap();
    record(
        &w,
        "t",
        "2025-04-01",
        &[("tax", "10", "0"), ("cash", "0", "10")],
    );

    let only_before = read(&w, (2026, 1), (2026, 12));
    assert_eq!(only_before.result.income.income_tax, [Some(0), Some(10)]);
    assert_eq!(
        only_before.income("tax"),
        Some(("income_tax", [Some(0), Some(10)]))
    );
    assert_eq!(only_before.result.income.profit, [Some(0), Some(-90)]);
    assert_eq!(
        only_before.result.position.prior_earnings,
        [Some(-90), Some(0)],
        "the loss rolls into the computed row"
    );
    assert_eq!(
        only_before.result.position.current_earnings,
        [Some(0), Some(-90)]
    );
    ties(&w, &only_before);

    // A refund larger than the capital left, and an archived account that still has its balance.
    record(
        &w,
        "r",
        "2026-05-01",
        &[("bank", "3", "0"), ("tax", "0", "3")],
    );
    cost(&w, "big", "2026-06-01", "200");
    sql(
        &w.db,
        "UPDATE accounts SET status = 'archived', row_version = row_version + 1
         WHERE id = 'bank'",
    )
    .unwrap();
    let after = read(&w, (2026, 1), (2026, 12));
    assert_eq!(after.result.income.income_tax, [Some(-3), Some(10)]);
    assert_eq!(after.result.income.before_tax, [Some(-200), Some(-80)]);
    assert_eq!(after.result.income.profit, [Some(-197), Some(-90)]);
    assert_eq!(after.result.position.equity, [Some(-187), Some(10)]);
    assert_eq!(after.position("bank"), Some(("cash", [Some(3), Some(0)])));
    ties(&w, &after);
}

#[test]
fn a_comparative_across_a_fiscal_year_from_april() {
    let w = world();
    sql(
        &w.db,
        "UPDATE ledger_settings SET fiscal_year_start_month = 4",
    )
    .unwrap();
    sale(&w, "jan", "2027-01-15", "1");
    sale(&w, "mar", "2027-03-31", "2");
    sale(&w, "apr", "2027-04-01", "4");
    sale(&w, "may", "2027-05-10", "8");
    let got = read(&w, (2027, 5), (2027, 8));
    assert_eq!(got.columns[1].from, (2027, 1, 1));
    assert_eq!(got.columns[1].to, (2027, 4, 30));
    // The chosen months are in the year from April 2027; the comparative is a plain sum of its months.
    assert_eq!(got.result.income.profit, [Some(8), Some(7)]);
    assert_eq!(got.result.position.assets, [Some(15), Some(7)]);
    assert_eq!(got.result.position.prior_earnings, [Some(3), Some(3)]);
    assert_eq!(got.result.position.current_earnings, [Some(12), Some(4)]);
    let (from, to) = (got.columns[0].from, got.columns[0].to);
    assert!(fiscal_year_start(from, to, 4).is_ok());
    ties(&w, &got);
}

#[test]
fn the_first_entry_and_the_set_that_count() {
    let w = world();
    contact(&w);
    let books = |w: &World| {
        let books = books_of(w, "2000-01-01", 1);
        (books.cut_off, books.set_has_result, books.first_entry)
    };
    let day = |d: &str| -> Option<Day> { Some(civil_date(d).unwrap()) };
    assert_eq!(books(&w), (None, false, None));

    let lines = [
        ("cash", None, "100", "0", None),
        ("paid-in-capital", None, "0", "100", None),
    ];
    let version = opening(&w, "o1", "2026-01-31", &lines);
    post(&w, "o1", version).expect("o1");
    assert_eq!(books(&w), (day("2026-01-31"), false, None));

    // A reversed set counts for neither, though its month totals keep both sides.
    reverse_on(&w, "o1", "u1", "2026-01-31").expect("u1");
    post(&w, "u1", 1).expect("u1");
    assert!(query(&w.db, &active_opening("co1")).is_empty());
    assert_eq!(books(&w), (None, false, None));
    let empty = read(&w, (2026, 1), (2026, 12));
    assert_eq!(empty.columns[0].position, Some("no_entries"));

    // An ordinary reversal in a later month leaves the month of the original as it was.
    sale(&w, "s1", "2026-03-10", "5");
    reverse(&w, "s1", "s2").expect("s2");
    post(&w, "s2", 1).expect("s2");
    assert_eq!(books(&w), (None, false, day("2026-03-10")));
    let months = read(&w, (2026, 3), (2026, 3));
    assert_eq!(months.columns[0].position, None);
    assert_eq!(months.columns[1].position, Some("no_entries"));

    // An active set with an income line.
    let version = opening(
        &w,
        "o2",
        "2025-12-31",
        &[
            ("cash", None, "9", "0", None),
            ("revenue", None, "0", "9", None),
        ],
    );
    post(&w, "o2", version).expect("o2");
    assert_eq!(books(&w), (day("2025-12-31"), true, day("2026-03-10")));
}

#[test]
fn a_changed_line_moves_both_columns() {
    let w = world();
    record(
        &w,
        "a",
        "2025-06-01",
        &[("bank-fees", "7", "0"), ("cash", "0", "7")],
    );
    record(
        &w,
        "b",
        "2026-06-01",
        &[("bank-fees", "9", "0"), ("cash", "0", "9")],
    );
    let lines = |w: &World| {
        let got = read(w, (2026, 1), (2026, 12));
        let fees = got.income("bank-fees").unwrap();
        (fees, got.result.income.expenses, got.result.income.profit)
    };
    let amounts = [Some(9), Some(7)];
    let profit = [Some(-9), Some(-7)];
    assert_eq!(lines(&w), (("operating_expense", amounts), amounts, profit));

    // Posted lines do not stop the change.
    let chart = roles(Permission::ChartManage);
    let edit = |line, version, audit: &str| {
        let ids = accounts::Ids {
            id: "bank-fees",
            audit_id: audit,
        };
        batch(
            &w.db,
            &accounts::edit(
                &act(&w.manager, &chart),
                &ids,
                "5-1030",
                "Beban administrasi bank",
                line,
                version,
                None,
            ),
        )
        .expect(audit);
    };
    edit(Some(Some("finance_cost")), 1, "e1");
    assert_eq!(lines(&w), (("finance_cost", amounts), amounts, profit));
    // Left out, the line stays; an explicit default returns it.
    edit(None, 2, "e2");
    assert_eq!(lines(&w).0.0, "finance_cost");
    edit(Some(None), 3, "e3");
    assert_eq!(lines(&w).0.0, "operating_expense");
    assert_eq!(
        query(
            &w.db,
            &stmt(
                "SELECT json_extract(snapshot_json, '$.statement_line') FROM account_versions
                 WHERE company_id = 'co1' AND id = 'bank-fees' ORDER BY version",
                vec![]
            )
        ),
        [["NULL"], ["finance_cost"], ["finance_cost"], ["NULL"]]
    );
}

#[test]
fn the_database_takes_each_line_for_its_own_kind_only() {
    let w = world();
    // An account inserted the old way, without the column, still works and is on its default line.
    sql(
        &w.db,
        "INSERT INTO accounts (company_id, id, code, name_id, kind) VALUES ('co1', 'old', '9-1', 'Lama', 'asset')",
    )
    .unwrap();
    assert_eq!(
        count(
            &w.db,
            "SELECT count(*) FROM accounts WHERE statement_line IS NOT NULL"
        ),
        0
    );
    for (n, kind) in ["asset", "liability", "equity", "revenue", "expense"]
        .into_iter()
        .enumerate()
    {
        sql(
            &w.db,
            &format!("INSERT INTO accounts (company_id, id, code, name_id, kind) VALUES ('co1', '{kind}', '8-{n}', 'x', '{kind}')"),
        )
        .unwrap();
        for (of, line) in STATEMENT_LINES {
            let changed = sql(
                &w.db,
                &format!(
                    "UPDATE accounts SET statement_line = '{line}' WHERE company_id = 'co1' AND id = '{kind}'"
                ),
            );
            assert_eq!(changed.is_ok(), of.as_str() == kind, "{kind} {line}");
            if let Err(refused) = changed {
                assert!(
                    refused.to_string().contains("accounts_statement_line"),
                    "{refused}"
                );
            }
        }
        assert!(
            sql(
                &w.db,
                &format!("UPDATE accounts SET statement_line = 'other' WHERE id = '{kind}'")
            )
            .is_err()
        );
    }
    let framework = |value: &str| {
        sql(
            &w.db,
            &format!("UPDATE ledger_settings SET emkm_from = {value}"),
        )
    };
    for bad in [
        "'2026-01-02'",
        "'2026-13-01'",
        "'2026-1-01'",
        "'2026-01'",
        "''",
    ] {
        assert!(framework(bad).is_err(), "{bad}");
    }
    framework("'2026-04-01'").unwrap();
    framework("NULL").unwrap();
}

#[test]
fn only_owner_and_manager_record_sak_emkm_and_every_change_is_kept() {
    let w = world();
    let owner = member(&w.db, "co1", "owner");
    let allowed = roles(Permission::CompanySettings);
    let set = |who, audit: &str, from, version| {
        run(
            &w.db,
            &ledger::set_emkm(&act(who, &allowed), audit, from, version, "memenuhi syarat"),
        )
        .unwrap()
    };
    let from = Some("2026-01-01");
    for who in [&w.prep, &w.review, &w.closer, &w.auditor] {
        assert_eq!(set(who, "no", from, 1), 0);
    }
    sql(&w.db, "UPDATE companies SET status = 'suspended'").unwrap();
    assert_eq!(set(&owner, "suspended", from, 1), 0);
    sql(&w.db, "UPDATE companies SET status = 'active'").unwrap();
    assert_eq!(set(&owner, "none", None, 1), 0, "nothing to withdraw");
    assert_eq!(set(&owner, "a1", from, 1), 1);
    assert_eq!(set(&owner, "stale", Some("2026-02-01"), 1), 0);
    assert_eq!(set(&owner, "same", from, 2), 0);
    assert_eq!(set(&w.manager, "a2", Some("2025-01-01"), 2), 1);
    assert_eq!(set(&w.manager, "a3", None, 3), 1);
    let history = query(&w.db, &ledger::history_page("co1", None, 10));
    let kept: Vec<(&str, &str)> = history
        .iter()
        .map(|row| (row[1].as_str(), row[2].as_str()))
        .collect();
    assert_eq!(kept.len(), 4, "{kept:?}");
    assert_eq!(kept[0].0, "emkm_withdraw");
    assert!(kept[0].1.contains(r#""emkm_from":null"#), "{kept:?}");
    assert_eq!(kept[1].0, "emkm_record");
    assert!(kept[1].1.contains(r#""emkm_from":"2025-01-01""#));
    assert_eq!(
        text(
            &w.db,
            "SELECT group_concat(action, ',') FROM (SELECT action FROM customer_audit
             WHERE action LIKE 'emkm%' ORDER BY rowid)"
        ),
        "emkm_record,emkm_record,emkm_withdraw"
    );
    assert_eq!(
        count(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE action LIKE 'emkm%' AND reason = 'memenuhi syarat'
             AND before_json IS NOT NULL AND after_json IS NOT NULL"
        ),
        3
    );
}

#[test]
fn the_statement_reads_scan_no_journal_and_no_total() {
    let w = example();
    let ranges = columns((2026, 1), (2026, 12)).unwrap();
    for statement in [
        reporting::statements("co1", ranges),
        journal::statement_books("co1"),
    ] {
        let plan = query(
            &w.db,
            &Stmt {
                sql: format!("EXPLAIN QUERY PLAN {}", statement.sql),
                params: statement.params,
            },
        );
        let steps: Vec<&str> = plan.iter().map(|row| row[3].as_str()).collect();
        // Only the one-row CTE of the fiscal years may be scanned.
        assert!(
            steps.iter().all(|step| !step.starts_with("SCAN ")
                || matches!(*step, "SCAN fy" | "SCAN CONSTANT ROW")),
            "{steps:#?}"
        );
    }
}
