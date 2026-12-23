//! Tests for the reference records: migration 0003, seed, guarded writes and history.

use crate::batch::Actor;
use crate::testkit::{Member, company, count, member, open, query, run, text};
use crate::{accounts, closing, contacts, ledger};
use aequitas_core::access::{Permission, role_names_with};
use aequitas_core::accounts::new_account;
use aequitas_core::contacts::validate;
use rusqlite::Connection;

const NOW: &str = "2026-12-11T03:00:00.000Z";
const STARTERS: [(&str, &str, &str); 9] = [
    ("1-1010", "Kas", "asset"),
    ("1-1015", "Bank", "asset"),
    ("1-1020", "Piutang usaha", "asset"),
    ("2-1010", "Utang usaha", "liability"),
    ("3-1010", "Modal disetor", "equity"),
    ("3-2010", "Saldo laba", "equity"),
    ("4-1010", "Pendapatan", "revenue"),
    ("5-1010", "Beban usaha", "expense"),
    ("5-1030", "Beban administrasi bank", "expense"),
];

fn actor<'a>(who: &'a Member, roles: &'a [&'static str]) -> Actor<'a> {
    Actor {
        company_id: &who.company,
        session_id: &who.session,
        membership_id: &who.membership,
        identity_id: &who.identity,
        now: NOW,
        roles,
    }
}

fn chart_roles() -> Vec<&'static str> {
    role_names_with(Permission::ChartManage)
}

fn kas_like(code: &str, name: &str) -> aequitas_core::accounts::NewAccount {
    new_account(code, name, "asset", None, None).unwrap()
}

fn add_account(connection: &Connection, who: &Member, id: &str, code: &str) -> usize {
    let roles = chart_roles();
    let ids = accounts::Ids {
        id,
        audit_id: &format!("audit-{id}"),
    };
    run(
        connection,
        &accounts::insert(&actor(who, &roles), &ids, &kas_like(code, "Akun uji"), None),
    )
    .unwrap()
}

fn seeded_pairs(connection: &Connection, company: &str) -> Vec<(String, String, String)> {
    query(
        connection,
        &crate::batch::stmt(
            "SELECT code, name_id, kind FROM accounts WHERE company_id = ?1 AND id IN
               ('cash','bank','accounts-receivable','accounts-payable','paid-in-capital','retained-earnings','revenue','operating-expense','bank-fees')
             ORDER BY code",
            vec![company.into()],
        ),
    )
    .into_iter()
    .map(|row| (row[0].clone(), row[1].clone(), row[2].clone()))
    .collect()
}

#[test]
fn migration_backfills_companies_that_already_exist() {
    let connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch("PRAGMA foreign_keys = ON")
        .unwrap();
    connection
        .execute_batch(crate::access::MIGRATION_SQL)
        .unwrap();
    connection
        .execute_batch(crate::access::LOCALE_MIGRATION_SQL)
        .unwrap();
    for id in ["co-a", "co-b"] {
        company(&connection, id, "active");
    }
    member(&connection, "co-a", "owner");
    connection
        .execute_batch(ledger::MIGRATION_SQL)
        .expect("0003 applies on a populated database");

    for id in ["co-a", "co-b"] {
        let expected: Vec<_> = STARTERS
            .iter()
            .map(|(c, n, k)| (c.to_string(), n.to_string(), k.to_string()))
            .collect();
        assert_eq!(seeded_pairs(&connection, id), expected, "{id}");
        let sql = |table: &str| format!("SELECT count(*) FROM {table} WHERE company_id = '{id}'");
        assert_eq!(count(&connection, &sql("accounts")), 9);
        assert_eq!(count(&connection, &sql("account_versions")), 9);
        assert_eq!(count(&connection, &sql("periods")), 1);
        assert_eq!(count(&connection, &sql("period_versions")), 1);
        assert_eq!(count(&connection, &sql("ledger_settings")), 1);
        assert_eq!(count(&connection, &sql("ledger_settings_versions")), 1);
        assert_eq!(
            count(
                &connection,
                &format!("SELECT last_seq FROM ledger_counters WHERE company_id = '{id}'")
            ),
            0
        );
        assert_eq!(
            count(
                &connection,
                &format!("SELECT solo_override FROM ledger_settings WHERE company_id = '{id}'")
            ),
            0
        );
    }
    let open_months = text(
        &connection,
        "SELECT status FROM periods WHERE company_id = 'co-a'",
    );
    assert_eq!(open_months, "open");
    assert_eq!(
        text(
            &connection,
            "SELECT printf('%04d-%02d', period_year, period_month) FROM periods WHERE company_id = 'co-a'"
        ),
        text(&connection, "SELECT strftime('%Y-%m', 'now', '+7 hours')")
    );
    assert_eq!(
        text(
            &connection,
            "SELECT control_subledger FROM accounts WHERE id = 'accounts-receivable' AND company_id = 'co-a'"
        ),
        "ar"
    );
    assert_eq!(
        text(
            &connection,
            "SELECT control_subledger FROM accounts WHERE id = 'accounts-payable' AND company_id = 'co-a'"
        ),
        "ap"
    );
}

