//! Tests for migration 0010 and the opening set: one journal of source type `opening` through the same
//! draft, post and reverse batches, each rule refused by a post guard and again by a trigger.

use crate::batch::{Stmt, stmt};
use crate::journal::{self, Ids, Lines, PostCommand};
use crate::journal_tests::{
    World, act, expect_guard, header, keyed, lines_json, make_draft, post, promote_next,
    reverse_on, roles, snap, sql, version_of, world, world_on,
};
use crate::reporting_tests::{stored, summed};
use crate::testkit::{batch, count, open_before_opening, query, text};
use aequitas_core::access::Permission;

/// (account, contact, debit, credit, document ref and date)
pub(crate) type Line<'a> = (
    &'a str,
    Option<&'a str>,
    &'a str,
    &'a str,
    Option<(&'a str, &'a str)>,
);

const CASH: Line = ("cash", None, "100", "0", None);
const EQUITY: Line = ("paid-in-capital", None, "0", "100", None);
const RECEIVABLE: Line = (
    "accounts-receivable",
    Some("p1"),
    "100",
    "0",
    Some(("INV-101", "2026-11-12")),
);

fn books() -> World {
    let w = world();
    contact(&w);
    w
}

pub(crate) fn contact(w: &World) {
    sql(
        &w.db,
        "INSERT INTO contacts (company_id, id, name_id, kind) VALUES ('co1', 'p1', 'Budi', 'customer')",
    )
    .unwrap();
}

fn json(w: &World, lines: &[Line]) -> String {
    let rows: Vec<String> = lines
        .iter()
        .map(|&(account, party, debit, credit, document)| {
            let row = lines_json(&w.db, &[(account, party, debit, credit)]);
            let row = &row[1..row.len() - 1];
            match document {
                Some((reference, date)) => format!(
                    r#"{},"document_ref":"{reference}","document_date":"{date}"}}"#,
                    &row[..row.len() - 1]
                ),
                None => row.to_string(),
            }
        })
        .collect();
    format!("[{}]", rows.join(","))
}

/// A saved opening draft; returns its version.
pub(crate) fn opening(w: &World, id: &str, cut_off: &str, lines: &[Line]) -> i64 {
    let roles = roles(Permission::DraftCreate);
    let ids = Ids {
        command: &format!("cmd-{id}"),
        entry: id,
    };
    let json = json(w, lines);
    batch(
        &w.db,
        &journal::create_opening(
            &act(&w.prep, &roles),
            &ids,
            &header(cut_off),
            &Lines {
                json: &json,
                count: lines.len() as i64,
            },
            &keyed(
                &snap(&w.db, cut_off, &json),
                &format!("create-{id}-0123456789abcdef"),
            ),
        ),
    )
    .expect(id);
    version_of(&w.db, "journal_entries", "co1", id)
}

/// A saved manual draft of 10 rupiah; returns its version.
fn manual(w: &World, id: &str, date: &str) -> i64 {
    let lines = json(
        w,
        &[
            ("cash", None, "10", "0", None),
            ("revenue", None, "0", "10", None),
        ],
    );
    make_draft(w, id, date, &lines, 2).expect(id);
    version_of(&w.db, "journal_entries", "co1", id)
}

fn record(w: &World, id: &str, date: &str) {
    let version = manual(w, id, date);
    post(w, id, version).expect(id);
}

fn record_opening(w: &World, id: &str, cut_off: &str) {
    let version = opening(w, id, cut_off, &[CASH, EQUITY]);
    post(w, id, version).expect(id);
}

fn record_reversal(w: &World, original: &str, id: &str, date: &str) {
    reverse_on(w, original, id, date).expect(id);
    post(w, id, 1).expect(id);
}

/// Direct SQL is refused by a trigger whose message holds `message`.
fn refused_by_trigger(w: &World, id: &str, message: &str) {
    let found = promote_next(w, id).expect_err(id).to_string();
    assert!(found.contains(message), "{id}: {found}");
}

fn active(w: &World) -> Vec<Vec<String>> {
    query(&w.db, &journal::active_opening("co1"))
}

fn first_blocking(w: &World) -> Vec<Vec<String>> {
    query(&w.db, &journal::first_blocking_date("co1"))
}

