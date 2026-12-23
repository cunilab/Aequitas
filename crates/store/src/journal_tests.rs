//! Tests for migration 0004 and the journal batches: draft, save, discard, post, reverse, every
//! trigger and every posting guard. Direct SQL stands in for "any other writer".

use crate::batch::{Actor, Param, Stmt, stmt};
use crate::journal::{self, Header, Ids, Key, Lines, NewReversal, PostCommand, Saved};
use crate::testkit::{Member, batch, company, count, member, open, query, text};
use aequitas_core::access::{Permission, role_names_with};
use rusqlite::Connection;

const NOW: &str = "2026-12-11T03:00:00.000Z";
const SNAP: &str = r#"{"status":"draft","ledger_seq":null}"#;

pub(crate) fn keyed<'a>(snapshot: &'a str, key: &'a str) -> Saved<'a> {
    Saved {
        snapshot,
        content_hash: "hash",
        key: Key {
            key,
            request_hash: "request",
        },
    }
}

/// The snapshot of a manual draft, built like the API builds it: names from the accounts and contacts.
pub(crate) fn snap(db: &Connection, entry_date: &str, lines: &str) -> String {
    text(
        db,
        &format!(
            "SELECT json_object('status', 'draft', 'entry_date', '{entry_date}', 'document_date', NULL, 'memo', 'Uji',
               'source_type', 'manual', 'source_id', NULL, 'reversal_of_entry_id', NULL,
               'lines', json((SELECT json_group_array(json_object('line_no', line_no,
                 'account_id', account_id, 'account_code', code, 'account_name', name,
                 'contact_id', contact_id, 'contact_name', contact_name,
                 'debit', debit, 'credit', credit, 'memo', memo,
                 'document_ref', document_ref, 'document_date', document_date))
               FROM (SELECT CAST(j.key AS INTEGER) + 1 AS line_no, a.id AS account_id, a.code AS code, a.name_id AS name,
                       p.id AS contact_id, p.name_id AS contact_name,
                       json_extract(j.value, '$.debit') AS debit, json_extract(j.value, '$.credit') AS credit,
                       COALESCE(json_extract(j.value, '$.memo'), '') AS memo,
                       json_extract(j.value, '$.document_ref') AS document_ref,
                       json_extract(j.value, '$.document_date') AS document_date
                     FROM json_each('{lines}') j
                     JOIN accounts a ON a.company_id = 'co1' AND a.id = json_extract(j.value, '$.account_id')
                     LEFT JOIN contacts p ON p.company_id = 'co1' AND p.id = json_extract(j.value, '$.contact_id')
                     ORDER BY j.key))))"
        ),
    )
}

/// The snapshot of the swapped draft of a posted journal.
fn snap_reversal(db: &Connection, original: &str, entry_date: &str, memo: &str) -> String {
    text(
        db,
        &format!(
            "SELECT json_object('status', 'draft', 'entry_date', '{entry_date}', 'document_date', NULL, 'memo', '{memo}',
               'source_type', 'reversal', 'source_id', '{original}', 'reversal_of_entry_id', '{original}',
               'lines', json((SELECT json_group_array(json_object('line_no', line_no, 'account_id', account_id,
                 'account_code', account_code_snapshot, 'account_name', account_name_snapshot,
                 'contact_id', contact_id, 'contact_name', contact_name_snapshot,
                 'debit', CAST(credit_idr AS TEXT), 'credit', CAST(debit_idr AS TEXT), 'memo', memo,
                 'document_ref', document_ref, 'document_date', document_date))
               FROM (SELECT * FROM journal_lines WHERE company_id = 'co1' AND journal_entry_id = '{original}' ORDER BY line_no))))"
        ),
    )
}

pub(crate) struct World {
    pub(crate) db: Connection,
    pub(crate) prep: Member,
    pub(crate) review: Member,
    pub(crate) manager: Member,
    pub(crate) closer: Member,
    pub(crate) auditor: Member,
}

pub(crate) fn world() -> World {
    world_on(open())
}

pub(crate) fn world_on(db: Connection) -> World {
    company(&db, "co1", "active");
    let prep = member(&db, "co1", "preparer");
    let review = member(&db, "co1", "reviewer");
    let manager = member(&db, "co1", "manager");
    let closer = member(&db, "co1", "closer");
    let auditor = member(&db, "co1", "auditor");
    World {
        db,
        prep,
        review,
        manager,
        closer,
        auditor,
    }
}

pub(crate) fn roles(permission: Permission) -> Vec<&'static str> {
    role_names_with(permission)
}

pub(crate) fn act<'a>(who: &'a Member, roles: &'a [&'static str]) -> Actor<'a> {
    Actor {
        company_id: &who.company,
        session_id: &who.session,
        membership_id: &who.membership,
        identity_id: &who.identity,
        now: NOW,
        roles,
    }
}

pub(crate) fn sql(db: &Connection, statement: &str) -> rusqlite::Result<usize> {
    db.execute(statement, [])
}

fn n(db: &Connection, statement: &str) -> i64 {
    count(db, statement)
}

pub(crate) fn version_of(db: &Connection, table: &str, company: &str, id: &str) -> i64 {
    n(
        db,
        &format!("SELECT row_version FROM {table} WHERE company_id = '{company}' AND id = '{id}'"),
    )
}

fn counter(db: &Connection) -> i64 {
    n(
        db,
        "SELECT last_seq FROM ledger_counters WHERE company_id = 'co1'",
    )
}

pub(crate) fn header(date: &str) -> Header<'_> {
    Header {
        entry_date: date,
        document_date: None,
        period_year: date[0..4].parse().unwrap(),
        period_month: date[5..7].parse().unwrap(),
        memo: "Uji",
    }
}

/// Lines JSON for `(account id, contact id, debit, credit)`, versions read from the database.
pub(crate) fn lines_json(db: &Connection, rows: &[(&str, Option<&str>, &str, &str)]) -> String {
    let items: Vec<String> = rows
        .iter()
        .map(|(account, contact, debit, credit)| {
            let av = n(db, &format!("SELECT row_version FROM accounts WHERE company_id = 'co1' AND id = '{account}'"));
            let (cid, cv) = match contact {
                Some(id) => (
                    format!("\"{id}\""),
                    n(db, &format!("SELECT row_version FROM contacts WHERE company_id = 'co1' AND id = '{id}'")).to_string(),
                ),
                None => ("null".to_string(), "null".to_string()),
            };
            format!(
                r#"{{"account_id":"{account}","account_version":"{av}","contact_id":{cid},"contact_version":{cv},"debit":"{debit}","credit":"{credit}","memo":""}}"#
            )
        })
        .collect();
    format!("[{}]", items.join(","))
}

fn two_lines(db: &Connection) -> String {
    lines_json(
        db,
        &[
            ("bank-fees", None, "50000", "0"),
            ("cash", None, "0", "50000"),
        ],
    )
}

pub(crate) fn make_draft(
    w: &World,
    id: &str,
    date: &str,
    lines: &str,
    count: i64,
) -> rusqlite::Result<Vec<Vec<String>>> {
    let roles = roles(Permission::DraftCreate);
    let ids = Ids {
        command: &format!("cmd-{id}"),
        entry: id,
    };
    batch(
        &w.db,
        &journal::create_draft(
            &act(&w.prep, &roles),
            &ids,
            &header(date),
            &Lines { json: lines, count },
            &keyed(
                &snap(&w.db, date, lines),
                &format!("create-{id}-0123456789abcdef"),
            ),
        ),
    )
}

fn draft(w: &World, id: &str) -> i64 {
    make_draft(w, id, "2026-12-11", &two_lines(&w.db), 2).unwrap();
    version_of(&w.db, "journal_entries", "co1", id)
}

fn post_as(
    w: &World,
    who: &Member,
    id: &str,
    version: i64,
    key: &str,
) -> rusqlite::Result<Vec<Vec<String>>> {
    let post_roles = roles(Permission::JournalPost);
    let draft_roles = roles(Permission::DraftCreate);
    let command = format!("post-{id}-{key}");
    let ids = Ids {
        command: &command,
        entry: id,
    };
    let settings = n(
        &w.db,
        "SELECT row_version FROM ledger_settings WHERE company_id = 'co1'",
    );
    batch(
        &w.db,
        &journal::post(
            &act(who, &post_roles),
            &PostCommand {
                ids: &ids,
                version,
                settings_version: settings,
                key,
                draft_roles: &draft_roles,
            },
        ),
    )
}

pub(crate) fn post(w: &World, id: &str, version: i64) -> rusqlite::Result<Vec<Vec<String>>> {
    post_as(w, &w.review, id, version, &format!("key-{id}-0123456789"))
}

fn failed_guard(error: rusqlite::Error) -> String {
    let text = error.to_string();
    text.split("guard:").nth(1).map_or(text.clone(), |tail| {
        tail.split(|c: char| !c.is_ascii_alphanumeric() && c != '-')
            .next()
            .unwrap_or("")
            .to_string()
    })
}

pub(crate) fn expect_guard(result: rusqlite::Result<Vec<Vec<String>>>, name: &str) {
    match result {
        Ok(rows) => panic!("expected guard {name}, got {rows:?}"),
        Err(error) => assert_eq!(failed_guard(error), name),
    }
}

fn status_of(db: &Connection, id: &str) -> String {
    text(
        db,
        &format!("SELECT status FROM journal_entries WHERE company_id = 'co1' AND id = '{id}'"),
    )
}

fn assertions_left(db: &Connection) -> i64 {
    n(db, "SELECT count(*) FROM posting_assertions")
}

#[test]
fn a_draft_has_no_number_and_leaves_the_counter_alone() {
    let w = world();
    let rows = make_draft(&w, "j1", "2026-12-11", &two_lines(&w.db), 2).unwrap();
    assert_eq!(rows[0][..2], ["j1".to_string(), "draft".to_string()]);
    assert_eq!(rows[0][3], "NULL");
    assert_eq!(counter(&w.db), 0);
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_lines WHERE journal_entry_id = 'j1'"
        ),
        2
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_versions WHERE entry_id = 'j1' AND action = 'create'"
        ),
        1
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE target = 'j1' AND action = 'journal_create'"
        ),
        1
    );
    assert_eq!(assertions_left(&w.db), 0);
    // Line names are copied from the accounts.
    assert_eq!(
        text(
            &w.db,
            "SELECT account_code_snapshot || ' ' || account_name_snapshot FROM journal_lines WHERE journal_entry_id = 'j1' AND line_no = 2"
        ),
        "1-1010 Kas"
    );
}

#[test]
fn a_draft_may_be_unbalanced_short_or_empty() {
    let w = world();
    let one = lines_json(&w.db, &[("cash", None, "10", "0")]);
    make_draft(&w, "j-one", "2026-12-11", &one, 1).unwrap();
    make_draft(&w, "j-none", "2026-12-11", "[]", 0).unwrap();
    assert_eq!(status_of(&w.db, "j-one"), "draft");
}

#[test]
fn line_totals_are_the_count_and_sums_a_post_checks_in_the_worker() {
    let w = world();
    let totals = |id: &str| crate::testkit::query(&w.db, &crate::journal::line_totals("co1", id));
    let two = two_lines(&w.db);
    make_draft(&w, "j-two", "2026-12-11", &two, 2).unwrap();
    let one = lines_json(&w.db, &[("cash", None, "10", "0")]);
    make_draft(&w, "j-one", "2026-12-11", &one, 1).unwrap();
    make_draft(&w, "j-none", "2026-12-11", "[]", 0).unwrap();
    let two_rows = totals("j-two");
    assert_eq!(two_rows.len(), 1);
    assert_eq!(two_rows[0][0], "2");
    assert_eq!(
        two_rows[0][1], two_rows[0][2],
        "a balanced draft has equal totals"
    );
    assert_ne!(two_rows[0][1], "0");
    assert_eq!(
        totals("j-one"),
        vec![vec!["1".to_string(), "10".into(), "0".into()]]
    );
    assert_eq!(
        totals("j-none"),
        vec![vec!["0".to_string(), "0".into(), "0".into()]]
    );
    assert_eq!(
        totals("missing"),
        vec![vec!["0".to_string(), "0".into(), "0".into()]]
    );
}

#[test]
fn drafting_is_for_drafters_only() {
    let w = world();
    let rows = roles(Permission::DraftCreate);
    for (who, name) in [
        (&w.review, "reviewer"),
        (&w.closer, "closer"),
        (&w.auditor, "auditor"),
    ] {
        let ids = Ids {
            command: &format!("c-{name}"),
            entry: &format!("e-{name}"),
        };
        let result = batch(
            &w.db,
            &journal::create_draft(
                &act(who, &rows),
                &ids,
                &header("2026-12-11"),
                &Lines {
                    json: "[]",
                    count: 0,
                },
                &keyed(SNAP, "k-auth-0123456789abcdef"),
            ),
        );
        expect_guard(result, "auth");
    }
    assert_eq!(n(&w.db, "SELECT count(*) FROM journal_entries"), 0);
}

