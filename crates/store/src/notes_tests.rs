//! Tests for migration 0012: who may write the notes of a period, when, and what is kept of each save.

use crate::batch::{Stmt, stmt};
use crate::journal_tests::{World, act, roles, sql, world};
use crate::ledger;
use crate::reporting::notes;
use crate::testkit::{Member, company, count, member, query, run, text};
use aequitas_core::access::Permission;

const YEAR: (i64, i64) = (202601, 202612);
const PERIOD: &str = "2026-01_2026-12";
const ONE: &str = r#"[{"title":"Informasi umum","body":"<script>alert(1)</script>\nbaris dua"}]"#;

/// The batch of one save and the answer of its last statement: rows changed, allowed, the framework.
fn save(
    w: &World,
    who: &Member,
    audit: &str,
    months: (i64, i64),
    sections: &str,
    version: Option<i64>,
) -> rusqlite::Result<(usize, String, String)> {
    let allowed = roles(Permission::DraftCreate);
    let statements: Vec<Stmt> = notes::save(
        &act(who, &allowed),
        audit,
        PERIOD,
        months,
        sections,
        version,
    );
    let (write, answer) = statements.split_at(statements.len() - 1);
    let changed = run(&w.db, write)?;
    let answer = query(&w.db, &answer[0]).remove(0);
    Ok((changed, answer[0].clone(), answer[1].clone()))
}

/// A world whose company records SAK EMKM since 2026.
fn recorded() -> (World, Member) {
    let w = world();
    let owner = member(&w.db, "co1", "owner");
    let allowed = roles(Permission::CompanySettings);
    let done = run(
        &w.db,
        &ledger::set_emkm(
            &act(&owner, &allowed),
            "e1",
            Some("2026-01-01"),
            1,
            "memenuhi",
        ),
    )
    .unwrap();
    assert_eq!(done, 1);
    (w, owner)
}

fn kept(w: &World) -> (i64, i64) {
    (
        count(&w.db, "SELECT count(*) FROM statement_notes_versions"),
        count(
            &w.db,
            "SELECT count(*) FROM customer_audit WHERE action = 'statement_notes_save'",
        ),
    )
}

#[test]
fn every_save_compares_the_version_and_keeps_one_version_and_one_audit_row() {
    let (w, owner) = recorded();
    assert_eq!(save(&w, &w.prep, "a1", YEAR, ONE, None).unwrap().0, 1);
    assert_eq!(kept(&w), (1, 1));
    assert_eq!(
        save(&w, &w.manager, "a2", YEAR, "[]", Some(1)).unwrap().0,
        1
    );
    assert_eq!(kept(&w), (2, 2));
    // A stale version writes nothing and is still allowed: the caller answers 409.
    let (changed, allowed, from) = save(&w, &owner, "a3", YEAR, ONE, Some(1)).unwrap();
    assert_eq!(
        (changed, allowed.as_str(), from.as_str()),
        (0, "1", "2026-01-01")
    );
    assert_eq!(kept(&w), (2, 2));
    let row = query(&w.db, &notes::get("co1", YEAR));
    assert_eq!(row, [["[]".to_string(), "2".to_string()]]);
    let history = query(&w.db, &notes::history_page("co1", YEAR, None, 10));
    assert_eq!(history.len(), 2);
    assert_eq!(history[1][1], "notes_save");
    assert!(
        history[1][2].contains("<script>alert(1)</script>\\nbaris dua"),
        "{history:?}"
    );
    assert_eq!(history[1][4], "Person preparer");
    assert_eq!(
        text(
            &w.db,
            "SELECT target || ' ' || (before_json IS NOT NULL) FROM customer_audit WHERE id = 'a2'"
        ),
        "2026-01_2026-12 1"
    );
    // Each exact range has notes of its own.
    assert!(query(&w.db, &notes::get("co1", (202612, 202612))).is_empty());
}