#[test]
fn seeding_again_changes_nothing_and_keeps_user_records() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    let roles = chart_roles();
    // A user edit and a user account that already holds a starter code.
    let ids = accounts::Ids {
        id: "cash",
        audit_id: "audit-rename",
    };
    let renamed = accounts::edit(
        &actor(&owner, &roles),
        &ids,
        "1-1010",
        "Kas besar",
        None,
        1,
        Some("ganti nama"),
    );
    assert_eq!(run(&connection, &renamed).unwrap(), 1);
    company(&connection, "co-b", "active");
    connection
        .execute(
            "DELETE FROM accounts WHERE company_id = 'co-b' AND id = 'bank'",
            [],
        )
        .expect_err("accounts are never deleted");
    let before = (
        count(&connection, "SELECT count(*) FROM accounts"),
        count(&connection, "SELECT count(*) FROM account_versions"),
        count(&connection, "SELECT count(*) FROM periods"),
    );
    // Run the backfill block again, as a repeated initialization would.
    let tail = ledger::MIGRATION_SQL
        .split("-- BACKFILL")
        .nth(1)
        .expect("backfill block");
    let statements = tail.split_once('\n').unwrap().1;
    connection
        .execute_batch(statements)
        .expect("backfill is repeatable");
    connection.execute_batch(statements).expect("and again");
    let after = (
        count(&connection, "SELECT count(*) FROM accounts"),
        count(&connection, "SELECT count(*) FROM account_versions"),
        count(&connection, "SELECT count(*) FROM periods"),
    );
    assert_eq!(before, after);
    assert_eq!(
        text(
            &connection,
            "SELECT name_id FROM accounts WHERE company_id = 'co-a' AND id = 'cash'"
        ),
        "Kas besar"
    );
    assert_eq!(
        count(
            &connection,
            "SELECT row_version FROM accounts WHERE company_id = 'co-a' AND id = 'cash'"
        ),
        2
    );
}

#[test]
fn a_new_company_is_seeded_in_its_own_insert() {
    let connection = open();
    company(&connection, "co-new", "active");
    assert_eq!(seeded_pairs(&connection, "co-new").len(), 9);
    assert_eq!(
        count(
            &connection,
            "SELECT last_seq FROM ledger_counters WHERE company_id = 'co-new'"
        ),
        0
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM periods WHERE company_id = 'co-new'"
        ),
        1
    );
    // The seeded revision matches what the write path would store for the same row, but for the fields
    // of 0011, which the seed trigger predates and which start null.
    let seeded = text(
        &connection,
        "SELECT snapshot_json FROM account_versions WHERE company_id = 'co-new' AND id = 'cash'",
    );
    let live = text(
        &connection,
        &format!(
            "SELECT json_remove({}, '$.statement_line') FROM accounts WHERE company_id = 'co-new' AND id = 'cash'",
            accounts::ENTITY.snapshot
        ),
    );
    assert_eq!(seeded, live);
    let live_settings = text(
        &connection,
        &format!(
            "SELECT json_remove({}, '$.emkm_from') FROM ledger_settings WHERE company_id = 'co-new'",
            ledger::ENTITY.snapshot
        ),
    );
    assert_eq!(
        text(
            &connection,
            "SELECT snapshot_json FROM ledger_settings_versions WHERE company_id = 'co-new'"
        ),
        live_settings
    );
}