#[test]
fn lines_with_a_foreign_missing_inactive_or_changed_reference_roll_the_draft_back() {
    let w = world();
    company(&w.db, "co2", "active");
    let foreign = "5-foreign";
    sql(&w.db, &format!("INSERT INTO accounts (company_id, id, code, name_id, kind) VALUES ('co2', '{foreign}', '9-9999', 'Asing', 'asset')")).unwrap();
    // The other company's account id is simply not found in this company.
    let json = r#"[{"account_id":"5-foreign","account_version":"1","contact_id":null,"contact_version":null,"debit":"5","credit":"0","memo":""}]"#;
    expect_guard(make_draft(&w, "x1", "2026-12-11", json, 1), "references");
    let missing = r#"[{"account_id":"nope","account_version":"1","contact_id":null,"contact_version":null,"debit":"5","credit":"0","memo":""}]"#;
    expect_guard(make_draft(&w, "x2", "2026-12-11", missing, 1), "references");
    // Stale account version.
    let stale = two_lines(&w.db);
    sql(&w.db, "UPDATE accounts SET name_id = 'Kas besar', row_version = row_version + 1 WHERE company_id = 'co1' AND id = 'cash'").unwrap();
    expect_guard(make_draft(&w, "x3", "2026-12-11", &stale, 2), "references");
    // Archived account.
    let fresh = two_lines(&w.db);
    sql(&w.db, "UPDATE accounts SET status = 'archived', row_version = row_version + 1 WHERE company_id = 'co1' AND id = 'bank-fees'").unwrap();
    expect_guard(make_draft(&w, "x4", "2026-12-11", &fresh, 2), "references");
    // A contact of another company.
    sql(&w.db, "INSERT INTO contacts (company_id, id, name_id, kind) VALUES ('co2', 'p-foreign', 'Asing', 'customer')").unwrap();
    let with_foreign_contact = r#"[{"account_id":"cash","account_version":"1","contact_id":"p-foreign","contact_version":1,"debit":"5","credit":"0","memo":""}]"#;
    expect_guard(
        make_draft(&w, "x5", "2026-12-11", with_foreign_contact, 1),
        "references",
    );
    assert_eq!(n(&w.db, "SELECT count(*) FROM journal_entries"), 0);
    assert_eq!(n(&w.db, "SELECT count(*) FROM journal_lines"), 0);
    assert_eq!(assertions_left(&w.db), 0);
}

#[test]
fn save_replaces_lines_and_keeps_a_version_for_each_save() {
    let w = world();
    let v1 = draft(&w, "j1");
    let rows = roles(Permission::DraftCreate);
    let json = lines_json(
        &w.db,
        &[
            ("bank-fees", None, "70000", "0"),
            ("cash", None, "0", "70000"),
            ("bank", None, "5", "0"),
        ],
    );
    let ids = Ids {
        command: "save-1",
        entry: "j1",
    };
    let out = batch(
        &w.db,
        &journal::save_draft(
            &act(&w.prep, &rows),
            &ids,
            v1,
            &header("2026-12-12"),
            Some(&Lines {
                json: &json,
                count: 3,
            }),
            &keyed(
                &snap(&w.db, "2026-12-12", &json),
                "k-save1-0123456789abcdef",
            ),
        ),
    )
    .unwrap();
    assert_eq!(out[0][1], "draft");
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_lines WHERE journal_entry_id = 'j1'"
        ),
        3
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT entry_date FROM journal_entries WHERE id = 'j1'"
        ),
        "2026-12-12"
    );
    assert_eq!(version_of(&w.db, "journal_entries", "co1", "j1"), v1 + 1);
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_versions WHERE entry_id = 'j1'"
        ),
        2
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE target = 'j1' AND action = 'journal_save'"
        ),
        1
    );
    assert!(
        text(
            &w.db,
            "SELECT before_json FROM customer_audit WHERE target = 'j1' AND action = 'journal_save'"
        )
        .contains("draft")
    );
    // The same version again is stale and changes nothing.
    let again = Ids {
        command: "save-2",
        entry: "j1",
    };
    expect_guard(
        batch(
            &w.db,
            &journal::save_draft(
                &act(&w.prep, &rows),
                &again,
                v1,
                &header("2026-12-13"),
                None,
                &keyed(SNAP, "k-stale-0123456789abcdef"),
            ),
        ),
        "draft",
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT entry_date FROM journal_entries WHERE id = 'j1'"
        ),
        "2026-12-12"
    );
}

#[test]
fn only_the_author_saves_or_discards_and_a_failed_save_keeps_the_old_lines() {
    let w = world();
    let v1 = draft(&w, "j1");
    let draft_roles = roles(Permission::DraftCreate);
    let manager = &w.manager;
    let ids = Ids {
        command: "save-other",
        entry: "j1",
    };
    expect_guard(
        batch(
            &w.db,
            &journal::save_draft(
                &act(manager, &draft_roles),
                &ids,
                v1,
                &header("2026-12-12"),
                Some(&Lines {
                    json: "[]",
                    count: 0,
                }),
                &keyed(SNAP, "k-other-0123456789abcdef"),
            ),
        ),
        "author",
    );
    let discard_roles = roles(Permission::DraftDiscardOwn);
    let ids = Ids {
        command: "discard-other",
        entry: "j1",
    };
    expect_guard(
        batch(
            &w.db,
            &journal::discard_draft(
                &act(manager, &discard_roles),
                &ids,
                v1,
                "x",
                &keyed(SNAP, "k-discard-other-0123456789abcdef"),
            ),
        ),
        "author",
    );
    // A save whose lines do not all land is rolled back, old lines included.
    let bad = r#"[{"account_id":"nope","account_version":"1","contact_id":null,"contact_version":null,"debit":"5","credit":"0","memo":""}]"#;
    let ids = Ids {
        command: "save-bad",
        entry: "j1",
    };
    expect_guard(
        batch(
            &w.db,
            &journal::save_draft(
                &act(&w.prep, &draft_roles),
                &ids,
                v1,
                &header("2026-12-12"),
                Some(&Lines {
                    json: bad,
                    count: 1,
                }),
                &keyed(SNAP, "k-save-bad-0123456789abcdef"),
            ),
        ),
        "references",
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_lines WHERE journal_entry_id = 'j1'"
        ),
        2
    );
    assert_eq!(version_of(&w.db, "journal_entries", "co1", "j1"), v1);
}

#[test]
fn discard_is_terminal_with_a_reason_and_a_version() {
    let w = world();
    let v1 = draft(&w, "j1");
    let rows = roles(Permission::DraftDiscardOwn);
    let ids = Ids {
        command: "discard-1",
        entry: "j1",
    };
    batch(
        &w.db,
        &journal::discard_draft(
            &act(&w.prep, &rows),
            &ids,
            v1,
            "salah input",
            &keyed(SNAP, "k-discard1-0123456789abcdef"),
        ),
    )
    .unwrap();
    assert_eq!(status_of(&w.db, "j1"), "discarded");
    assert_eq!(
        text(
            &w.db,
            "SELECT reason FROM journal_versions WHERE entry_id = 'j1' AND action = 'discard'"
        ),
        "salah input"
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE target = 'j1' AND action = 'journal_discard'"
        ),
        1
    );
    // No way back: not through the batch, not through direct SQL.
    let v2 = version_of(&w.db, "journal_entries", "co1", "j1");
    let ids = Ids {
        command: "discard-2",
        entry: "j1",
    };
    expect_guard(
        batch(
            &w.db,
            &journal::discard_draft(
                &act(&w.prep, &rows),
                &ids,
                v2,
                "x",
                &keyed(SNAP, "k-discard2-0123456789abcdef"),
            ),
        ),
        "draft",
    );
    assert!(sql(&w.db, "UPDATE journal_entries SET status = 'draft', row_version = row_version + 1 WHERE id = 'j1'").is_err());
    expect_guard(post(&w, "j1", v2), "draft");
    assert_eq!(counter(&w.db), 0);
}

#[test]
fn posting_promotes_the_saved_draft_and_gives_the_next_number() {
    let w = world();
    let v1 = draft(&w, "j1");
    let rows = post(&w, "j1", v1).unwrap();
    assert_eq!(rows[0][..2], ["j1".to_string(), "posted".to_string()]);
    assert_eq!(rows[0][3], "1");
    assert_eq!(rows[0][5], "0", "someone else posted it: not self-approved");
    assert_eq!(counter(&w.db), 1);
    assert_eq!(
        n(&w.db, "SELECT count(*) FROM journal_entries"),
        1,
        "no second header"
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM post_receipts WHERE entry_id = 'j1' AND ledger_seq = 1"
        ),
        1
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE target = 'j1' AND action = 'journal_post'"
        ),
        1
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT json_extract(snapshot_json, '$.ledger_seq') FROM journal_versions WHERE entry_id = 'j1' AND action = 'post'"
        ),
        "1"
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT posted_by FROM journal_entries WHERE id = 'j1'"
        ),
        w.review.identity
    );
    assert_eq!(assertions_left(&w.db), 0);
    // Posting twice does nothing the second time: it is no longer a draft, and no number is used.
    expect_guard(
        post_as(&w, &w.review, "j1", v1, "key-other-0123456789"),
        "draft",
    );
    assert_eq!(counter(&w.db), 1);
}

#[test]
fn numbers_stay_contiguous_after_a_mix_of_failed_and_successful_posts() {
    let w = world();
    let mut expected = 0;
    for round in 0..6 {
        let id = format!("j{round}");
        let v = draft(&w, &id);
        if round % 2 == 1 {
            // A failing post: wrong version, then a locked month, then the author posting.
            expect_guard(post(&w, &id, v + 7), "draft");
            sql(&w.db, "UPDATE periods SET status = 'locked'").unwrap();
            expect_guard(post(&w, &id, v), "period");
            sql(&w.db, "UPDATE periods SET status = 'open'").unwrap();
            expect_guard(post_as(&w, &w.prep, &id, v, "key-self-0123456789"), "auth");
            assert_eq!(counter(&w.db), expected);
        } else {
            let out = post(&w, &id, v).unwrap();
            expected += 1;
            assert_eq!(out[0][3], expected.to_string());
        }
    }
    assert_eq!(counter(&w.db), expected);
    let seqs: Vec<i64> = query(
        &w.db,
        &stmt(
            "SELECT ledger_seq FROM journal_entries WHERE status = 'posted' ORDER BY ledger_seq",
            vec![],
        ),
    )
    .into_iter()
    .map(|row| row[0].parse().unwrap())
    .collect();
    assert_eq!(seqs, (1..=expected).collect::<Vec<_>>());
}

#[test]
fn a_locked_month_blocks_the_post_but_not_drafting() {
    let w = world();
    sql(&w.db, "INSERT INTO periods (company_id, period_year, period_month, status) VALUES ('co1', 2026, 11, 'locked')").unwrap();
    let json = two_lines(&w.db);
    make_draft(&w, "late", "2026-11-30", &json, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "late");
    expect_guard(post(&w, "late", v), "period");
    // Reopened, it posts. A month with no row at all is open.
    sql(
        &w.db,
        "UPDATE periods SET status = 'open' WHERE period_month = 11",
    )
    .unwrap();
    post(&w, "late", v).unwrap();
    make_draft(&w, "older", "2026-02-10", &json, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "older");
    post(&w, "older", v).unwrap();
    assert_eq!(counter(&w.db), 2);
}

#[test]
fn unbalanced_or_short_journals_do_not_post() {
    let w = world();
    let skewed = lines_json(
        &w.db,
        &[
            ("bank-fees", None, "50000", "0"),
            ("cash", None, "0", "40000"),
        ],
    );
    make_draft(&w, "skew", "2026-12-11", &skewed, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "skew");
    expect_guard(post(&w, "skew", v), "balance");
    let one = lines_json(&w.db, &[("cash", None, "5", "0")]);
    make_draft(&w, "one", "2026-12-11", &one, 1).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "one");
    expect_guard(post(&w, "one", v), "balance");
    make_draft(&w, "none", "2026-12-11", "[]", 0).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "none");
    expect_guard(post(&w, "none", v), "balance");
    assert_eq!(counter(&w.db), 0);
}

