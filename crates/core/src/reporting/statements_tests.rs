use super::*;

fn day(raw: &str) -> Day {
    crate::journal::civil_date(raw).expect(raw)
}

fn books(cut_off: Option<&str>, first_entry: Option<&str>, start: u32) -> Books {
    Books {
        emkm_from: (2000, 1, 1),
        cut_off: cut_off.map(day),
        set_has_result: true,
        first_entry: first_entry.map(day),
        fiscal_year_start_month: start,
    }
}

/// (position, income, includes the opening total) of the months `from` to `to`.
fn shown(
    books: &Books,
    from: (i32, u32),
    to: (i32, u32),
) -> (Option<&'static str>, Option<&'static str>, bool) {
    let [chosen, _] = columns(from, to).unwrap();
    let column = column(books, chosen);
    (column.position, column.income, column.opening_total)
}

const OK: (Option<&str>, Option<&str>, bool) = (None, None, false);
const WITH_OPENING: (Option<&str>, Option<&str>, bool) = (None, None, true);
const OPENING_ONLY: (Option<&str>, Option<&str>, bool) = (None, Some("opening_total_only"), false);
const BEFORE_CUT_OFF: (Option<&str>, Option<&str>, bool) =
    (Some("before_cut_off"), Some("before_cut_off"), false);
const NO_ENTRIES: (Option<&str>, Option<&str>, bool) =
    (Some("no_entries"), Some("no_entries"), false);

#[test]
fn the_comparative_is_the_same_number_of_months_just_before() {
    let at = |a: &str, b: &str| (day(a), day(b));
    assert_eq!(
        columns((2026, 1), (2026, 12)).unwrap(),
        [
            at("2026-01-01", "2026-12-31"),
            at("2025-01-01", "2025-12-31")
        ]
    );
    assert_eq!(
        columns((2028, 3), (2028, 3)).unwrap(),
        [
            at("2028-03-01", "2028-03-31"),
            at("2028-02-01", "2028-02-29")
        ]
    );
    // A fiscal year from April: May to August against January to April.
    assert_eq!(
        columns((2027, 5), (2027, 8)).unwrap(),
        [
            at("2027-05-01", "2027-08-31"),
            at("2027-01-01", "2027-04-30")
        ]
    );
    assert_eq!(
        columns((2027, 1), (2027, 6)).unwrap()[1],
        at("2026-07-01", "2026-12-31")
    );
    assert_eq!(columns((2027, 2), (2027, 1)), Err(BAD_RANGE));
}

#[test]
fn the_availability_of_a_column_with_an_opening_set() {
    // A cut-off in the middle of a month.
    let mid = books(Some("2026-11-15"), None, 1);
    assert_eq!(shown(&mid, (2026, 10), (2026, 10)), BEFORE_CUT_OFF);
    assert_eq!(shown(&mid, (2026, 1), (2026, 10)), BEFORE_CUT_OFF);
    assert_eq!(shown(&mid, (2026, 11), (2026, 11)), OPENING_ONLY);
    assert_eq!(shown(&mid, (2026, 11), (2026, 12)), OPENING_ONLY);
    assert_eq!(shown(&mid, (2026, 1), (2026, 11)), WITH_OPENING);
    assert_eq!(shown(&mid, (2026, 1), (2026, 12)), WITH_OPENING);
    assert_eq!(shown(&mid, (2026, 2), (2026, 12)), OPENING_ONLY);
    assert_eq!(shown(&mid, (2026, 12), (2026, 12)), OK);
    assert_eq!(shown(&mid, (2027, 1), (2027, 1)), OK);
    // A range that started the year before does not hold the whole of the set's total.
    assert_eq!(shown(&mid, (2025, 12), (2026, 11)), OPENING_ONLY);

    // The month of the cut-off alone is never income, also when it opens the fiscal year.
    let first_month = books(Some("2026-01-31"), None, 1);
    assert_eq!(shown(&first_month, (2026, 1), (2026, 1)), OPENING_ONLY);
    assert_eq!(shown(&first_month, (2026, 1), (2026, 2)), WITH_OPENING);

    // A fiscal year from April.
    let april = books(Some("2026-11-30"), None, 4);
    assert_eq!(shown(&april, (2026, 4), (2026, 12)), WITH_OPENING);
    assert_eq!(shown(&april, (2026, 4), (2026, 11)), WITH_OPENING);
    assert_eq!(shown(&april, (2026, 1), (2026, 12)), OPENING_ONLY);
    assert_eq!(shown(&april, (2026, 11), (2026, 11)), OPENING_ONLY);
    assert_eq!(shown(&april, (2027, 1), (2027, 3)), OK);

    // Balances only: the year of the set would read as nothing, which is false.
    let balances = Books {
        set_has_result: false,
        ..books(Some("2026-12-31"), None, 1)
    };
    assert_eq!(shown(&balances, (2026, 1), (2026, 12)), OPENING_ONLY);
    assert_eq!(shown(&balances, (2027, 1), (2027, 1)), OK);
}