#[test]
fn create_writes_account_revision_and_audit_together() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    assert_eq!(add_account(&connection, &owner, "acc-1", "1-2000"), 1);
    assert_eq!(
        count(
            &connection,
            "SELECT row_version FROM accounts WHERE id = 'acc-1'"
        ),
        1
    );
    assert_eq!(
        text(
            &connection,
            "SELECT snapshot_json FROM account_versions WHERE id = 'acc-1' AND version = 1"
        ),
        r#"{"code":"1-2000","name":"Akun uji","kind":"asset","parent_id":null,"control_subledger":"none","status":"active","statement_line":null}"#
    );
    assert_eq!(
        text(
            &connection,
            "SELECT action FROM customer_audit WHERE target = 'acc-1'"
        ),
        "account_create"
    );
    assert_eq!(
        text(
            &connection,
            "SELECT actor_id FROM customer_audit WHERE target = 'acc-1'"
        ),
        owner.identity
    );
    assert_eq!(
        count(
            &connection,
            "SELECT before_json IS NULL FROM customer_audit WHERE target = 'acc-1'"
        ),
        1
    );
}

#[test]
fn a_stale_version_writes_nothing() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    add_account(&connection, &owner, "acc-1", "1-2000");
    let roles = chart_roles();
    let ids = accounts::Ids {
        id: "acc-1",
        audit_id: "audit-edit-1",
    };
    let edit = |expected: i64, audit_id: &str, name: &str| {
        let ids = accounts::Ids {
            id: ids.id,
            audit_id,
        };
        run(
            &connection,
            &accounts::edit(
                &actor(&owner, &roles),
                &ids,
                "1-2000",
                name,
                None,
                expected,
                Some("koreksi"),
            ),
        )
        .unwrap()
    };
    assert_eq!(edit(1, "audit-edit-1", "Satu"), 1);
    assert_eq!(
        edit(1, "audit-edit-2", "Dua"),
        0,
        "second writer holds version 1"
    );
    assert_eq!(
        count(
            &connection,
            "SELECT row_version FROM accounts WHERE id = 'acc-1'"
        ),
        2
    );
    assert_eq!(
        text(
            &connection,
            "SELECT name_id FROM accounts WHERE id = 'acc-1'"
        ),
        "Satu"
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM account_versions WHERE id = 'acc-1'"
        ),
        2
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM customer_audit WHERE target = 'acc-1'"
        ),
        2
    );
    // Even when the stale number happens to equal the next version, nothing is recorded.
    assert_eq!(edit(2, "audit-edit-3", "Tiga"), 1);
    assert_eq!(edit(3, "audit-edit-4", "Empat"), 1);
    assert_eq!(edit(3, "audit-edit-5", "Lima"), 0);
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM customer_audit WHERE target = 'acc-1'"
        ),
        4
    );
    let audit = text(
        &connection,
        "SELECT before_json FROM customer_audit WHERE id = 'audit-edit-4'",
    );
    assert!(
        audit.contains("Tiga"),
        "before_json is the previous revision: {audit}"
    );
}

#[test]
fn a_failing_audit_rolls_the_whole_batch_back() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    connection
        .execute(
            "INSERT INTO customer_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id)
             VALUES ('audit-taken', 'x', ?1, 'customer', 'p', 'co-a', 'a', 't', 'r')",
            [NOW],
        )
        .unwrap();
    let roles = chart_roles();
    let ids = accounts::Ids {
        id: "acc-x",
        audit_id: "audit-taken",
    };
    let result = run(
        &connection,
        &accounts::insert(&actor(&owner, &roles), &ids, &kas_like("1-9999", "X"), None),
    );
    assert!(result.is_err(), "duplicate audit id must abort the batch");
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM accounts WHERE id = 'acc-x'"
        ),
        0
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM account_versions WHERE id = 'acc-x'"
        ),
        0
    );
}