#[test]
fn account_and_contact_references_are_checked_at_post() {
    let w = world();
    sql(&w.db, "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co1', 'kas-kecil', '1-1011', 'Kas kecil', 'asset', NULL)").unwrap();
    sql(&w.db, "INSERT INTO contacts (company_id, id, name_id, kind) VALUES ('co1', 'p1', 'Budi', 'customer')").unwrap();
    let ok = two_lines(&w.db);
    // Archived after drafting.
    let v = draft(&w, "arch");
    sql(&w.db, "UPDATE accounts SET status = 'archived', row_version = row_version + 1 WHERE id = 'bank-fees'").unwrap();
    expect_guard(post(&w, "arch", v), "references");
    sql(&w.db, "UPDATE accounts SET status = 'active', row_version = row_version + 1 WHERE id = 'bank-fees'").unwrap();
    // Even reactivated, the line saw an older version: the draft must be saved again.
    expect_guard(post(&w, "arch", v), "references");
    let rows = roles(Permission::DraftCreate);
    let fresh = lines_json(
        &w.db,
        &[
            ("bank-fees", None, "50000", "0"),
            ("cash", None, "0", "50000"),
        ],
    );
    let ids = Ids {
        command: "resave",
        entry: "arch",
    };
    batch(
        &w.db,
        &journal::save_draft(
            &act(&w.prep, &rows),
            &ids,
            v,
            &header("2026-12-11"),
            Some(&Lines {
                json: &fresh,
                count: 2,
            }),
            &keyed(
                &snap(&w.db, "2026-12-11", &fresh),
                "k-resave-0123456789abcdef",
            ),
        ),
    )
    .unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "arch");
    post(&w, "arch", v).unwrap();
    // A group account (it has a child).
    sql(&w.db, "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co1', 'kas-sub', '1-1012', 'Kas sub', 'asset', 'kas-kecil')").unwrap();
    let group = lines_json(
        &w.db,
        &[("kas-kecil", None, "5", "0"), ("cash", None, "0", "5")],
    );
    make_draft(&w, "grp", "2026-12-11", &group, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "grp");
    expect_guard(post(&w, "grp", v), "references");
    // A control account line has no contact.
    let control = lines_json(
        &w.db,
        &[
            ("accounts-receivable", None, "5", "0"),
            ("revenue", None, "0", "5"),
        ],
    );
    make_draft(&w, "ar", "2026-12-11", &control, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "ar");
    expect_guard(post(&w, "ar", v), "references");
    // A contact archived after drafting.
    let with_contact = lines_json(
        &w.db,
        &[
            ("bank-fees", Some("p1"), "5", "0"),
            ("cash", None, "0", "5"),
        ],
    );
    make_draft(&w, "con", "2026-12-11", &with_contact, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "con");
    sql(
        &w.db,
        "UPDATE contacts SET status = 'archived', row_version = row_version + 1 WHERE id = 'p1'",
    )
    .unwrap();
    expect_guard(post(&w, "con", v), "references");
    let _ = ok;
    assert_eq!(counter(&w.db), 1);
}

#[test]
fn a_manual_journal_cannot_post_to_a_control_account_even_with_a_contact() {
    let w = world();
    sql(&w.db, "INSERT INTO contacts (company_id, id, name_id, kind) VALUES ('co1', 'p1', 'Budi', 'customer')").unwrap();
    let control = lines_json(
        &w.db,
        &[
            ("accounts-receivable", Some("p1"), "5", "0"),
            ("revenue", None, "0", "5"),
        ],
    );
    make_draft(&w, "ar", "2026-12-11", &control, 2).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "ar");
    // The batch guards pass (contact present); the promotion trigger stops it.
    let error = post(&w, "ar", v).unwrap_err().to_string();
    assert!(
        error.contains("a line points at an unusable account or contact"),
        "{error}"
    );
    assert_eq!(counter(&w.db), 0);
}

#[test]
fn maker_checker_and_solo_mode_in_the_batch() {
    let w = world();
    let v = draft(&w, "j1");
    // The author is a preparer: no post right, whatever the setting.
    expect_guard(post_as(&w, &w.prep, "j1", v, "key-prep-0123456789"), "auth");
    // A manager drafts and posts their own: refused by default.
    let manager_roles = roles(Permission::DraftCreate);
    let ids = Ids {
        command: "mgr-draft",
        entry: "m1",
    };
    batch(
        &w.db,
        &journal::create_draft(
            &act(&w.manager, &manager_roles),
            &ids,
            &header("2026-12-11"),
            &Lines {
                json: &two_lines(&w.db),
                count: 2,
            },
            &keyed(
                &snap(&w.db, "2026-12-11", &two_lines(&w.db)),
                "k-mgr-0123456789abcdef",
            ),
        ),
    )
    .unwrap();
    let mv = version_of(&w.db, "journal_entries", "co1", "m1");
    expect_guard(
        post_as(&w, &w.manager, "m1", mv, "key-mgr-0123456789"),
        "maker",
    );
    assert_eq!(counter(&w.db), 0);
    // Solo mode on: the manager may, and it is marked self-approved.
    sql(
        &w.db,
        "UPDATE ledger_settings SET solo_override = 1, row_version = row_version + 1",
    )
    .unwrap();
    let out = post_as(&w, &w.manager, "m1", mv, "key-mgr-0123456789").unwrap();
    assert_eq!(out[0][5], "1");
    assert_eq!(
        text(
            &w.db,
            "SELECT json_extract(snapshot_json, '$.status') FROM journal_versions WHERE entry_id = 'm1' AND action = 'post'"
        ),
        "posted"
    );
    // Solo mode does not let someone without the draft right approve their own draft.
    sql(
        &w.db,
        "UPDATE journal_entries SET status = status WHERE id = 'm1'",
    )
    .unwrap_err();
    // A reviewer posts the preparer's draft in either mode.
    let out = post(&w, "j1", v).unwrap();
    assert_eq!(out[0][5], "0");
    assert_eq!(counter(&w.db), 2);
}

#[test]
fn a_reviewer_who_authored_a_draft_cannot_use_solo_mode_without_the_draft_right() {
    let w = world();
    // Legacy data: a draft recorded under the reviewer's identity.
    sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'old', 'draft', '2026-12-11', 2026, 12, 'manual', '{}', '{NOW}')", w.review.identity)).unwrap();
    let json = two_lines(&w.db);
    sql(&w.db, "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','old',1,'bank-fees',5,0,1,'5-1030','Beban administrasi bank'), ('co1','old',2,'cash',0,5,1,'1-1010','Kas')").unwrap();
    let _ = json;
    sql(
        &w.db,
        "UPDATE ledger_settings SET solo_override = 1, row_version = row_version + 1",
    )
    .unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "old");
    expect_guard(post(&w, "old", v), "maker");
}

#[test]
fn the_actor_must_still_hold_the_right_session_and_subscription() {
    let w = world();
    let v = draft(&w, "j1");
    // Role removed between draft and post.
    sql(
        &w.db,
        &format!(
            "UPDATE membership_roles SET status = 'inactive' WHERE membership_id = '{}'",
            w.review.membership
        ),
    )
    .unwrap();
    expect_guard(post(&w, "j1", v), "auth");
    sql(
        &w.db,
        &format!(
            "UPDATE membership_roles SET status = 'active' WHERE membership_id = '{}'",
            w.review.membership
        ),
    )
    .unwrap();
    // Session revoked.
    sql(
        &w.db,
        &format!(
            "UPDATE sessions SET status = 'revoked' WHERE id = '{}'",
            w.review.session
        ),
    )
    .unwrap();
    expect_guard(post(&w, "j1", v), "auth");
    sql(
        &w.db,
        &format!(
            "UPDATE sessions SET status = 'active' WHERE id = '{}'",
            w.review.session
        ),
    )
    .unwrap();
    // Membership deactivated.
    sql(
        &w.db,
        &format!(
            "UPDATE memberships SET status = 'inactive' WHERE id = '{}'",
            w.review.membership
        ),
    )
    .unwrap();
    expect_guard(post(&w, "j1", v), "auth");
    sql(
        &w.db,
        &format!(
            "UPDATE memberships SET status = 'active' WHERE id = '{}'",
            w.review.membership
        ),
    )
    .unwrap();
    // Subscription: suspended, ended and past due without evidence are not entitled; a recent past-due is.
    for status in ["suspended", "ended"] {
        sql(
            &w.db,
            &format!("UPDATE companies SET status = '{status}' WHERE id = 'co1'"),
        )
        .unwrap();
        expect_guard(post(&w, "j1", v), "auth");
    }
    sql(
        &w.db,
        "UPDATE companies SET status = 'past_due' WHERE id = 'co1'",
    )
    .unwrap();
    expect_guard(post(&w, "j1", v), "auth");
    sql(&w.db, "INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('s1', 'co1', 'active', 'past_due', 'x', 'r', '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z')").unwrap();
    post(&w, "j1", v).unwrap();
    assert_eq!(counter(&w.db), 1);
}

#[test]
fn a_failing_audit_rolls_back_the_counter_and_the_promotion() {
    let w = world();
    let v = draft(&w, "j1");
    // The audit row id is the command id: occupying it makes the last write fail.
    let command = "post-j1-key-j1-0123456789";
    sql(&w.db, &format!("INSERT INTO customer_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id) VALUES ('{command}', 'x', '{NOW}', 'customer', 'x', 'co1', 'other', 'x', 'x')")).unwrap();
    assert!(post(&w, "j1", v).is_err());
    assert_eq!(counter(&w.db), 0, "the failed post gave back its number");
    assert_eq!(status_of(&w.db, "j1"), "draft");
    assert_eq!(n(&w.db, "SELECT count(*) FROM post_receipts"), 0);
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_versions WHERE action = 'post'"
        ),
        0
    );
    assert_eq!(assertions_left(&w.db), 0);
    // The next post still gets number 1.
    let out = post_as(&w, &w.review, "j1", v, "key-retry-0123456789").unwrap();
    assert_eq!(out[0][3], "1");
}

#[test]
fn a_receipt_key_belongs_to_one_post() {
    let w = world();
    let v = draft(&w, "j1");
    post_as(&w, &w.review, "j1", v, "key-shared-0123456789").unwrap();
    let v2 = draft(&w, "j2");
    // The same key again for another draft: the receipt insert collides and the whole batch fails.
    let error = post_as(&w, &w.review, "j2", v2, "key-shared-0123456789")
        .unwrap_err()
        .to_string();
    assert!(
        error.contains("immutable history") || error.contains("UNIQUE"),
        "{error}"
    );
    assert_eq!(status_of(&w.db, "j2"), "draft");
    assert_eq!(counter(&w.db), 1);
    let found = query(&w.db, &journal::receipt("co1", "key-shared-0123456789"));
    assert_eq!(found[0][0], "j1");
    assert_eq!(found[0][3], "1");
    assert!(query(&w.db, &journal::receipt("co2", "key-shared-0123456789")).is_empty());
}

#[test]
fn a_post_that_lost_a_same_key_race_fails_whole_and_the_receipt_is_the_winner() {
    // Two clicks read the draft at the same version, then both write: the second batch must fail
    // whole (draft guard), take no number, and leave a receipt that tells its reader "already posted".
    let w = world();
    let v = draft(&w, "j1");
    let first = post_as(&w, &w.review, "j1", v, "key-race-0123456789").unwrap();
    let second = post_as(&w, &w.review, "j1", v, "key-race-0123456789");
    assert!(second.is_err());
    assert_eq!(counter(&w.db), 1);
    assert_eq!(assertions_left(&w.db), 0);
    assert_eq!(n(&w.db, "SELECT count(*) FROM post_receipts"), 1);
    let receipt = query(&w.db, &journal::receipt("co1", "key-race-0123456789"));
    assert_eq!(receipt[0][0], "j1");
    // The winner's answer and the journal read after the failure agree field for field (the API replays
    // from the header, so these six columns are exactly the replay).
    let after = query(&w.db, &journal::get("co1", "j1"));
    let columns = [
        "id",
        "status",
        "row_version",
        "ledger_seq",
        "posted_at",
        "self_posted",
    ];
    let stored: Vec<String> = columns
        .iter()
        .map(|name| text(&w.db, &format!("SELECT CAST({name} AS TEXT) FROM journal_entries WHERE company_id = 'co1' AND id = 'j1'")))
        .collect();
    assert_eq!(first[0], stored);
    assert!(!after.is_empty());
}

fn post_one(w: &World, id: &str) -> i64 {
    let v = draft(w, id);
    post(w, id, v).unwrap();
    version_of(&w.db, "journal_entries", "co1", id)
}

pub(crate) fn reverse(w: &World, original: &str, id: &str) -> rusqlite::Result<Vec<Vec<String>>> {
    reverse_on(w, original, id, "2026-12-12")
}

pub(crate) fn reverse_on(
    w: &World,
    original: &str,
    id: &str,
    date: &str,
) -> rusqlite::Result<Vec<Vec<String>>> {
    let rows = roles(Permission::DraftCreate);
    let ids = Ids {
        command: &format!("rev-{id}"),
        entry: id,
    };
    batch(
        &w.db,
        &journal::create_reversal(
            &act(&w.prep, &rows),
            &ids,
            &NewReversal {
                original,
                entry_date: date,
                period_year: date[0..4].parse().unwrap(),
                period_month: date[5..7].parse().unwrap(),
                memo: "Pembalikan",
            },
            &keyed(
                &snap_reversal(&w.db, original, date, "Pembalikan"),
                &format!("reverse-{id}-0123456789abcdef"),
            ),
        ),
    )
}