#[test]
fn two_first_saves_at_once_give_one_row() {
    let (w, _) = recorded();
    assert_eq!(save(&w, &w.prep, "a1", YEAR, ONE, None).unwrap().0, 1);
    let second = save(&w, &w.manager, "a2", YEAR, "[]", None).unwrap_err();
    assert!(
        second.to_string().contains("statement_notes.company_id"),
        "{second}"
    );
    assert_eq!(kept(&w), (1, 1));
    assert_eq!(query(&w.db, &notes::get("co1", YEAR))[0][1], "1");
}

#[test]
fn only_preparer_manager_and_owner_write_under_a_covering_record() {
    let (w, owner) = recorded();
    for who in [&w.review, &w.closer, &w.auditor] {
        let (changed, allowed, _) = save(&w, who, "no", YEAR, ONE, None).unwrap();
        assert_eq!((changed, allowed.as_str()), (0, "0"));
    }
    // A member of another company cannot write here.
    company(&w.db, "co2", "active");
    let other = member(&w.db, "co2", "owner");
    let outsider = Member {
        company: "co1".to_string(),
        ..other
    };
    assert_eq!(save(&w, &outsider, "no", YEAR, ONE, None).unwrap().0, 0);
    // Months that start before the recorded date are not covered.
    let (changed, allowed, _) = save(&w, &owner, "no", (202512, 202512), ONE, None).unwrap();
    assert_eq!((changed, allowed.as_str()), (0, "1"));
    sql(
        &w.db,
        "UPDATE companies SET status = 'suspended' WHERE id = 'co1'",
    )
    .unwrap();
    assert_eq!(save(&w, &owner, "no", YEAR, ONE, None).unwrap().0, 0);
    sql(
        &w.db,
        "UPDATE companies SET status = 'active' WHERE id = 'co1'",
    )
    .unwrap();
    assert_eq!(kept(&w), (0, 0));
    for (at, who) in [&w.prep, &w.manager, &owner].into_iter().enumerate() {
        let month = 202601 + at as i64;
        assert_eq!(
            save(&w, who, &format!("a{at}"), (month, month), ONE, None)
                .unwrap()
                .0,
            1
        );
    }
    // Withdrawn: nothing more is written, and what was saved stays readable.
    let allowed = roles(Permission::CompanySettings);
    run(
        &w.db,
        &ledger::set_emkm(&act(&owner, &allowed), "e2", None, 2, "salah"),
    )
    .unwrap();
    for version in [None, Some(1)] {
        let months = if version.is_some() {
            (202601, 202601)
        } else {
            YEAR
        };
        let (changed, allowed, from) = save(&w, &owner, "no", months, "[]", version).unwrap();
        assert_eq!((changed, allowed.as_str(), from.as_str()), (0, "1", "NULL"));
    }
    assert_eq!(
        query(&w.db, &notes::get("co1", (202601, 202601)))[0][0],
        ONE
    );
    assert_eq!(
        query(
            &w.db,
            &notes::history_page("co1", (202601, 202601), None, 10)
        )
        .len(),
        1
    );
}

#[test]
fn a_locked_month_takes_notes() {
    let (w, owner) = recorded();
    sql(&w.db, "INSERT INTO periods (company_id, period_year, period_month, status) VALUES ('co1', 2026, 3, 'locked')").unwrap();
    assert_eq!(
        save(&w, &owner, "a1", (202603, 202603), ONE, None)
            .unwrap()
            .0,
        1
    );
}

#[test]
fn history_stays_and_the_database_takes_only_a_short_list() {
    let (w, owner) = recorded();
    save(&w, &owner, "a1", YEAR, ONE, None).unwrap();
    for change in [
        "UPDATE statement_notes_versions SET snapshot_json = '{}'",
        "DELETE FROM statement_notes_versions",
        "DELETE FROM statement_notes",
    ] {
        assert!(sql(&w.db, change).is_err(), "{change}");
    }
    let long = format!("[\"{}\"]", "a".repeat(100_000));
    let many = format!("[{}0]", "0,".repeat(20));
    for bad in ["{}", "[", "1", long.as_str(), many.as_str()] {
        let update = stmt(
            "UPDATE statement_notes SET sections_json = ?1",
            vec![bad.into()],
        );
        assert!(
            run(&w.db, &[update]).is_err(),
            "{}",
            &bad[..bad.len().min(20)]
        );
    }
}