#[test]
fn the_write_rechecks_role_session_and_subscription() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    let preparer = member(&connection, "co-a", "preparer");
    let roles = chart_roles();
    let try_create = |who: &Member, id: &str, code: &str| {
        let ids = accounts::Ids {
            id,
            audit_id: &format!("audit-{id}"),
        };
        run(
            &connection,
            &accounts::insert(&actor(who, &roles), &ids, &kas_like(code, "Uji"), None),
        )
        .unwrap()
    };
    assert_eq!(
        try_create(&preparer, "p-1", "1-3001"),
        0,
        "a preparer holds no chart permission"
    );
    assert_eq!(try_create(&owner, "o-1", "1-3002"), 1);
    // The role is removed after the preflight read: the batch itself refuses.
    connection
        .execute(
            "UPDATE membership_roles SET status = 'inactive' WHERE membership_id = ?1",
            [&owner.membership],
        )
        .unwrap();
    assert_eq!(try_create(&owner, "o-2", "1-3003"), 0);
    connection
        .execute(
            "UPDATE membership_roles SET status = 'active' WHERE membership_id = ?1",
            [&owner.membership],
        )
        .unwrap();
    assert_eq!(try_create(&owner, "o-2", "1-3003"), 1);
    // A revoked session context.
    connection
        .execute(
            "UPDATE session_contexts SET revoked_at = ?1 WHERE session_id = ?2",
            [NOW, &owner.session],
        )
        .unwrap();
    assert_eq!(try_create(&owner, "o-3", "1-3004"), 0);
    connection
        .execute(
            "UPDATE session_contexts SET revoked_at = NULL WHERE session_id = ?1",
            [&owner.session],
        )
        .unwrap();
    // Subscription states.
    for status in ["suspended", "ended"] {
        connection
            .execute(
                "UPDATE companies SET status = ?1 WHERE id = 'co-a'",
                [status],
            )
            .unwrap();
        assert_eq!(try_create(&owner, "o-4", "1-3005"), 0, "{status}");
    }
    connection
        .execute(
            "UPDATE companies SET status = 'past_due' WHERE id = 'co-a'",
            [],
        )
        .unwrap();
    assert_eq!(
        try_create(&owner, "o-4", "1-3005"),
        0,
        "past due without a recorded event fails closed"
    );
    let event = |id: &str, effective: &str| {
        connection
            .execute(
                "INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at)
                 VALUES (?1, 'co-a', 'active', 'past_due', 'op', 'r', ?2, ?2)",
                [id, effective],
            )
            .unwrap();
    };
    event("e-old", "2026-12-01T00:00:00.000Z");
    assert_eq!(
        try_create(&owner, "o-4", "1-3005"),
        0,
        "day 11 is past the seven days"
    );
    event("e-new", "2026-12-10T00:00:00.000Z");
    assert_eq!(
        try_create(&owner, "o-4", "1-3005"),
        1,
        "day 2 still allows writes"
    );
    // Every refusal left no revision and no audit behind.
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM accounts WHERE code LIKE '1-300%'"
        ),
        3
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM customer_audit WHERE action = 'account_create'"
        ),
        3
    );
}

#[test]
fn companies_stay_apart() {
    let connection = open();
    company(&connection, "co-a", "active");
    company(&connection, "co-b", "active");
    let owner_a = member(&connection, "co-a", "owner");
    let owner_b = member(&connection, "co-b", "owner");
    let roles = chart_roles();
    // A can reach B's account only by id: the write matches no row.
    let ids = accounts::Ids {
        id: "cash",
        audit_id: "audit-cross",
    };
    let foreign = accounts::edit(
        &actor(&owner_a, &roles),
        &ids,
        "1-1010",
        "Dibajak",
        None,
        1,
        None,
    );
    let mut foreign_b = foreign.clone();
    foreign_b[0].params[0] = "co-b".into(); // B's row with A's session: the guard refuses.
    assert_eq!(run(&connection, &foreign_b).unwrap(), 0);
    assert_eq!(
        text(
            &connection,
            "SELECT name_id FROM accounts WHERE company_id = 'co-b' AND id = 'cash'"
        ),
        "Kas"
    );
    // The same code may exist in both companies.
    assert_eq!(add_account(&connection, &owner_a, "same-1", "1-7000"), 1);
    assert_eq!(add_account(&connection, &owner_b, "same-2", "1-7000"), 1);
    // A parent from another company is rejected by the composite foreign key.
    let attempt = connection.execute(
        "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co-a', 'child', '1-7100', 'Anak', 'asset', 'same-2')",
        [],
    );
    assert!(attempt.is_err());
    // A revision cannot point at another company's record.
    let attempt = connection.execute(
        "INSERT INTO account_versions (company_id, id, version, action, snapshot_json, actor_id, at) VALUES ('co-a', 'same-2', 9, 'x', '{}', 'p', 't')",
        [],
    );
    assert!(attempt.is_err());
    // Reads are scoped by company too.
    assert!(query(&connection, &accounts::get("co-a", "same-2")).is_empty());
    assert_eq!(
        query(&connection, &accounts::get("co-b", "same-2")).len(),
        1
    );
}