#[test]
fn a_reversal_is_a_new_swapped_draft_and_both_keep_their_numbers() {
    let w = world();
    post_one(&w, "orig");
    let before = text(
        &w.db,
        "SELECT group_concat(x) FROM (SELECT line_no || debit_idr || ':' || credit_idr AS x FROM journal_lines WHERE journal_entry_id = 'orig' ORDER BY line_no)",
    );
    let out = reverse(&w, "orig", "rev").unwrap();
    assert_eq!(out[0][1], "draft");
    assert_eq!(counter(&w.db), 1, "drafting a reversal takes no number");
    assert_eq!(
        text(
            &w.db,
            "SELECT source_type || reversal_of_entry_id || source_id FROM journal_entries WHERE id = 'rev'"
        ),
        "reversalorigorig"
    );
    // Exact swap, with the names of the original.
    assert_eq!(
        text(
            &w.db,
            "SELECT group_concat(x) FROM (SELECT line_no || debit_idr || ':' || credit_idr AS x FROM journal_lines WHERE journal_entry_id = 'rev' ORDER BY line_no)"
        ),
        "10:50000,250000:0"
    );
    assert_eq!(before, "150000:0,20:50000");
    // The original is untouched.
    assert_eq!(status_of(&w.db, "orig"), "posted");
    let v = version_of(&w.db, "journal_entries", "co1", "rev");
    let posted = post(&w, "rev", v).unwrap();
    assert_eq!(posted[0][3], "2");
    assert_eq!(
        text(
            &w.db,
            "SELECT CAST(ledger_seq AS TEXT) FROM journal_entries WHERE id = 'orig'"
        ),
        "1"
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_entries WHERE status = 'posted'"
        ),
        2
    );
}

#[test]
fn reversal_rules_hold_in_the_batch() {
    let w = world();
    // Not posted: still a draft, or discarded.
    draft(&w, "d1");
    expect_guard(reverse(&w, "d1", "r0"), "original");
    post_one(&w, "orig");
    reverse(&w, "orig", "rev").unwrap();
    // A second reversal while one exists, draft or posted.
    expect_guard(reverse(&w, "orig", "rev2"), "reversal");
    let v = version_of(&w.db, "journal_entries", "co1", "rev");
    post(&w, "rev", v).unwrap();
    expect_guard(reverse(&w, "orig", "rev3"), "reversal");
    // A reversal cannot be reversed.
    expect_guard(reverse(&w, "rev", "rev4"), "original");
    // A discarded reversal draft frees the original for a new one.
    post_one(&w, "orig2");
    reverse(&w, "orig2", "rev5").unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "rev5");
    let rows = roles(Permission::DraftDiscardOwn);
    let ids = Ids {
        command: "discard-rev5",
        entry: "rev5",
    };
    batch(
        &w.db,
        &journal::discard_draft(
            &act(&w.prep, &rows),
            &ids,
            v,
            "salah",
            &keyed(SNAP, "k-discard-rev5-0123456789abcdef"),
        ),
    )
    .unwrap();
    reverse(&w, "orig2", "rev6").unwrap();
    // Nothing was written by the refused attempts.
    assert!(
        query(
            &w.db,
            &stmt(
                "SELECT id FROM journal_entries WHERE id IN ('r0','rev2','rev3','rev4')",
                vec![]
            )
        )
        .is_empty()
    );
}

#[test]
fn a_reversal_after_a_rename_posts_with_the_original_names_but_an_archived_account_does_not() {
    let w = world();
    post_one(&w, "orig");
    sql(&w.db, "UPDATE accounts SET name_id = 'Kas utama', row_version = row_version + 1 WHERE id = 'cash'").unwrap();
    reverse(&w, "orig", "rev").unwrap();
    assert_eq!(
        text(
            &w.db,
            "SELECT account_name_snapshot FROM journal_lines WHERE journal_entry_id = 'rev' AND line_no = 2"
        ),
        "Kas"
    );
    let v = version_of(&w.db, "journal_entries", "co1", "rev");
    post(&w, "rev", v).unwrap();
    // Archived original account: needs explicit reactivation first.
    post_one(&w, "orig2");
    sql(&w.db, "UPDATE accounts SET status = 'archived', row_version = row_version + 1 WHERE id = 'bank-fees'").unwrap();
    reverse(&w, "orig2", "rev2").unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "rev2");
    expect_guard(post(&w, "rev2", v), "references");
    sql(&w.db, "UPDATE accounts SET status = 'active', row_version = row_version + 1 WHERE id = 'bank-fees'").unwrap();
    // The reversal saw the account before reactivation: the old version no longer matches.
    expect_guard(post(&w, "rev2", v), "references");
}

#[test]
fn reversal_triggers_reject_anything_but_an_exact_swap() {
    let w = world();
    post_one(&w, "orig");
    reverse(&w, "orig", "rev").unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "rev");
    // Draft lines can be edited by direct SQL (the API never does). Balanced, but not the exact swap.
    sql(&w.db, "UPDATE journal_lines SET credit_idr = 49999 WHERE journal_entry_id = 'rev' AND line_no = 1").unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 49999 WHERE journal_entry_id = 'rev' AND line_no = 2",
    )
    .unwrap();
    let error = promote_next(&w, "rev").unwrap_err().to_string();
    assert!(
        error.contains("must swap the original lines exactly"),
        "{error}"
    );
    assert_eq!(counter(&w.db), 1);
    // Restored amounts, but a different account on one line.
    sql(&w.db, "UPDATE journal_lines SET credit_idr = 50000 WHERE journal_entry_id = 'rev' AND line_no = 1").unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 50000 WHERE journal_entry_id = 'rev' AND line_no = 2",
    )
    .unwrap();
    sql(&w.db, "UPDATE journal_lines SET account_id = 'bank' WHERE journal_entry_id = 'rev' AND line_no = 2").unwrap();
    let error = promote_next(&w, "rev").unwrap_err().to_string();
    assert!(error.contains("must swap"), "{error}");
    // A memo that differs, and a missing line.
    sql(&w.db, "UPDATE journal_lines SET account_id = 'cash' WHERE journal_entry_id = 'rev' AND line_no = 2").unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET memo = 'lain' WHERE journal_entry_id = 'rev' AND line_no = 1",
    )
    .unwrap();
    assert!(
        promote_next(&w, "rev")
            .unwrap_err()
            .to_string()
            .contains("must swap")
    );
    sql(
        &w.db,
        "UPDATE journal_lines SET memo = '' WHERE journal_entry_id = 'rev' AND line_no = 1",
    )
    .unwrap();
    sql(&w.db, "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','rev',3,'cash',1,0,1,'1-1010','Kas'), ('co1','rev',4,'cash',0,1,1,'1-1010','Kas')").unwrap();
    assert!(
        promote_next(&w, "rev")
            .unwrap_err()
            .to_string()
            .contains("same number of lines")
    );
    sql(
        &w.db,
        "DELETE FROM journal_lines WHERE journal_entry_id = 'rev' AND line_no > 2",
    )
    .unwrap();
    post(&w, "rev", v).unwrap();
    assert_eq!(counter(&w.db), 2);
}

#[test]
fn direct_sql_cannot_make_a_reversal_of_a_reversal_or_post_a_second_one() {
    let w = world();
    post_one(&w, "orig");
    reverse(&w, "orig", "rev").unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "rev");
    post(&w, "rev", v).unwrap();
    // A draft pointing a reversal at the reversal: the promote trigger rejects it.
    sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, source_id, reversal_of_entry_id, drafted_by, drafted_at) VALUES ('co1', 'rr', 'draft', '2026-12-12', 2026, 12, 'reversal', 'rev', 'rev', '{}', '{NOW}')", w.prep.identity)).unwrap();
    sql(&w.db, "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','rr',1,'cash',50000,0,1,'1-1010','Kas'),('co1','rr',2,'bank-fees',0,50000,1,'5-1030','x')").unwrap();
    let error = sql(&w.db, &format!("UPDATE journal_entries SET status = 'posted', posted_by = '{}', posted_at = '{NOW}', self_posted = 0, ledger_seq = 3, row_version = 2 WHERE id = 'rr'", w.review.identity)).unwrap_err().to_string();
    assert!(
        error.contains("not a posted journal that can be reversed"),
        "{error}"
    );
    // A second posted reversal of the same original hits the unique index.
    sql(
        &w.db,
        "DELETE FROM journal_lines WHERE journal_entry_id = 'rr'",
    )
    .unwrap();
    sql(
        &w.db,
        "UPDATE journal_entries SET status = 'discarded', row_version = 5 WHERE id = 'rr'",
    )
    .unwrap();
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, source_id, reversal_of_entry_id, drafted_by, drafted_at) VALUES ('co1', 'r2', 'draft', '2026-12-12', 2026, 12, 'reversal', 'orig', 'orig', '{}', '{NOW}')", w.prep.identity)).is_ok());
    assert!(sql(&w.db, "INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at, posted_by, posted_at, self_posted, ledger_seq) VALUES ('co1', 'direct', 'posted', '2026-12-12', 2026, 12, 'manual', 'x', 'x', 'x', 'x', 0, 9)").is_err());
}

#[test]
fn posted_and_discarded_rows_are_final() {
    let w = world();
    let v = post_one(&w, "orig");
    let _ = v;
    // Header: no update, no delete, no direct insert of a posted row.
    assert!(
        sql(
            &w.db,
            "UPDATE journal_entries SET memo = 'ubah' WHERE id = 'orig'"
        )
        .is_err()
    );
    assert!(
        sql(
            &w.db,
            "UPDATE journal_entries SET status = 'discarded', row_version = 99 WHERE id = 'orig'"
        )
        .is_err()
    );
    assert!(sql(&w.db, "DELETE FROM journal_entries WHERE id = 'orig'").is_err());
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at, posted_by, posted_at, self_posted, ledger_seq) VALUES ('co1', 'p2', 'posted', '2026-12-12', 2026, 12, 'manual', '{0}', 'x', '{0}', 'x', 1, 5)", w.prep.identity)).is_err());
    assert!(sql(&w.db, &format!("INSERT OR REPLACE INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'orig', 'draft', '2026-12-12', 2026, 12, 'manual', '{0}', 'x')", w.prep.identity)).is_err());
    // Lines: no insert, update, delete or move.
    assert!(sql(&w.db, "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','orig',3,'cash',1,0,1,'x','x')").is_err());
    assert!(
        sql(
            &w.db,
            "UPDATE journal_lines SET memo = 'x' WHERE journal_entry_id = 'orig'"
        )
        .is_err()
    );
    assert!(
        sql(
            &w.db,
            "UPDATE journal_lines SET debit_idr = 1 WHERE journal_entry_id = 'orig' AND line_no = 1"
        )
        .is_err()
    );
    assert!(
        sql(
            &w.db,
            "DELETE FROM journal_lines WHERE journal_entry_id = 'orig'"
        )
        .is_err()
    );
    // Moving a draft's line into a posted parent is refused too.
    draft(&w, "d1");
    assert!(sql(&w.db, "UPDATE journal_lines SET journal_entry_id = 'orig', line_no = 9 WHERE journal_entry_id = 'd1' AND line_no = 1").is_err());
    assert!(
        sql(
            &w.db,
            "UPDATE journal_lines SET journal_entry_id = 'd2' WHERE journal_entry_id = 'd1'"
        )
        .is_err()
    );
    // Receipts, versions, audit: append only, including REPLACE.
    for statement in [
        "UPDATE post_receipts SET payload_hash = 'x'",
        "DELETE FROM post_receipts",
        "INSERT OR REPLACE INTO post_receipts (company_id, idempotency_key, entry_id, expected_version, payload_hash, ledger_seq, actor_id, at) SELECT company_id, idempotency_key, entry_id, expected_version, 'x', ledger_seq, actor_id, at FROM post_receipts",
        "UPDATE journal_versions SET snapshot_json = '{}'",
        "DELETE FROM journal_versions",
        "INSERT OR REPLACE INTO journal_versions (company_id, entry_id, version, action, snapshot_json, actor_id, at) SELECT company_id, entry_id, version, action, '{}', actor_id, at FROM journal_versions",
        "UPDATE customer_audit SET action = 'x'",
        "DELETE FROM customer_audit",
    ] {
        assert!(sql(&w.db, statement).is_err(), "{statement}");
    }
    // A discarded draft is final as well, lines included.
    let v = version_of(&w.db, "journal_entries", "co1", "d1");
    let rows = roles(Permission::DraftDiscardOwn);
    let ids = Ids {
        command: "disc",
        entry: "d1",
    };
    batch(
        &w.db,
        &journal::discard_draft(
            &act(&w.prep, &rows),
            &ids,
            v,
            "x",
            &keyed(SNAP, "k-discard-x-0123456789abcdef"),
        ),
    )
    .unwrap();
    assert!(
        sql(
            &w.db,
            "UPDATE journal_entries SET memo = 'x', row_version = 50 WHERE id = 'd1'"
        )
        .is_err()
    );
    assert!(
        sql(
            &w.db,
            "DELETE FROM journal_lines WHERE journal_entry_id = 'd1'"
        )
        .is_err()
    );
    assert!(sql(&w.db, "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','d1',9,'cash',1,0,1,'x','x')").is_err());
}