#[test]
fn a_set_posts_with_its_documents_and_its_reversal_keeps_them_on_the_cut_off() {
    let w = books();
    assert!(active(&w).is_empty());
    let version = opening(&w, "o1", "2026-11-30", &[RECEIVABLE, EQUITY]);
    post(&w, "o1", version).expect("opening");
    assert_eq!(
        text(
            &w.db,
            "SELECT source_type || '/' || source_id || '/' || status FROM journal_entries WHERE id = 'o1'"
        ),
        "opening/o1/posted"
    );
    assert_eq!(active(&w), [["o1", "2026-11-30"]]);
    assert_eq!(stored(&w.db), summed(&w.db));

    record_reversal(&w, "o1", "r1", "2026-11-30");
    assert!(active(&w).is_empty());
    assert_eq!(
        text(
            &w.db,
            "SELECT document_ref || ' ' || document_date || ' ' || credit_idr FROM journal_lines
             WHERE journal_entry_id = 'r1' AND line_no = 1"
        ),
        "INV-101 2026-11-12 100"
    );
    assert_eq!(stored(&w.db), summed(&w.db));
    let nets = count(
        &w.db,
        "SELECT count(*) FROM account_month_totals WHERE debit_idr <> credit_idr",
    );
    assert_eq!(nets, 0, "the pair nets to zero");
}

#[test]
fn one_set_is_active_and_a_reversed_one_can_be_replaced() {
    let w = books();
    // Two sets drafted side by side: the batches run one after the other, so one wins.
    let first = opening(&w, "o1", "2026-11-30", &[CASH, EQUITY]);
    let second = opening(&w, "o2", "2026-10-31", &[CASH, EQUITY]);
    post(&w, "o1", first).expect("first");
    expect_guard(post(&w, "o2", second), "opening");
    refused_by_trigger(&w, "o2", "an opening set is already posted");

    // Reverse and replace: the replacement waits for the reversal's post and may move the cut-off.
    reverse_on(&w, "o1", "r1", "2026-11-30").expect("reversal draft");
    expect_guard(post(&w, "o2", second), "opening");
    post(&w, "r1", 1).expect("reversal");
    post(&w, "o2", second).expect("replacement");
    assert_eq!(active(&w), [["o2", "2026-10-31"]]);
}

#[test]
fn a_cut_off_may_not_reach_a_posted_journal() {
    let w = books();
    assert!(first_blocking(&w).is_empty());
    record(&w, "j1", "2026-12-05");
    assert_eq!(first_blocking(&w), [["2026-12-05"]]);
    for (id, cut_off) in [("on", "2026-12-05"), ("past", "2026-12-10")] {
        let version = opening(&w, id, cut_off, &[CASH, EQUITY]);
        expect_guard(post(&w, id, version), "opening-date");
        refused_by_trigger(&w, id, "already posted on or before the cut-off");
    }
    record_opening(&w, "before", "2026-12-04");
}

#[test]
fn a_reversed_pair_blocks_only_until_both_halves_are_dated() {
    let w = books();
    // Reversed on the same day: nothing stands in the way of any cut-off.
    record(&w, "j1", "2026-11-05");
    record_reversal(&w, "j1", "r1", "2026-11-05");
    assert!(first_blocking(&w).is_empty());

    // Reversed later: a cut-off between the two dates would keep the journal and not its reversal.
    record(&w, "j2", "2026-11-10");
    record_reversal(&w, "j2", "r2", "2026-12-10");
    assert_eq!(first_blocking(&w), [["2026-11-10"]]);
    for cut_off in ["2026-11-10", "2026-11-30", "2026-12-09"] {
        let version = opening(&w, cut_off, cut_off, &[CASH, EQUITY]);
        expect_guard(post(&w, cut_off, version), "opening-date");
        refused_by_trigger(&w, cut_off, "already posted on or before the cut-off");
    }
    record_opening(&w, "after-both", "2026-12-10");

    // A reversal dated before its original stands in the way from its own date.
    let w = books();
    record(&w, "j3", "2026-12-20");
    record_reversal(&w, "j3", "r3", "2026-12-01");
    assert_eq!(first_blocking(&w), [["2026-12-01"]]);
    let version = opening(&w, "o1", "2026-12-01", &[CASH, EQUITY]);
    expect_guard(post(&w, "o1", version), "opening-date");
    record_opening(&w, "o2", "2026-11-30");
}