#[test]
fn history_and_audit_rows_cannot_be_changed() {
    let connection = open();
    company(&connection, "co-a", "active");
    for sql in [
        "UPDATE account_versions SET reason = 'x'",
        "DELETE FROM account_versions",
        "UPDATE period_versions SET reason = 'x'",
        "DELETE FROM period_versions",
        "UPDATE ledger_settings_versions SET reason = 'x'",
        "DELETE FROM ledger_settings_versions",
        "DELETE FROM accounts",
        "DELETE FROM periods",
    ] {
        assert!(connection.execute(sql, []).is_err(), "{sql}");
    }
    // Contacts have no starter rows. Add one, then the same guards apply.
    let who = member(&connection, "co-a", "preparer");
    let roles = role_names_with(Permission::DraftCreate);
    let ids = contacts::Ids {
        id: "ct-1",
        audit_id: "audit-ct-1",
    };
    run(
        &connection,
        &contacts::insert(
            &actor(&who, &roles),
            &ids,
            &validate("PT Maju", "customer", None, None).unwrap(),
        ),
    )
    .unwrap();
    assert!(
        connection
            .execute("UPDATE contact_versions SET reason = 'x'", [])
            .is_err()
    );
    assert!(
        connection
            .execute("DELETE FROM contact_versions", [])
            .is_err()
    );
    assert!(connection.execute("DELETE FROM contacts", []).is_err());
}

#[test]
fn account_classification_and_parent_rules() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    add_account(&connection, &owner, "acc-1", "1-4000");
    for sql in [
        "UPDATE accounts SET kind = 'liability' WHERE id = 'acc-1'",
        "UPDATE accounts SET control_subledger = 'ar' WHERE id = 'acc-1'",
        "UPDATE accounts SET parent_id = 'cash' WHERE id = 'acc-1'",
        "UPDATE accounts SET id = 'other' WHERE id = 'acc-1'",
    ] {
        let error = connection.execute(sql, []).unwrap_err().to_string();
        assert!(error.contains("classification is fixed"), "{sql}: {error}");
    }
    let child = |id: &str, code: &str, kind: &str| {
        connection.execute(
            "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co-a', ?1, ?2, 'Anak', ?3, 'cash')",
            [id, code, kind],
        )
    };
    assert!(child("c-ok", "1-4100", "asset").is_ok());
    assert!(
        child("c-bad", "1-4200", "liability")
            .unwrap_err()
            .to_string()
            .contains("same kind")
    );
    connection
        .execute(
            "UPDATE accounts SET status = 'archived' WHERE id = 'bank'",
            [],
        )
        .unwrap();
    let archived = connection.execute(
        "INSERT INTO accounts (company_id, id, code, name_id, kind, parent_id) VALUES ('co-a', 'c-arch', '1-4300', 'Anak', 'asset', 'bank')",
        [],
    );
    assert!(archived.is_err(), "an archived parent cannot take a child");
    // A control account must fit its kind.
    let bad_control = connection.execute(
        "INSERT INTO accounts (company_id, id, code, name_id, kind, control_subledger) VALUES ('co-a', 'x', '9-9', 'X', 'equity', 'ar')",
        [],
    );
    assert!(bad_control.is_err());
    // The code is unique per company.
    assert!(
        run(
            &connection,
            &accounts::insert(
                &actor(&owner, &chart_roles()),
                &accounts::Ids {
                    id: "dup",
                    audit_id: "audit-dup"
                },
                &kas_like("1-1010", "Dobel"),
                None,
            )
        )
        .is_err()
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM account_versions WHERE id = 'dup'"
        ),
        0
    );
}