#[test]
fn a_draft_keeps_its_author_source_and_tenant_and_its_version_only_rises() {
    let w = world();
    let v = draft(&w, "j1");
    for statement in [
        format!("UPDATE journal_entries SET drafted_by = '{}', row_version = row_version + 1 WHERE id = 'j1'", w.review.identity),
        "UPDATE journal_entries SET drafted_at = 'x', row_version = row_version + 1 WHERE id = 'j1'".to_string(),
        "UPDATE journal_entries SET source_type = 'opening', source_id = 'z', row_version = row_version + 1 WHERE id = 'j1'".to_string(),
        "UPDATE journal_entries SET company_id = 'co2', row_version = row_version + 1 WHERE id = 'j1'".to_string(),
        "UPDATE journal_entries SET memo = 'same version' WHERE id = 'j1'".to_string(),
        format!("UPDATE journal_entries SET memo = 'older', row_version = {} WHERE id = 'j1'", v - 1),
        "UPDATE journal_entries SET currency = 'USD', row_version = row_version + 1 WHERE id = 'j1'".to_string(),
    ] {
        assert!(sql(&w.db, &statement).is_err(), "{statement}");
    }
    assert!(
        sql(
            &w.db,
            "UPDATE journal_entries SET memo = 'ok', row_version = row_version + 1 WHERE id = 'j1'"
        )
        .is_ok()
    );
}

#[test]
fn table_checks_reject_bad_shapes() {
    let w = world();
    draft(&w, "j1");
    let id = &w.prep.identity;
    let entry = |extra: &str, date: &str| {
        format!(
            "INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at {extra}) VALUES ('co1', 'bad', 'draft', '{date}', {}, {}, 'manual', '{id}', 'x'",
            &date[0..4],
            &date[5..7]
        )
    };
    // Dates must round-trip; the period columns must match the date.
    for date in [
        "2026-02-30",
        "2026-2-03",
        "2026-12-32",
        "1999-12-31",
        "2101-01-01",
        "2026-13-01",
    ] {
        assert!(
            sql(&w.db, &format!("{})", entry("", date))).is_err(),
            "{date}"
        );
    }
    assert!(
        sql(
            &w.db,
            &format!("{}, 'x')", entry(", document_date", "2026-12-11"))
                .replace("'x', 'x')", "'x', '2026-02-30')")
        )
        .is_err()
    );
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2025, 12, 'manual', '{id}', 'x')")).is_err());
    // Currency, source and reversal consistency.
    assert!(
        sql(
            &w.db,
            &format!("{}, 'x')", entry(", currency", "2026-12-11"))
                .replace("'x', 'x')", "'x', 'USD')")
        )
        .is_err()
    );
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, source_id, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'manual', 'z', '{id}', 'x')")).is_err());
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'opening', '{id}', 'x')")).is_err());
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'reversal', '{id}', 'x')")).is_err());
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, source_id, reversal_of_entry_id, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'reversal', 'a', 'j1', '{id}', 'x')")).is_err());
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, reversal_of_entry_id, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'manual', 'j1', '{id}', 'x')")).is_err());
    // A reversal must point at a journal of the same company.
    assert!(sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, source_id, reversal_of_entry_id, drafted_by, drafted_at) VALUES ('co1', 'bad', 'draft', '2026-12-11', 2026, 12, 'reversal', 'ghost', 'ghost', '{id}', 'x')")).is_err());
    // A draft or discarded row carries no number; a posted one needs all four fields.
    assert!(sql(&w.db, "UPDATE journal_entries SET ledger_seq = 5, row_version = row_version + 1 WHERE id = 'j1'").is_err());
    assert!(sql(&w.db, "UPDATE journal_entries SET status = 'posted', row_version = row_version + 1 WHERE id = 'j1'").is_err());
    // Lines: exactly one positive side, no negatives, positive number, tenant references.
    for (d, c) in [("5", "5"), ("0", "0"), ("-1", "0"), ("0", "-1")] {
        let statement = format!(
            "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',7,'cash',{d},{c},1,'x','x')"
        );
        assert!(sql(&w.db, &statement).is_err(), "{d} {c}");
    }
    for statement in [
        "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',0,'cash',1,0,1,'x','x')",
        "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',7,'nope',1,0,1,'x','x')",
        "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, contact_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',7,'cash','nope',1,0,1,'x','x')",
        "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, contact_id, contact_version, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',7,'cash',NULL,1,1,0,1,'x','x')",
        "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',7,'cash',1.5,0,1,'x','x')",
    ] {
        assert!(sql(&w.db, statement).is_err(), "{statement}");
    }
}

/// Promotion by direct SQL with the number after the last posted one.
pub(crate) fn promote_next(w: &World, id: &str) -> rusqlite::Result<usize> {
    let next = counter(&w.db) + 1;
    promote_directly(w, id, next, &w.review)
}

fn promote_directly(w: &World, id: &str, seq: i64, by: &Member) -> rusqlite::Result<usize> {
    sql(
        &w.db,
        &format!(
            "UPDATE journal_entries SET status = 'posted', posted_by = '{}', posted_at = '{NOW}', self_posted = ({}), ledger_seq = {seq}, row_version = row_version + 1 WHERE id = '{id}'",
            by.identity,
            format!("drafted_by = '{}'", by.identity)
        ),
    )
}

#[test]
fn promotion_triggers_hold_for_any_writer() {
    let w = world();
    // Short, unbalanced, locked, wrong number, self without solo: each by direct SQL, no batch.
    make_draft(
        &w,
        "one",
        "2026-12-11",
        &lines_json(&w.db, &[("cash", None, "5", "0")]),
        1,
    )
    .unwrap();
    assert!(
        promote_directly(&w, "one", 1, &w.review)
            .unwrap_err()
            .to_string()
            .contains("at least two lines")
    );
    make_draft(
        &w,
        "skew",
        "2026-12-11",
        &lines_json(&w.db, &[("cash", None, "5", "0"), ("bank", None, "0", "4")]),
        2,
    )
    .unwrap();
    assert!(
        promote_directly(&w, "skew", 1, &w.review)
            .unwrap_err()
            .to_string()
            .contains("balance")
    );
    let _ = draft(&w, "ok");
    // Not the number after the last posted one.
    for wrong in [2, 0, 9] {
        assert!(
            promote_directly(&w, "ok", wrong, &w.review)
                .unwrap_err()
                .to_string()
                .contains("must follow the last posted number")
        );
    }
    // The author without solo mode.
    assert!(
        promote_directly(&w, "ok", 1, &w.prep)
            .unwrap_err()
            .to_string()
            .contains("author cannot post")
    );
    // Locked month.
    sql(&w.db, "UPDATE periods SET status = 'locked'").unwrap();
    assert!(
        promote_directly(&w, "ok", 1, &w.review)
            .unwrap_err()
            .to_string()
            .contains("not open")
    );
    // A month nobody opened has no row: not postable either.
    sql(&w.db, "UPDATE periods SET status = 'open'").unwrap();
    sql(&w.db, "UPDATE journal_entries SET entry_date = '2026-11-11', period_month = 11, row_version = row_version + 1 WHERE id = 'ok'").unwrap();
    assert!(
        promote_directly(&w, "ok", 1, &w.review)
            .unwrap_err()
            .to_string()
            .contains("not open")
    );
    sql(&w.db, "UPDATE journal_entries SET entry_date = '2026-12-11', period_month = 12, row_version = row_version + 1 WHERE id = 'ok'").unwrap();
    // Wrong self_posted mark.
    assert!(sql(&w.db, &format!("UPDATE journal_entries SET status = 'posted', posted_by = '{}', posted_at = '{NOW}', self_posted = 1, ledger_seq = 1, row_version = row_version + 1 WHERE id = 'ok'", w.review.identity)).is_err());
    // An inactive account, then a stale line version, then a changed name.
    sql(&w.db, "UPDATE accounts SET name_id = 'Beban bank', row_version = row_version + 1 WHERE id = 'bank-fees'").unwrap();
    assert!(promote_directly(&w, "ok", 1, &w.review).is_err());
    sql(&w.db, "UPDATE journal_lines SET account_version = (SELECT row_version FROM accounts WHERE id = 'bank-fees') WHERE journal_entry_id = 'ok' AND account_id = 'bank-fees'").unwrap();
    let error = promote_directly(&w, "ok", 1, &w.review)
        .unwrap_err()
        .to_string();
    assert!(
        error.contains("unusable account"),
        "names must match too: {error}"
    );
    sql(&w.db, "UPDATE journal_lines SET account_name_snapshot = 'Beban bank' WHERE journal_entry_id = 'ok' AND account_id = 'bank-fees'").unwrap();
    assert!(promote_directly(&w, "ok", 1, &w.review).is_ok());
    assert_eq!(status_of(&w.db, "ok"), "posted");
    // The counter follows the promoted number, and only that.
    assert!(sql(&w.db, "UPDATE ledger_counters SET last_seq = 2").is_err());
    sql(&w.db, "UPDATE ledger_counters SET last_seq = 1").unwrap();
}

#[test]
fn the_counter_only_moves_up_by_one_with_a_posted_journal_and_stays() {
    let w = world();
    // A standalone +1 is a number nobody got: refused, however often it is tried.
    assert!(sql(&w.db, "UPDATE ledger_counters SET last_seq = 1").is_err());
    assert!(sql(&w.db, "UPDATE ledger_counters SET last_seq = 5").is_err());
    assert_eq!(counter(&w.db), 0);
    post_one(&w, "j1");
    assert_eq!(counter(&w.db), 1);
    assert!(sql(&w.db, "UPDATE ledger_counters SET last_seq = 2").is_err());
    assert!(sql(&w.db, "UPDATE ledger_counters SET last_seq = 0").is_err());
    assert!(sql(&w.db, "DELETE FROM ledger_counters").is_err());
    // Not replaced either: same key, a new rowid for the key, or a rowid that is taken.
    let _ = sql(
        &w.db,
        "INSERT OR REPLACE INTO ledger_counters (company_id, last_seq) VALUES ('co1', 20)",
    );
    assert!(
        sql(
            &w.db,
            "UPDATE OR REPLACE ledger_counters SET rowid = 99, last_seq = last_seq"
        )
        .is_err()
    );
    sql(&w.db, "DROP TRIGGER companies_seed_ledger").unwrap();
    company(&w.db, "co3", "active");
    let _ = sql(
        &w.db,
        "INSERT OR REPLACE INTO ledger_counters (rowid, company_id, last_seq) VALUES ((SELECT rowid FROM ledger_counters WHERE company_id = 'co1'), 'co3', 7)",
    );
    assert_eq!(counter(&w.db), 1);
    assert_eq!(n(&w.db, "SELECT count(*) FROM ledger_counters"), 1);
}

#[test]
fn a_promotion_without_the_counter_step_blocks_the_next_post_instead_of_leaving_a_gap() {
    let w = world();
    let _ = draft(&w, "a");
    let _ = draft(&w, "b");
    promote_next(&w, "a").unwrap();
    // The counter still stands on 0 while journal 1 exists: no second number can be given.
    assert!(promote_next(&w, "b").is_err());
    let v = version_of(&w.db, "journal_entries", "co1", "b");
    assert!(post(&w, "b", v).is_err());
    assert_eq!(status_of(&w.db, "b"), "draft");
    // Completing the step repairs it.
    sql(&w.db, "UPDATE ledger_counters SET last_seq = 1").unwrap();
    assert_eq!(post(&w, "b", v).unwrap()[0][3], "2");
}

#[test]
fn a_lifetime_total_past_i64_fails_clearly_and_takes_no_number() {
    let w = world();
    let max = i64::MAX.to_string();
    // Two lines that each fit but add up past i64 (only direct SQL can store them).
    make_draft(
        &w,
        "big",
        "2026-12-11",
        &lines_json(&w.db, &[("cash", None, "1", "0"), ("bank", None, "0", "1")]),
        2,
    )
    .unwrap();
    sql(&w.db, &format!("UPDATE journal_lines SET debit_idr = {max} WHERE journal_entry_id = 'big' AND line_no = 1")).unwrap();
    sql(&w.db, &format!("INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','big',3,'cash',1,0,1,'1-1010','Kas')")).unwrap();
    let v = version_of(&w.db, "journal_entries", "co1", "big");
    let error = post(&w, "big", v).unwrap_err().to_string();
    assert!(error.contains("overflow"), "{error}");
    assert_eq!(counter(&w.db), 0);
    assert_eq!(status_of(&w.db, "big"), "draft");
}