#[test]
fn ordinary_journals_are_dated_after_the_cut_off() {
    let w = books();
    // Drafted before the set exists: the older journal loses to the set that posts first.
    let older = manual(&w, "older", "2026-11-30");
    record_opening(&w, "o1", "2026-11-30");
    expect_guard(post(&w, "older", older), "cutoff");
    refused_by_trigger(&w, "older", "not after the opening cut-off");
    record(&w, "next-day", "2026-12-01");

    // The reversal of an ordinary journal is ordinary too.
    reverse_on(&w, "next-day", "early", "2026-11-30").expect("reversal draft");
    expect_guard(post(&w, "early", 1), "cutoff");
    refused_by_trigger(&w, "early", "not after the opening cut-off");

    // Without an active set the older journal posts again.
    let w = books();
    record_opening(&w, "o1", "2026-11-30");
    record_reversal(&w, "o1", "r1", "2026-11-30");
    record(&w, "older", "2026-11-15");
    // And the other way round: once it is posted, the set cannot reach it.
    let version = opening(&w, "o2", "2026-11-30", &[CASH, EQUITY]);
    expect_guard(post(&w, "o2", version), "opening-date");
}

#[test]
fn the_reversal_of_a_set_is_dated_on_its_cut_off() {
    let w = books();
    record_opening(&w, "o1", "2026-11-30");
    reverse_on(&w, "o1", "r1", "2026-12-12").expect("the draft is only refused at post");
    refused_by_trigger(&w, "r1", "carries its date");
    let error = post(&w, "r1", 1).expect_err("post").to_string();
    assert!(error.contains("carries its date"), "{error}");
}

#[test]
fn documents_belong_to_receivable_and_payable_opening_lines() {
    let w = books();
    let missing = "needs a contact and a document";
    let extra = "only a receivable or payable opening line";
    let cases: [(&str, Line, &str); 5] = [
        (
            "no-document",
            ("accounts-receivable", Some("p1"), "100", "0", None),
            missing,
        ),
        (
            "no-contact",
            ("accounts-receivable", None, "100", "0", RECEIVABLE.4),
            missing,
        ),
        (
            "late-document",
            (
                "accounts-receivable",
                Some("p1"),
                "100",
                "0",
                Some(("INV-9", "2026-12-01")),
            ),
            missing,
        ),
        (
            "cash-document",
            ("cash", None, "100", "0", RECEIVABLE.4),
            extra,
        ),
        (
            "cash-contact",
            ("cash", Some("p1"), "100", "0", None),
            extra,
        ),
    ];
    for (id, line, message) in cases {
        opening(&w, id, "2026-11-30", &[line, EQUITY]);
        refused_by_trigger(&w, id, message);
    }

    // A manual line has no document.
    let lines = json(
        &w,
        &[
            ("cash", None, "10", "0", RECEIVABLE.4),
            ("revenue", None, "0", "10", None),
        ],
    );
    make_draft(&w, "manual", "2026-12-11", &lines, 2).unwrap();
    refused_by_trigger(&w, "manual", "a manual journal line has no document");

    // A reversal keeps the documents: the swap check of 0004 does not see them.
    let version = opening(&w, "o1", "2026-11-30", &[RECEIVABLE, EQUITY]);
    post(&w, "o1", version).unwrap();
    reverse_on(&w, "o1", "r1", "2026-11-30").unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET document_ref = 'INV-999' WHERE journal_entry_id = 'r1' AND line_no = 1",
    )
    .unwrap();
    refused_by_trigger(&w, "r1", "keeps the documents of the original");
}

#[test]
fn a_document_changed_behind_the_revision_does_not_post() {
    for change in ["document_ref = 'INV-999'", "document_date = '2026-11-01'"] {
        let w = books();
        let version = opening(&w, "o1", "2026-11-30", &[RECEIVABLE, EQUITY]);
        sql(
            &w.db,
            &format!(
                "UPDATE journal_lines SET {change} WHERE journal_entry_id = 'o1' AND line_no = 1"
            ),
        )
        .unwrap();
        expect_guard(post(&w, "o1", version), "revision");
    }
}

#[test]
fn a_post_stays_under_fifty_statements() {
    let w = books();
    let roles = roles(Permission::JournalPost);
    let ids = Ids {
        command: "c",
        entry: "o1",
    };
    let command = PostCommand {
        ids: &ids,
        version: 1,
        settings_version: 1,
        key: "k",
        draft_roles: &roles,
    };
    assert_eq!(journal::post(&act(&w.review, &roles), &command).len(), 24);
}