#[test]
fn archive_and_reactivate_follow_the_status() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    let roles = chart_roles();
    let run_it = |archive: bool, version: i64, audit: &str| {
        let ids = accounts::Ids {
            id: "cash",
            audit_id: audit,
        };
        run(
            &connection,
            &accounts::set_archived(
                &actor(&owner, &roles),
                &ids,
                archive,
                version,
                "tidak dipakai",
            ),
        )
        .unwrap()
    };
    assert_eq!(
        run_it(false, 1, "a1"),
        0,
        "an active account cannot be reactivated"
    );
    assert_eq!(run_it(true, 1, "a2"), 1);
    assert_eq!(run_it(true, 2, "a3"), 0, "already archived");
    assert_eq!(run_it(false, 2, "a4"), 1);
    assert_eq!(
        text(
            &connection,
            "SELECT status FROM accounts WHERE id = 'cash' AND company_id = 'co-a'"
        ),
        "active"
    );
    let rows = query(
        &connection,
        &accounts::history_page("co-a", "cash", None, 50),
    );
    let actions: Vec<_> = rows.iter().map(|row| row[1].as_str()).collect();
    assert_eq!(actions, ["reactivate", "archive", "seed"]);
    assert_eq!(rows[0][4], "Person owner");
    assert_eq!(rows[2][4], "NULL", "the system seed has no person");
    assert_eq!(rows[0][6], "tidak dipakai");
}

#[test]
fn history_pages_newest_first() {
    let connection = open();
    company(&connection, "co-a", "active");
    let owner = member(&connection, "co-a", "owner");
    let roles = chart_roles();
    for version in 1..=4 {
        let ids = accounts::Ids {
            id: "cash",
            audit_id: &format!("h{version}"),
        };
        run(
            &connection,
            &accounts::edit(
                &actor(&owner, &roles),
                &ids,
                "1-1010",
                &format!("Kas {version}"),
                None,
                version,
                None,
            ),
        )
        .unwrap();
    }
    let page = query(
        &connection,
        &accounts::history_page("co-a", "cash", None, 2),
    );
    assert_eq!(
        page.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["5", "4", "3"],
        "limit + 1 rows say there is more"
    );
    let next = query(
        &connection,
        &accounts::history_page("co-a", "cash", Some(4), 2),
    );
    assert_eq!(
        next.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["3", "2", "1"]
    );
    assert!(
        query(
            &connection,
            &accounts::history_page("co-b", "cash", None, 2)
        )
        .is_empty()
    );
}

#[test]
fn account_list_pages_by_code() {
    let connection = open();
    company(&connection, "co-a", "active");
    let page = query(&connection, &accounts::list("co-a", None, 4));
    assert_eq!(page.len(), 5);
    assert_eq!(page[0][1], "1-1010");
    let next = query(&connection, &accounts::list("co-a", Some("1-1020"), 4));
    assert_eq!(next[0][1], "2-1010");
    assert_eq!(next.len(), 5);
    assert_eq!(
        query(&connection, &accounts::list("co-a", Some("5-1030"), 4)).len(),
        0
    );
}