#[test]
fn sequence_and_versions_past_two_to_the_fifty_third_stay_exact() {
    let w = world();
    // A counter past what a JS number holds exactly. The triggers that tie the counter to the posted
    // journals are dropped: this test is about the batch carrying huge values as text.
    sql(&w.db, "DROP TRIGGER ledger_counters_step").unwrap();
    sql(&w.db, "DROP TRIGGER journal_entries_promote").unwrap();
    sql(
        &w.db,
        "UPDATE ledger_counters SET last_seq = 9007199254740993",
    )
    .unwrap();
    let v = draft(&w, "j1");
    let out = post(&w, "j1", v).unwrap();
    assert_eq!(
        out[0][3], "9007199254740994",
        "read back as text, never through a float"
    );
    assert_eq!(
        text(&w.db, "SELECT CAST(ledger_seq AS TEXT) FROM post_receipts"),
        "9007199254740994"
    );
    // The last value the counter may take.
    sql(
        &w.db,
        "UPDATE ledger_counters SET last_seq = 9223372036854775806",
    )
    .unwrap();
    let v = draft(&w, "j2");
    assert_eq!(post(&w, "j2", v).unwrap()[0][3], "9223372036854775807");
    // At the limit a post fails instead of wrapping, and keeps the draft.
    let v = draft(&w, "j3");
    expect_guard(post(&w, "j3", v), "counter-limit");
    assert_eq!(status_of(&w.db, "j3"), "draft");
    // A history page can start from a huge version.
    let rows = query(
        &w.db,
        &journal::history_page("co1", "j1", Some(i64::MAX), 10),
    );
    assert_eq!(rows.len(), 2);
    assert_eq!(
        query(&w.db, &journal::history_page("co1", "j1", None, 10)).len(),
        2
    );
}

#[test]
fn money_columns_hold_whole_rupiah_up_to_i64() {
    let w = world();
    let max = i64::MAX.to_string();
    let json = lines_json(
        &w.db,
        &[("cash", None, &max, "0"), ("bank", None, "0", &max)],
    );
    make_draft(&w, "big", "2026-12-11", &json, 2).unwrap();
    assert_eq!(
        text(
            &w.db,
            "SELECT CAST(max(debit_idr) AS TEXT) FROM journal_lines"
        ),
        max
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT typeof(debit_idr) FROM journal_lines WHERE line_no = 1"
        ),
        "integer"
    );
    let v = version_of(&w.db, "journal_entries", "co1", "big");
    post(&w, "big", v).unwrap();
}

#[test]
fn used_accounts_keep_their_code_and_stay_leaves() {
    let w = world();
    // Before any posted line, both are allowed.
    sql(
        &w.db,
        "UPDATE accounts SET code = '1-1019', row_version = row_version + 1 WHERE id = 'bank'",
    )
    .unwrap();
    post_one(&w, "j1");
    // A draft line does not freeze; a posted one does.
    let error = sql(
        &w.db,
        "UPDATE accounts SET code = '1-9999', row_version = row_version + 1 WHERE id = 'cash'",
    )
    .unwrap_err()
    .to_string();
    assert!(error.contains("keeps its code"), "{error}");
    assert!(
        sql(
            &w.db,
            "UPDATE accounts SET code = '1-9999', row_version = row_version + 1 WHERE id = 'bank'"
        )
        .is_ok(),
        "bank is unused"
    );
    // Renaming is fine, and the posted line keeps the old name.
    assert!(sql(&w.db, "UPDATE accounts SET name_id = 'Kas besar', row_version = row_version + 1 WHERE id = 'cash'").is_ok());
    assert_eq!(
        text(
            &w.db,
            "SELECT account_name_snapshot FROM journal_lines WHERE journal_entry_id = 'j1' AND account_id = 'cash'"
        ),
        "Kas"
    );
    // A used leaf cannot take a child; an unused one can. Kind and control stay fixed (0003).
    let error = sql(&w.db, "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co1', 'child', '1-1011', 'Anak', 'asset', 'cash')").unwrap_err().to_string();
    assert!(error.contains("cannot become a group"), "{error}");
    assert!(sql(&w.db, "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co1', 'child', '1-1011', 'Anak', 'asset', 'bank')").is_ok());
    assert!(sql(&w.db, "UPDATE accounts SET kind = 'liability', row_version = row_version + 1 WHERE id = 'cash'").is_err());
    assert!(sql(&w.db, "UPDATE accounts SET control_subledger = 'ar', row_version = row_version + 1 WHERE id = 'cash'").is_err());
}

#[test]
fn migration_0004_applies_on_top_of_populated_earlier_migrations() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("PRAGMA foreign_keys = ON").unwrap();
    for migration in [
        crate::access::MIGRATION_SQL,
        crate::access::LOCALE_MIGRATION_SQL,
        crate::ledger::MIGRATION_SQL,
    ] {
        db.execute_batch(migration).unwrap();
    }
    company(&db, "co1", "active");
    let before = n(&db, "SELECT count(*) FROM accounts");
    db.execute_batch(crate::journal::MIGRATION_SQL).unwrap();
    assert_eq!(n(&db, "SELECT count(*) FROM accounts"), before);
    assert_eq!(n(&db, "SELECT count(*) FROM journal_entries"), 0);
    assert_eq!(n(&db, "SELECT last_seq FROM ledger_counters"), 0);
}

#[test]
fn reads_return_text_amounts_names_and_reversal_links() {
    let w = world();
    post_one(&w, "orig");
    reverse(&w, "orig", "rev").unwrap();
    let rows = query(&w.db, &journal::get("co1", "orig"));
    let columns = [
        "id",
        "status",
        "row_version",
        "entry_date",
        "document_date",
        "memo",
        "source_type",
        "source_id",
        "reversal_of_entry_id",
        "drafted_by",
        "drafted_by_name",
        "drafted_at",
        "posted_by",
        "posted_by_name",
        "posted_at",
        "self_posted",
        "ledger_seq",
        "total",
        "line_count",
        "reversal_id",
        "reversal_status",
        "reversal_seq",
        "original_source_type",
        "original_entry_date",
    ];
    assert_eq!(rows[0].len(), columns.len());
    assert_eq!(rows[0][16], "1");
    assert_eq!(rows[0][17], "50000");
    assert_eq!(rows[0][19], "rev");
    assert_eq!(rows[0][20], "draft");
    assert_eq!(rows[0][10], "Person preparer");
    assert_eq!(rows[0][13], "Person reviewer");
    let lines = query(&w.db, &journal::lines("co1", "orig"));
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0][6], "50000");
    // Another company sees nothing.
    assert!(query(&w.db, &journal::get("co2", "orig")).is_empty());
    assert!(query(&w.db, &journal::lines("co2", "orig")).is_empty());
    // Lists page by (date, id).
    for (id, date) in [
        ("a", "2026-12-01"),
        ("b", "2026-12-02"),
        ("c", "2026-12-02"),
    ] {
        make_draft(&w, id, date, "[]", 0).unwrap();
    }
    let first = query(&w.db, &journal::list("co1", "draft", None, 2));
    assert_eq!(
        first.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["rev", "c", "b"]
    );
    let next = query(
        &w.db,
        &journal::list("co1", "draft", Some(("2026-12-02", "c")), 2),
    );
    assert_eq!(
        next.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["b", "a"]
    );
    assert!(query(&w.db, &journal::list("co2", "draft", None, 5)).is_empty());
    // References for validation come back in one read, tenant scoped.
    let refs = query(
        &w.db,
        &journal::references("co1", "[\"cash\",\"ghost\"]", "[]"),
    );
    assert_eq!(refs.len(), 1);
    assert_eq!(
        refs[0][..3],
        [
            "account".to_string(),
            "cash".to_string(),
            "1-1010".to_string()
        ]
    );
    assert!(query(&w.db, &journal::references("co2", "[\"cash\"]", "[]")).is_empty());
}

#[test]
fn history_lists_every_version() {
    let w = world();
    let v = draft(&w, "j1");
    post(&w, "j1", v).unwrap();
    let rows = query(&w.db, &journal::history_page("co1", "j1", None, 10));
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0][1], "post");
    assert_eq!(rows[1][1], "create");
    let older = query(
        &w.db,
        &journal::history_page("co1", "j1", Some(rows[0][0].parse().unwrap()), 10),
    );
    assert_eq!(older.len(), 1);
}

#[test]
fn the_shared_statement_type_is_plain_data() {
    // Param and Stmt are what the Worker binds: a quick guard on the shapes tests rely on.
    let s: Stmt = stmt("SELECT ?1", vec![Param::Int(1)]);
    assert_eq!(s.params, vec![Param::Int(1)]);
}

// ---- REPLACE, rowids, the counter, the saved revision, periods, retries ----

/// The guards of a post that refuse now, read by the check query (no database error text involved).
fn refused(w: &World, who: &Member, id: &str, version: i64) -> Vec<&'static str> {
    let post_roles = roles(Permission::JournalPost);
    let draft_roles = roles(Permission::DraftCreate);
    let ids = Ids {
        command: "check",
        entry: id,
    };
    let settings = n(
        &w.db,
        "SELECT row_version FROM ledger_settings WHERE company_id = 'co1'",
    );
    let rows = query(
        &w.db,
        &journal::post_check(
            &act(who, &post_roles),
            &PostCommand {
                ids: &ids,
                version,
                settings_version: settings,
                key: "key-check-0123456789",
                draft_roles: &draft_roles,
            },
        ),
    );
    journal::POST_ORDER
        .iter()
        .zip(&rows[0])
        .filter(|(_, value)| value.as_str() != "1")
        .map(|(name, _)| *name)
        .collect()
}

/// Each check query has one column per guard, named and ordered like the public order lists.
#[test]
fn the_check_columns_match_their_order_lists() {
    let w = world();
    let rows = roles(Permission::DraftCreate);
    let actor = act(&w.prep, &rows);
    let columns = |statement: &Stmt| -> Vec<String> {
        let prepared = w.db.prepare(&statement.sql).unwrap();
        prepared
            .column_names()
            .map(|name| name.to_string())
            .collect()
    };
    let json = "[]";
    let lines = Lines { json, count: 0 };
    assert_eq!(
        columns(&journal::create_check(&actor, &lines)),
        journal::CREATE_ORDER
    );
    assert_eq!(
        columns(&journal::draft_check(&actor, "j1", 1, Some(&lines))),
        journal::DRAFT_ORDER
    );
    assert_eq!(
        columns(&journal::draft_check(&actor, "j1", 1, None))[..4],
        journal::DRAFT_ORDER[..4]
    );
    assert_eq!(
        columns(&journal::reversal_check(&actor, "j1")),
        journal::REVERSAL_ORDER
    );
    let post_roles = roles(Permission::JournalPost);
    let ids = Ids {
        command: "c",
        entry: "j1",
    };
    let command = PostCommand {
        ids: &ids,
        version: 1,
        settings_version: 1,
        key: "k",
        draft_roles: &post_roles,
    };
    assert_eq!(
        columns(&journal::post_check(&actor, &command)),
        journal::POST_ORDER
    );
}

fn first_line(db: &Connection, id: &str) -> String {
    text(
        db,
        &format!(
            "SELECT group_concat(line_no || ':' || account_id || ':' || debit_idr || ':' || credit_idr || ':' || memo) FROM (SELECT * FROM journal_lines WHERE journal_entry_id = '{id}' ORDER BY line_no)"
        ),
    )
}