#[test]
fn the_column_checks_hold_for_any_writer() {
    let w = books();
    opening(&w, "o1", "2026-11-30", &[RECEIVABLE, EQUITY]);
    for bad in [
        "document_ref = ''",
        "document_ref = printf('%061d', 1)",
        "document_date = '2026-02-30'",
        "document_date = '2026-2-3'",
    ] {
        let found = sql(
            &w.db,
            &format!(
                "UPDATE journal_lines SET {bad} WHERE journal_entry_id = 'o1' AND line_no = 1"
            ),
        );
        assert!(found.is_err(), "{bad}");
    }
}

/// 0010 goes to a company that already has posted journals: nothing changes for them, and a set may
/// only take a cut-off before the first one.
#[test]
fn migration_0010_leaves_posted_books_as_they_are() {
    let w = world_on(open_before_opening());
    // As the Worker before 0010 wrote them.
    w.db.execute_batch(
        "INSERT INTO periods (company_id, period_year, period_month) VALUES ('co1', 2026, 12);
         INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at)
           VALUES ('co1', 'old', 'draft', '2026-12-05', 2026, 12, 'manual', 'id-co1-preparer', '2026-12-05T00:00:00.000Z');
         INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot)
           SELECT 'co1', 'old', row_number() OVER (ORDER BY id), id, CASE id WHEN 'cash' THEN 10 ELSE 0 END,
             CASE id WHEN 'cash' THEN 0 ELSE 10 END, row_version, code, name_id
           FROM accounts WHERE company_id = 'co1' AND id IN ('cash', 'revenue');
         UPDATE journal_entries SET status = 'posted', posted_by = 'id-co1-reviewer', posted_at = '2026-12-05T01:00:00.000Z',
           self_posted = 0, ledger_seq = 1, row_version = 2 WHERE company_id = 'co1' AND id = 'old';
         UPDATE ledger_counters SET last_seq = 1 WHERE company_id = 'co1';",
    )
    .unwrap();
    w.db.execute_batch(crate::journal::OPENING_MIGRATION_SQL)
        .unwrap();
    assert_eq!(
        count(
            &w.db,
            "SELECT count(*) FROM journal_lines WHERE document_ref IS NULL AND document_date IS NULL"
        ),
        2
    );
    contact(&w);
    assert_eq!(first_blocking(&w), [["2026-12-05"]]);
    record(&w, "still", "2026-12-06");
    let late = opening(&w, "late", "2026-12-05", &[CASH, EQUITY]);
    expect_guard(post(&w, "late", late), "opening-date");
    record_opening(&w, "fits", "2026-12-04");
}

#[test]
fn no_opening_read_or_guard_scans_the_journals() {
    let w = books();
    record(&w, "j1", "2026-12-05");
    let roles = roles(Permission::JournalPost);
    let ids = Ids {
        command: "c",
        entry: "j1",
    };
    let command = PostCommand {
        ids: &ids,
        version: 1,
        settings_version: 1,
        key: "k",
        draft_roles: &roles,
    };
    let statements: [Stmt; 4] = [
        journal::active_opening("co1"),
        journal::first_blocking_date("co1"),
        journal::opening_sets("co1"),
        journal::post_check(&act(&w.review, &roles), &command),
    ];
    for statement in statements {
        let plan = query(
            &w.db,
            &stmt(
                format!("EXPLAIN QUERY PLAN {}", statement.sql),
                statement.params,
            ),
        );
        let steps: Vec<&str> = plan.iter().map(|row| row[3].as_str()).collect();
        for step in &steps {
            // Every alias of `journal_entries` and `journal_lines` in these reads and guards.
            // `j` is also the alias of a `json_each`, which is a scan of the bound text.
            let scanned = step
                .strip_prefix("SCAN ")
                .filter(|rest| !rest.contains("VIRTUAL TABLE"))
                .and_then(|rest| rest.split(' ').next());
            assert!(
                !matches!(scanned, Some("e" | "l" | "h" | "j" | "m" | "o" | "r" | "s")),
                "{}\n{steps:#?}",
                statement.sql
            );
        }
        // The active set is found by its source, never by walking the journals of a date range.
        for step in &steps {
            assert!(
                !(step.starts_with("SEARCH o ") && step.contains("entry_date")),
                "{}\n{steps:#?}",
                statement.sql
            );
        }
    }
}