#[test]
fn contacts_are_created_edited_archived_and_listed_by_name() {
    let connection = open();
    company(&connection, "co-a", "active");
    let preparer = member(&connection, "co-a", "preparer");
    let roles = role_names_with(Permission::DraftCreate);
    let make = |id: &str, name: &str| {
        let ids = contacts::Ids {
            id,
            audit_id: &format!("audit-{id}"),
        };
        let fields = validate(name, "supplier", Some("Jl. Mawar 1"), Some("a@b.co")).unwrap();
        run(
            &connection,
            &contacts::insert(&actor(&preparer, &roles), &ids, &fields),
        )
        .unwrap()
    };
    assert_eq!(make("c2", "Budi"), 1);
    assert_eq!(make("c1", "Ani"), 1);
    assert_eq!(make("c3", "Ani"), 1, "names may repeat");
    let rows = query(&connection, &contacts::list("co-a", None, "", 10));
    assert_eq!(
        rows.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["c1", "c3", "c2"]
    );
    let after = query(
        &connection,
        &contacts::list("co-a", Some(("Ani", "c1")), "", 10),
    );
    assert_eq!(
        after.iter().map(|r| r[0].as_str()).collect::<Vec<_>>(),
        ["c3", "c2"]
    );
    // Search matches name or email anywhere, ignores case, treats % and _ as plain text, and pages.
    let ids_of = |search: &str, after: Option<(&str, &str)>, limit: usize| {
        query(&connection, &contacts::list("co-a", after, search, limit))
            .iter()
            .map(|r| r[0].clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(ids_of("bud", None, 10), ["c2"]);
    assert_eq!(ids_of("A@B.CO", None, 10), ["c1", "c3", "c2"]);
    assert!(ids_of("%", None, 10).is_empty());
    assert!(ids_of("_", None, 10).is_empty());
    assert_eq!(
        ids_of("a@b", Some(("Ani", "c1")), 1),
        ["c3", "c2"],
        "limit + 1 for the next cursor"
    );
    let ids = contacts::Ids {
        id: "c1",
        audit_id: "audit-edit-c1",
    };
    let fields = validate("Ani Wijaya", "both", None, None).unwrap();
    assert_eq!(
        run(
            &connection,
            &contacts::edit(&actor(&preparer, &roles), &ids, &fields, 1, None)
        )
        .unwrap(),
        1
    );
    assert_eq!(
        run(
            &connection,
            &contacts::edit(&actor(&preparer, &roles), &ids, &fields, 1, None)
        )
        .unwrap(),
        0
    );
    let ids = contacts::Ids {
        id: "c1",
        audit_id: "audit-arch-c1",
    };
    assert_eq!(
        run(
            &connection,
            &contacts::set_archived(&actor(&preparer, &roles), &ids, true, 2, "dobel")
        )
        .unwrap(),
        1
    );
    assert_eq!(
        text(&connection, "SELECT status FROM contacts WHERE id = 'c1'"),
        "archived"
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM contact_versions WHERE id = 'c1'"
        ),
        3
    );
    // A reviewer holds no draft permission.
    let reviewer = member(&connection, "co-a", "reviewer");
    let ids = contacts::Ids {
        id: "c9",
        audit_id: "audit-c9",
    };
    let fields = validate("Tidak boleh", "other", None, None).unwrap();
    assert_eq!(
        run(
            &connection,
            &contacts::insert(&actor(&reviewer, &roles), &ids, &fields)
        )
        .unwrap(),
        0
    );
}

#[test]
fn periods_lock_and_reopen_with_history() {
    let connection = open();
    company(&connection, "co-a", "active");
    let closer = member(&connection, "co-a", "closer");
    let roles = role_names_with(Permission::PeriodLock);
    let ids = closing::Ids {
        audit_id: "p-create",
        period_id: "2026-11",
    };
    assert_eq!(
        run(
            &connection,
            &closing::insert(&actor(&closer, &roles), &ids, 2026, 11)
        )
        .unwrap(),
        1
    );
    let duplicate = closing::Ids {
        audit_id: "p-dup",
        period_id: "2026-11",
    };
    // A month that already has a row is skipped, not replaced: nothing is written.
    assert_eq!(
        run(
            &connection,
            &closing::insert(&actor(&closer, &roles), &duplicate, 2026, 11)
        )
        .unwrap(),
        0
    );
    let toggle = |lock: bool, version: i64, audit: &str| {
        let ids = closing::Ids {
            audit_id: audit,
            period_id: "2026-11",
        };
        run(
            &connection,
            &closing::set_locked(
                &actor(&closer, &roles),
                &ids,
                2026,
                11,
                lock,
                version,
                "tutup buku",
            ),
        )
        .unwrap()
    };
    assert_eq!(
        toggle(false, 1, "t1"),
        0,
        "an open period cannot be reopened"
    );
    assert_eq!(toggle(true, 1, "t2"), 1);
    assert_eq!(toggle(true, 2, "t3"), 0, "already locked");
    assert_eq!(toggle(false, 1, "t4"), 0, "stale version");
    assert_eq!(toggle(false, 2, "t5"), 1);
    let rows = query(
        &connection,
        &closing::history_page("co-a", 2026, 11, None, 50),
    );
    assert_eq!(
        rows.iter().map(|r| r[1].as_str()).collect::<Vec<_>>(),
        ["reopen", "lock", "create"]
    );
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM customer_audit WHERE action LIKE 'period_%'"
        ),
        3
    );
    let listed = query(&connection, &closing::list("co-a", None, 50));
    assert!(
        listed.windows(2).all(|pair| pair[0][0] > pair[1][0]),
        "newest first"
    );
    assert!(listed.iter().any(|r| r[0] == "2026-11" && r[3] == "open"));
    // Bounds hold in SQL as well.
    assert!(connection.execute("INSERT INTO periods (company_id, period_year, period_month) VALUES ('co-a', 2026, 13)", []).is_err());
    assert!(connection.execute("INSERT INTO periods (company_id, period_year, period_month) VALUES ('co-a', 1999, 1)", []).is_err());
}