#[test]
fn replace_statements_cannot_delete_posted_lines_receipts_versions_or_commands() {
    let w = world();
    post_one(&w, "orig");
    let _ = draft(&w, "d");
    let lines = first_line(&w.db, "orig");
    let receipt = text(
        &w.db,
        "SELECT payload_hash || ledger_seq FROM post_receipts",
    );
    let versions = text(
        &w.db,
        "SELECT group_concat(snapshot_json) FROM journal_versions WHERE entry_id = 'orig'",
    );
    let commands = text(
        &w.db,
        "SELECT group_concat(result_json) FROM journal_commands",
    );
    let (counts_before, commands_before) = (
        n(&w.db, "SELECT count(*) FROM journal_lines"),
        n(&w.db, "SELECT count(*) FROM journal_commands"),
    );
    for attack in [
        // The same key as a posted line.
        "INSERT OR REPLACE INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1', 'orig', 1, 'cash', 0, 1, 1, '1-1010', 'Kas')",
        // A draft line moved onto a posted line, and a posted line moved onto another.
        "UPDATE OR REPLACE journal_lines SET journal_entry_id = 'orig', line_no = 1 WHERE journal_entry_id = 'd' AND line_no = 2",
        "UPDATE OR REPLACE journal_lines SET line_no = 1 WHERE journal_entry_id = 'orig' AND line_no = 2",
        // These tables have no rowid to collide with.
        "INSERT OR REPLACE INTO journal_lines (rowid, company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES (1, 'co1', 'd', 9, 'cash', 1, 0, 1, '1-1010', 'Kas')",
        // A receipt, a version and a command under the same key.
        "INSERT OR REPLACE INTO post_receipts (company_id, idempotency_key, entry_id, expected_version, payload_hash, ledger_seq, actor_id, at) SELECT company_id, idempotency_key, entry_id, expected_version, 'forged', ledger_seq, actor_id, at FROM post_receipts",
        "INSERT OR REPLACE INTO journal_versions (company_id, entry_id, version, action, snapshot_json, content_hash, actor_id, at, reason) SELECT company_id, entry_id, version, action, 'forged', content_hash, actor_id, at, reason FROM journal_versions WHERE entry_id = 'orig'",
        "INSERT OR REPLACE INTO journal_commands (company_id, idempotency_key, action, entry_id, payload_hash, result_json, actor_id, at) SELECT company_id, idempotency_key, action, entry_id, payload_hash, 'forged', actor_id, at FROM journal_commands",
        "UPDATE OR REPLACE journal_versions SET version = 1 WHERE entry_id = 'orig'",
        // The header of a posted journal, replaced by a draft with the same key.
        "INSERT OR REPLACE INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) SELECT company_id, id, 'draft', entry_date, period_year, period_month, 'manual', drafted_by, drafted_at FROM journal_entries WHERE id = 'orig'",
    ] {
        assert!(sql(&w.db, attack).is_err(), "{attack}");
    }
    assert_eq!(first_line(&w.db, "orig"), lines);
    assert_eq!(
        text(
            &w.db,
            "SELECT payload_hash || ledger_seq FROM post_receipts"
        ),
        receipt
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT group_concat(snapshot_json) FROM journal_versions WHERE entry_id = 'orig'"
        ),
        versions
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT group_concat(result_json) FROM journal_commands"
        ),
        commands
    );
    assert_eq!(
        n(&w.db, "SELECT count(*) FROM journal_lines"),
        counts_before
    );
    assert_eq!(
        n(&w.db, "SELECT count(*) FROM journal_commands"),
        commands_before
    );
    assert_eq!(status_of(&w.db, "orig"), "posted");
    assert_eq!(n(&w.db, "PRAGMA recursive_triggers"), 0);
    assert_eq!(n(&w.db, "PRAGMA foreign_keys"), 1);
}

#[test]
fn used_accounts_cannot_be_replaced_or_take_another_accounts_code() {
    let w = world();
    post_one(&w, "orig");
    for attack in [
        // Same key, another classification.
        "INSERT OR REPLACE INTO accounts (company_id, id, code, name_id, kind) VALUES ('co1', 'cash', '9-9999', 'Palsu', 'expense')",
        // A new id that wants the code of a used account.
        "INSERT OR REPLACE INTO accounts (company_id, id, code, name_id, kind) VALUES ('co1', 'baru', '1-1010', 'Palsu', 'expense')",
        // A new key on the rowid of a used account.
        "INSERT OR REPLACE INTO accounts (rowid, company_id, id, code, name_id, kind) VALUES ((SELECT rowid FROM accounts WHERE company_id = 'co1' AND id = 'cash'), 'co1', 'baru2', '9-8888', 'Palsu', 'expense')",
        // An update that takes the code of another account, or its rowid.
        "UPDATE OR REPLACE accounts SET code = '1-1010' WHERE company_id = 'co1' AND id = 'bank'",
        "UPDATE OR REPLACE accounts SET rowid = (SELECT rowid FROM accounts WHERE company_id = 'co1' AND id = 'cash') WHERE company_id = 'co1' AND id = 'bank'",
    ] {
        // Refused or skipped, never applied: the rows below are the proof.
        let _ = sql(&w.db, attack);
    }
    assert_eq!(
        text(
            &w.db,
            "SELECT code || kind || name_id FROM accounts WHERE company_id = 'co1' AND id = 'cash'"
        ),
        "1-1010assetKas"
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM accounts WHERE company_id = 'co1'"
        ),
        9
    );
    // The duplicate-code error stays the one the API maps.
    let error = sql(&w.db, "INSERT INTO accounts (company_id, id, code, name_id, kind) VALUES ('co1', 'baru', '1-1010', 'Kas 2', 'asset')")
        .unwrap_err()
        .to_string();
    assert!(
        error.contains("accounts.company_id, accounts.code"),
        "{error}"
    );
}

#[test]
fn periods_settings_and_older_history_tables_are_not_replaced() {
    let w = world();
    let _ = draft(&w, "j1");
    make_draft(&w, "aug", "2026-08-05", &two_lines(&w.db), 2).unwrap();
    sql(&w.db, "UPDATE periods SET status = 'locked'").unwrap();
    for attack in [
        "INSERT OR REPLACE INTO periods (company_id, period_year, period_month, status) VALUES ('co1', 2026, 12, 'open')",
        "INSERT OR REPLACE INTO ledger_settings (company_id, solo_override) VALUES ('co1', 1)",
        "INSERT OR REPLACE INTO account_versions (rowid, company_id, id, version, action, snapshot_json, actor_id, at) SELECT rowid, company_id, id, 99, 'x', '{}', actor_id, at FROM account_versions LIMIT 1",
        "INSERT OR REPLACE INTO period_versions (rowid, company_id, period_year, period_month, version, action, snapshot_json, actor_id, at) SELECT rowid, company_id, period_year, period_month, 99, 'x', '{}', actor_id, at FROM period_versions LIMIT 1",
        "INSERT OR REPLACE INTO ledger_settings_versions (company_id, version, action, snapshot_json, actor_id, at) SELECT company_id, version, 'x', '{}', actor_id, at FROM ledger_settings_versions",
        "UPDATE OR REPLACE periods SET rowid = (SELECT min(rowid) FROM periods) WHERE rowid = (SELECT max(rowid) FROM periods)",
        // Moving the business key onto another month would delete that month through the primary key.
        "UPDATE OR REPLACE periods SET period_month = 12, status = 'open' WHERE company_id = 'co1' AND period_month = 8",
        "UPDATE OR REPLACE periods SET period_year = 2027, period_month = 12 WHERE company_id = 'co1' AND period_month = 8",
        "UPDATE OR REPLACE periods SET company_id = 'co2' WHERE company_id = 'co1' AND period_month = 8",
        "UPDATE OR REPLACE ledger_settings SET company_id = 'co2', solo_override = 1 WHERE company_id = 'co1'",
    ] {
        // Refused or skipped, never applied: the rows below are the proof.
        let _ = sql(&w.db, attack);
    }
    let pragma = |name: &str| n(&w.db, &format!("PRAGMA {name}"));
    assert_eq!(
        (pragma("foreign_keys"), pragma("recursive_triggers")),
        (1, 0)
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM periods WHERE company_id = 'co1' AND period_year = 2026 AND period_month IN (8, 12)"
        ),
        2
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM periods WHERE period_month = 8 AND status = 'locked'"
        ),
        n(&w.db, "SELECT count(*) FROM periods WHERE period_month = 8")
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM ledger_settings WHERE solo_override = 1"
        ),
        0
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM ledger_settings WHERE company_id = 'co1'"
        ),
        1
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM account_versions WHERE version = 99"
        ),
        0
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM period_versions WHERE version = 99"
        ),
        0
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM ledger_settings_versions WHERE action = 'x'"
        ),
        0
    );
    assert_eq!(
        text(
            &w.db,
            "SELECT status FROM periods WHERE company_id = 'co1' AND period_month = 12"
        ),
        "locked"
    );
    assert_eq!(
        n(
            &w.db,
            "SELECT solo_override FROM ledger_settings WHERE company_id = 'co1'"
        ),
        0
    );
}

#[test]
fn a_standalone_promotion_cannot_replace_a_posted_number() {
    let w = world();
    post_one(&w, "orig");
    let _ = draft(&w, "d");
    // UPDATE OR REPLACE onto the posted number would delete that journal through the unique index.
    let error = sql(&w.db, &format!("UPDATE OR REPLACE journal_entries SET status = 'posted', posted_by = '{}', posted_at = '{NOW}', self_posted = 0, ledger_seq = 1, row_version = row_version + 1 WHERE id = 'd'", w.review.identity))
        .unwrap_err()
        .to_string();
    assert!(
        error.contains("must follow the last posted number"),
        "{error}"
    );
    assert_eq!(status_of(&w.db, "orig"), "posted");
    assert_eq!(status_of(&w.db, "d"), "draft");
}

#[test]
fn posting_checks_the_stored_lines_against_the_saved_revision() {
    let w = world();
    let v = draft(&w, "j1");
    // Both amounts 50000 -> 99999 by direct SQL: balanced, no version change.
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 99999 WHERE journal_entry_id = 'j1' AND line_no = 1",
    )
    .unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET credit_idr = 99999 WHERE journal_entry_id = 'j1' AND line_no = 2",
    )
    .unwrap();
    assert_eq!(refused(&w, &w.review, "j1", v), ["revision"]);
    expect_guard(post(&w, "j1", v), "revision");
    assert_eq!(
        (counter(&w.db), status_of(&w.db, "j1")),
        (0, "draft".to_string())
    );
    assert_eq!(n(&w.db, "SELECT count(*) FROM post_receipts"), 0);
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 50000 WHERE journal_entry_id = 'j1' AND line_no = 1",
    )
    .unwrap();
    sql(
        &w.db,
        "UPDATE journal_lines SET credit_idr = 50000 WHERE journal_entry_id = 'j1' AND line_no = 2",
    )
    .unwrap();
    // A memo, an account, a name, a missing line and an extra pair of lines are each caught.
    for (change, undo) in [
        (
            "UPDATE journal_lines SET memo = 'lain' WHERE journal_entry_id = 'j1' AND line_no = 1",
            "UPDATE journal_lines SET memo = '' WHERE journal_entry_id = 'j1' AND line_no = 1",
        ),
        (
            "UPDATE journal_lines SET account_id = 'bank' WHERE journal_entry_id = 'j1' AND line_no = 2",
            "UPDATE journal_lines SET account_id = 'cash' WHERE journal_entry_id = 'j1' AND line_no = 2",
        ),
        (
            "UPDATE journal_lines SET account_name_snapshot = 'Lain' WHERE journal_entry_id = 'j1' AND line_no = 2",
            "UPDATE journal_lines SET account_name_snapshot = 'Kas' WHERE journal_entry_id = 'j1' AND line_no = 2",
        ),
        (
            "INSERT INTO journal_lines (company_id, journal_entry_id, line_no, account_id, debit_idr, credit_idr, account_version, account_code_snapshot, account_name_snapshot) VALUES ('co1','j1',3,'cash',1,0,1,'1-1010','Kas'), ('co1','j1',4,'cash',0,1,1,'1-1010','Kas')",
            "DELETE FROM journal_lines WHERE journal_entry_id = 'j1' AND line_no > 2",
        ),
    ] {
        sql(&w.db, change).unwrap();
        assert!(
            refused(&w, &w.review, "j1", v).contains(&"revision"),
            "{change}"
        );
        expect_guard(post(&w, "j1", v), "revision");
        sql(&w.db, undo).unwrap();
    }
    // A version bump with no saved revision behind it.
    sql(
        &w.db,
        "UPDATE journal_entries SET memo = 'diubah', row_version = row_version + 1 WHERE id = 'j1'",
    )
    .unwrap();
    expect_guard(post(&w, "j1", v + 1), "revision");
    sql(
        &w.db,
        "UPDATE journal_entries SET memo = 'Uji', row_version = row_version + 1 WHERE id = 'j1'",
    )
    .unwrap();
    expect_guard(post(&w, "j1", v + 2), "revision");
    assert_eq!(counter(&w.db), 0);
}

#[test]
fn the_receipt_and_post_snapshot_come_from_the_saved_revision() {
    let w = world();
    let v = draft(&w, "j1");
    post(&w, "j1", v).unwrap();
    assert_eq!(
        text(&w.db, "SELECT payload_hash FROM post_receipts"),
        "hash"
    );
    let snapshot =
        "(SELECT snapshot_json FROM journal_versions WHERE entry_id = 'j1' AND action = 'post')";
    assert_eq!(
        text(
            &w.db,
            &format!(
                "SELECT json_extract({snapshot}, '$.status') || json_extract({snapshot}, '$.ledger_seq') || json_extract({snapshot}, '$.lines[0].debit') || json_extract({snapshot}, '$.self_posted')"
            )
        ),
        "posted1500000"
    );
    assert_eq!(
        n(
            &w.db,
            &format!(
                "SELECT json_extract({snapshot}, '$.posted_by') = '{}'",
                w.review.identity
            )
        ),
        1
    );
    // Whatever the post saw, the audit row carries the draft as `before` and the posted content as `after`.
    assert!(
        text(
            &w.db,
            "SELECT before_json FROM customer_audit WHERE action = 'journal_post'"
        )
        .contains("\"draft\"")
    );
}