#[test]
fn without_an_opening_set_nothing_before_the_first_entry_is_a_number() {
    let started = books(None, Some("2026-03-10"), 1);
    assert_eq!(shown(&started, (2026, 1), (2026, 2)), NO_ENTRIES);
    assert_eq!(shown(&started, (2026, 3), (2026, 3)), OK);
    assert_eq!(shown(&started, (2026, 1), (2026, 12)), OK);
    assert_eq!(shown(&started, (2026, 4), (2026, 4)), OK, "a true zero");
    let empty = books(None, None, 1);
    assert_eq!(shown(&empty, (2026, 1), (2026, 12)), NO_ENTRIES);
}

#[test]
fn a_column_that_starts_before_the_framework_date_is_not_shown() {
    let since = Books {
        emkm_from: (2026, 1, 1),
        ..books(Some("2026-11-30"), None, 1)
    };
    let [chosen, before] = columns((2026, 12), (2026, 12)).unwrap();
    assert_eq!(column(&since, chosen).position, None);
    assert_eq!(column(&since, before).position, None);
    let [_, before] = columns((2026, 1), (2026, 12)).unwrap();
    assert_eq!(column(&since, before).position, Some("before_framework"));
    assert_eq!(column(&since, before).income, Some("before_framework"));
}

fn account(kind: Kind, line: &'static str, sums: [(i128, i128, i128); 2]) -> Account {
    Account {
        kind,
        line,
        sums: sums.map(|(all, year, range)| Sums { all, year, range }),
    }
}

fn both() -> [Column; 2] {
    let books = books(None, Some("2000-01-01"), 1);
    columns((2027, 1), (2027, 12))
        .unwrap()
        .map(|range| column(&books, range))
}

fn line<'a>(lines: &'a [Line], name: &str) -> Option<&'a Line> {
    lines.iter().find(|line| line.line == name)
}

#[test]
fn a_loss_a_negative_asset_and_negative_equity_keep_their_sections() {
    // 2026 lost 80 and 2027 gets a tax refund of 5; capital is 30 and the bank is overdrawn.
    let accounts = [
        account(Kind::Asset, "cash", [(-45, 5, 5), (-50, -50, -50)]),
        account(Kind::Equity, "capital", [(-30, 0, 0), (-30, -30, -30)]),
        account(
            Kind::Expense,
            "operating_expense",
            [(80, 0, 0), (80, 80, 80)],
        ),
        account(Kind::Expense, "income_tax", [(-5, -5, -5), (0, 0, 0)]),
    ];
    let got = statements(&accounts, &both()).unwrap();
    assert_eq!(got.position.assets, [Some(-45), Some(-50)]);
    assert_eq!(got.position.prior_earnings, [Some(-80), Some(0)]);
    // No account on the line here: the computed row is all of retained earnings.
    assert_eq!(got.position.retained_earnings, [Some(-80), Some(0)]);
    assert_eq!(got.position.current_earnings, [Some(5), Some(-80)]);
    assert_eq!(got.position.equity, [Some(-45), Some(-50)]);
    assert_eq!(got.income.expenses, [Some(0), Some(80)]);
    assert_eq!(got.income.income_tax, [Some(-5), Some(0)]);
    assert_eq!(got.income.before_tax, [Some(0), Some(-80)]);
    assert_eq!(got.income.profit, [Some(5), Some(-80)]);
    // Only the refund has a figure this year, only the cost last year.
    let tax = line(&got.income.lines, "income_tax").unwrap();
    assert_eq!(tax.accounts, [(3, [Some(-5), Some(0)])]);
    assert!(line(&got.income.lines, "operating_revenue").is_none());
}

#[test]
fn a_column_that_is_not_shown_has_no_figure_anywhere() {
    let books = books(None, Some("2027-06-01"), 1);
    let columns = columns((2027, 1), (2027, 12))
        .unwrap()
        .map(|range| column(&books, range));
    // The comparative holds figures that must not surface.
    let accounts = [
        account(Kind::Asset, "cash", [(5, 5, 5), (7, 7, 7)]),
        account(
            Kind::Revenue,
            "operating_revenue",
            [(-5, -5, -5), (-7, -7, -7)],
        ),
    ];
    let got = statements(&accounts, &columns).unwrap();
    assert_eq!(got.position.assets, [Some(5), None]);
    assert_eq!(got.position.prior_earnings, [Some(0), None]);
    assert_eq!(got.position.retained_earnings, [Some(0), None]);
    assert_eq!(got.position.lines[0].accounts, [(0, [Some(5), None])]);
    assert_eq!(got.income.profit, [Some(5), None]);
    assert_eq!(got.income.income_tax, [Some(0), None]);
}

#[test]
fn untied_books_and_an_account_on_no_line_give_nothing() {
    let cash = account(Kind::Asset, "cash", [(1, 0, 0), (0, 0, 0)]);
    assert_eq!(statements(&[cash], &both()), None);
    for sums in [[(0, 1, 0), (0, 0, 0)], [(0, 0, 0), (0, 0, 1)]] {
        let cash = account(Kind::Asset, "cash", sums);
        assert_eq!(statements(&[cash], &both()), None, "{sums:?}");
    }
    let wrong = account(Kind::Asset, "payable", [(0, 0, 0), (0, 0, 0)]);
    assert_eq!(statements(&[wrong], &both()), None);
}