#[test]
fn solo_override_changes_only_by_audited_toggle() {
    let connection = open();
    company(&connection, "co-a", "active");
    let manager = member(&connection, "co-a", "manager");
    let reviewer = member(&connection, "co-a", "reviewer");
    let roles = role_names_with(Permission::CompanySettings);
    let set = |who: &Member, on: bool, version: i64, audit: &str| {
        run(
            &connection,
            &ledger::set_solo(&actor(who, &roles), audit, on, version, "usaha satu orang"),
        )
        .unwrap()
    };
    assert_eq!(set(&reviewer, true, 1, "s0"), 0);
    assert_eq!(set(&manager, false, 1, "s1"), 0, "already off");
    assert_eq!(set(&manager, true, 1, "s2"), 1);
    assert_eq!(set(&manager, true, 2, "s3"), 0, "already on");
    assert_eq!(set(&manager, false, 1, "s4"), 0, "stale");
    assert_eq!(set(&manager, false, 2, "s5"), 1);
    assert_eq!(
        count(
            &connection,
            "SELECT solo_override FROM ledger_settings WHERE company_id = 'co-a'"
        ),
        0
    );
    let rows = query(&connection, &ledger::history_page("co-a", None, 50));
    assert_eq!(
        rows.iter().map(|r| r[1].as_str()).collect::<Vec<_>>(),
        ["solo_off", "solo_on", "seed"]
    );
    assert_eq!(rows[0][6], "usaha satu orang");
    assert_eq!(
        count(
            &connection,
            "SELECT count(*) FROM customer_audit WHERE action LIKE 'ledger_solo_%'"
        ),
        2
    );
    assert!(
        connection
            .execute("UPDATE ledger_settings SET solo_override = 2", [])
            .is_err()
    );
    assert!(
        connection
            .execute("UPDATE ledger_counters SET last_seq = -1", [])
            .is_err()
    );
}

#[test]
fn a_multiline_address_is_stored_with_lf_line_breaks() {
    let connection = open();
    company(&connection, "co-a", "active");
    let preparer = member(&connection, "co-a", "preparer");
    let roles = role_names_with(Permission::DraftCreate);
    let fields = validate("Citra", "other", Some("Jl. Mawar 1\r\nJakarta"), None).unwrap();
    let ids = contacts::Ids {
        id: "c9",
        audit_id: "audit-c9",
    };
    assert_eq!(
        run(
            &connection,
            &contacts::insert(&actor(&preparer, &roles), &ids, &fields)
        )
        .unwrap(),
        1
    );
    assert_eq!(
        text(&connection, "SELECT address FROM contacts WHERE id = 'c9'"),
        "Jl. Mawar 1\nJakarta"
    );
    let snapshot = text(
        &connection,
        "SELECT snapshot_json FROM contact_versions WHERE id = 'c9'",
    );
    assert!(snapshot.contains("Jakarta"), "{snapshot}");
}