#[test]
fn drafting_opens_the_month_and_posting_needs_it_open() {
    let w = world();
    // The first draft of a month opens it, with its revision and an audit row; the second adds nothing.
    make_draft(&w, "aug", "2026-08-05", &two_lines(&w.db), 2).unwrap();
    assert_eq!(
        text(
            &w.db,
            "SELECT status FROM periods WHERE company_id = 'co1' AND period_year = 2026 AND period_month = 8"
        ),
        "open"
    );
    make_draft(&w, "aug2", "2026-08-06", &two_lines(&w.db), 2).unwrap();
    let opened = |db: &Connection| {
        (
            n(
                db,
                "SELECT count(*) FROM period_versions WHERE period_year = 2026 AND period_month = 8",
            ),
            n(
                db,
                "SELECT count(*) FROM customer_audit WHERE action = 'period_create' AND target = '2026-08'",
            ),
        )
    };
    assert_eq!(opened(&w.db), (1, 1));
    assert_eq!(
        text(
            &w.db,
            "SELECT action || actor_id FROM period_versions WHERE period_year = 2026 AND period_month = 8"
        ),
        format!("create{}", w.prep.identity)
    );
    // A month that has no row (written by direct SQL, as nothing in the API does) cannot post.
    sql(&w.db, &format!("INSERT INTO journal_entries (company_id, id, status, entry_date, period_year, period_month, source_type, drafted_by, drafted_at) VALUES ('co1', 'sep', 'draft', '2026-09-05', 2026, 9, 'manual', '{}', '{NOW}')", w.prep.identity)).unwrap();
    assert_eq!(refused(&w, &w.review, "sep", 1)[0], "period");
    expect_guard(post(&w, "sep", 1), "period");
    // Locked: refused. Reopened: posts. A lock that lands after the draft is saved still stops the post.
    let v = version_of(&w.db, "journal_entries", "co1", "aug");
    sql(
        &w.db,
        "UPDATE periods SET status = 'locked' WHERE period_month = 8",
    )
    .unwrap();
    assert_eq!(refused(&w, &w.review, "aug", v), ["period"]);
    expect_guard(post(&w, "aug", v), "period");
    sql(
        &w.db,
        "UPDATE periods SET status = 'open', row_version = row_version + 1 WHERE period_month = 8",
    )
    .unwrap();
    post(&w, "aug", v).unwrap();
    assert_eq!(counter(&w.db), 1);
    // Drafting stays allowed in a locked month, and a save into a new month opens that month.
    sql(
        &w.db,
        "UPDATE periods SET status = 'locked' WHERE period_month = 8",
    )
    .unwrap();
    make_draft(&w, "aug3", "2026-08-07", &two_lines(&w.db), 2).unwrap();
    let rows = roles(Permission::DraftCreate);
    let json = two_lines(&w.db);
    let v3 = version_of(&w.db, "journal_entries", "co1", "aug3");
    batch(
        &w.db,
        &journal::save_draft(
            &act(&w.prep, &rows),
            &Ids {
                command: "save-oct",
                entry: "aug3",
            },
            v3,
            &header("2026-10-02"),
            Some(&Lines {
                json: &json,
                count: 2,
            }),
            &keyed(
                &snap(&w.db, "2026-10-02", &json),
                "k-save-oct-0123456789abcdef",
            ),
        ),
    )
    .unwrap();
    assert_eq!(
        text(&w.db, "SELECT status FROM periods WHERE period_month = 10"),
        "open"
    );
}

#[test]
fn a_row_version_or_counter_at_the_limit_gets_its_own_refusal() {
    let w = world();
    let v = draft(&w, "j1");
    sql(
        &w.db,
        "UPDATE journal_entries SET row_version = 9223372036854775807 WHERE id = 'j1'",
    )
    .unwrap();
    let max = i64::MAX;
    let rows = roles(Permission::DraftCreate);
    let json = two_lines(&w.db);
    expect_guard(
        batch(
            &w.db,
            &journal::save_draft(
                &act(&w.prep, &rows),
                &Ids {
                    command: "save-max",
                    entry: "j1",
                },
                max,
                &header("2026-12-11"),
                Some(&Lines {
                    json: &json,
                    count: 2,
                }),
                &keyed(SNAP, "k-save-max-0123456789abcdef"),
            ),
        ),
        "version-limit",
    );
    let discard = roles(Permission::DraftDiscardOwn);
    expect_guard(
        batch(
            &w.db,
            &journal::discard_draft(
                &act(&w.prep, &discard),
                &Ids {
                    command: "discard-max",
                    entry: "j1",
                },
                max,
                "x",
                &keyed(SNAP, "k-discard-max-0123456789abcdef"),
            ),
        ),
        "version-limit",
    );
    assert!(refused(&w, &w.review, "j1", max).contains(&"version-limit"));
    expect_guard(post(&w, "j1", max), "version-limit");
    let _ = v;
    // The counter at its limit.
    let v2 = draft(&w, "j2");
    sql(&w.db, "DROP TRIGGER ledger_counters_step").unwrap();
    sql(
        &w.db,
        "UPDATE ledger_counters SET last_seq = 9223372036854775807",
    )
    .unwrap();
    assert_eq!(refused(&w, &w.review, "j2", v2), ["counter-limit"]);
    expect_guard(post(&w, "j2", v2), "counter-limit");
}

#[test]
fn the_check_queries_name_the_refusing_guard_without_any_error_text() {
    let w = world();
    let v = draft(&w, "j1");
    assert!(refused(&w, &w.review, "j1", v).is_empty());
    assert_eq!(refused(&w, &w.review, "j1", v + 7), ["draft", "revision"]);
    // The author (no post right, and the maker-checker rule) and an auditor.
    assert_eq!(refused(&w, &w.prep, "j1", v), ["auth", "maker"]);
    assert_eq!(refused(&w, &w.auditor, "j1", v)[0], "auth");
    // Unbalanced stored lines.
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 40000 WHERE journal_entry_id = 'j1' AND line_no = 1",
    )
    .unwrap();
    let list = refused(&w, &w.review, "j1", v);
    assert!(
        list.contains(&"balance") && list.contains(&"revision"),
        "{list:?}"
    );
    sql(
        &w.db,
        "UPDATE journal_lines SET debit_idr = 50000 WHERE journal_entry_id = 'j1' AND line_no = 1",
    )
    .unwrap();
    // An archived account.
    sql(
        &w.db,
        "UPDATE accounts SET status = 'archived', row_version = row_version + 1 WHERE id = 'cash'",
    )
    .unwrap();
    assert_eq!(refused(&w, &w.review, "j1", v), ["references"]);
    // Save, discard and reversal checks.
    let rows = roles(Permission::DraftCreate);
    let row = query(
        &w.db,
        &journal::draft_check(&act(&w.manager, &rows), "j1", v, None),
    );
    assert_eq!(
        row[0],
        ["1", "1", "0", "1"],
        "auth, draft, author, version-limit"
    );
    let rows = roles(Permission::DraftCreate);
    let row = query(&w.db, &journal::reversal_check(&act(&w.prep, &rows), "j1"));
    assert_eq!(
        row[0],
        ["1", "0", "1"],
        "auth, original (not posted), reversal"
    );
}

/// A create batch under `key` for a new entry `id`, as the API sends it.
fn create_under(w: &World, id: &str, key: &str) -> rusqlite::Result<Vec<Vec<String>>> {
    let rows = roles(Permission::DraftCreate);
    let json = two_lines(&w.db);
    let command = format!("cmd-{id}");
    batch(
        &w.db,
        &journal::create_draft(
            &act(&w.prep, &rows),
            &Ids {
                command: &command,
                entry: id,
            },
            &header("2026-12-11"),
            &Lines {
                json: &json,
                count: 2,
            },
            &keyed(&snap(&w.db, "2026-12-11", &json), key),
        ),
    )
}

#[test]
fn one_key_is_one_command_across_create_and_post() {
    // create -> post: the post under the create's key fails whole, takes no number, writes no receipt.
    let w = world();
    create_under(&w, "j1", "shared-key-0123456789abc").unwrap();
    let v = draft(&w, "j2");
    assert!(post_as(&w, &w.review, "j2", v, "shared-key-0123456789abc").is_err());
    assert_eq!(status_of(&w.db, "j2"), "draft");
    assert_eq!(counter(&w.db), 0);
    assert_eq!(n(&w.db, "SELECT count(*) FROM post_receipts"), 0);
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_versions WHERE action = 'post'"
        ),
        0
    );
    assert_eq!(assertions_left(&w.db), 0);
    // the lookup the API uses names the key as claimed by a create
    let found = query(&w.db, &journal::command("co1", "shared-key-0123456789abc"));
    assert_eq!(found.len(), 1);
    assert_eq!(found[0][0], "create");

    // post -> create: the create under the post's key fails whole, no second draft.
    let v = version_of(&w.db, "journal_entries", "co1", "j2");
    post_as(&w, &w.review, "j2", v, "post-key-0123456789abcd").unwrap();
    let entries = n(&w.db, "SELECT count(*) FROM journal_entries");
    assert!(create_under(&w, "j3", "post-key-0123456789abcd").is_err());
    assert_eq!(n(&w.db, "SELECT count(*) FROM journal_entries"), entries);
    assert_eq!(
        n(
            &w.db,
            "SELECT count(*) FROM journal_commands WHERE entry_id = 'j3'"
        ),
        0
    );
    assert_eq!(counter(&w.db), 1);
    assert_eq!(assertions_left(&w.db), 0);
    let found = query(&w.db, &journal::command("co1", "post-key-0123456789abcd"));
    assert_eq!(found.len(), 1);
    assert_eq!(found[0][0], "post");
    // another company's key space is separate
    assert!(query(&w.db, &journal::command("co2", "post-key-0123456789abcd")).is_empty());
    // and the receipt itself still replays
    let receipt = query(&w.db, &journal::receipt("co1", "post-key-0123456789abcd"));
    assert_eq!(receipt[0][0], "j2");
}

#[test]
fn a_retry_with_the_same_key_makes_no_second_draft_and_keeps_the_first_result() {
    let w = world();
    make_draft(&w, "j1", "2026-12-11", &two_lines(&w.db), 2).unwrap();
    let stored = text(
        &w.db,
        "SELECT result_json FROM journal_commands WHERE entry_id = 'j1'",
    );
    assert_eq!(
        stored,
        r#"{"id":"j1","status":"draft","row_version":"1","ledger_seq":null,"posted_at":null,"self_posted":null}"#
    );
    // The same key again (a lost answer) under a new entry id: the batch fails whole, nothing is added.
    let rows = roles(Permission::DraftCreate);
    let json = two_lines(&w.db);
    let retry = batch(
        &w.db,
        &journal::create_draft(
            &act(&w.prep, &rows),
            &Ids {
                command: "cmd-retry",
                entry: "j1-again",
            },
            &header("2026-12-11"),
            &Lines {
                json: &json,
                count: 2,
            },
            &keyed(
                &snap(&w.db, "2026-12-11", &json),
                "create-j1-0123456789abcdef",
            ),
        ),
    );
    assert!(retry.is_err());
    assert_eq!(n(&w.db, "SELECT count(*) FROM journal_entries"), 1);
    assert_eq!(assertions_left(&w.db), 0);
    let found = query(
        &w.db,
        &journal::command("co1", "create-j1-0123456789abcdef"),
    );
    assert_eq!(found[0][..2], ["create".to_string(), "j1".to_string()]);
    assert!(
        query(
            &w.db,
            &journal::command("co2", "create-j1-0123456789abcdef")
        )
        .is_empty()
    );
    // Save, discard and reversal write their own stored result.
    let v = version_of(&w.db, "journal_entries", "co1", "j1");
    batch(
        &w.db,
        &journal::save_draft(
            &act(&w.prep, &rows),
            &Ids {
                command: "save-r",
                entry: "j1",
            },
            v,
            &header("2026-12-12"),
            Some(&Lines {
                json: &json,
                count: 2,
            }),
            &keyed(
                &snap(&w.db, "2026-12-12", &json),
                "k-save-r-0123456789abcdef",
            ),
        ),
    )
    .unwrap();
    assert!(text(&w.db, "SELECT result_json FROM journal_commands WHERE idempotency_key = 'k-save-r-0123456789abcdef'").contains(r#""row_version":"2""#));
    assert_eq!(
        text(
            &w.db,
            "SELECT action FROM journal_commands WHERE idempotency_key = 'k-save-r-0123456789abcdef'"
        ),
        "save"
    );
}
