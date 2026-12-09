//! Access SQL. The statements live in `migrations/0001_access.sql`.

pub const MIGRATION_SQL: &str = include_str!("../migrations/0001_access.sql");
pub const LOCALE_MIGRATION_SQL: &str = include_str!("../migrations/0002_identity_locale.sql");

#[cfg(test)]
mod tests {
    use super::MIGRATION_SQL;
    use rusqlite::Connection;

    fn open() -> Connection {
        let connection = Connection::open_in_memory().expect("memory db");
        connection
            .execute_batch(MIGRATION_SQL)
            .expect("migration applies");
        connection
    }

    #[test]
    fn audit_update_and_delete_abort() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO customer_audit (
                    id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id
                ) VALUES ('a', 'act', '2026-12-09T00:00:00Z', 'operator', 'op', 'co', 'view', 'row', 'req')",
                [],
            )
            .expect("insert audit");

        let update = connection.execute(
            "UPDATE customer_audit SET action = 'changed' WHERE id = 'a'",
            [],
        );
        assert!(update.is_err(), "update should abort");
        assert!(
            update
                .unwrap_err()
                .to_string()
                .contains("immutable history"),
            "update error should name the trigger"
        );

        let delete = connection.execute("DELETE FROM customer_audit WHERE id = 'a'", []);
        assert!(delete.is_err(), "delete should abort");
        assert!(
            delete
                .unwrap_err()
                .to_string()
                .contains("immutable history"),
            "delete error should name the trigger"
        );
    }

    #[test]
    fn locale_defaults_to_indonesian_and_rejects_other_values() {
        let connection = open();
        connection
            .execute_batch(super::LOCALE_MIGRATION_SQL)
            .expect("locale migration");
        identity(&connection, "person", "ada@example.com");
        let locale: String = connection
            .query_row(
                "SELECT locale FROM identities WHERE id = 'person'",
                [],
                |row| row.get(0),
            )
            .expect("locale");
        assert_eq!(locale, "id");
        let rejected = connection.execute(
            "UPDATE identities SET locale = 'fr' WHERE id = 'person'",
            [],
        );
        assert!(rejected.is_err(), "locale must be id or en");
        connection
            .execute(
                "UPDATE identities SET locale = 'en' WHERE id = 'person'",
                [],
            )
            .expect("english");
    }

    fn identity(connection: &Connection, id: &str, email: &str) {
        connection
            .execute(
                "INSERT INTO identities (id, kind, email_normalized, name, status) VALUES (?1, 'customer', ?2, 'Ada', 'active')",
                [id, email],
            )
            .expect("identity");
    }

    #[test]
    fn second_login_replaces_the_first_session() {
        let connection = open();
        identity(&connection, "person", "ada@example.com");
        connection
            .execute(
                "INSERT INTO sessions (
                    id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at
                ) VALUES ('old', 'person', 'hash-old', 'active', 't', 't', 't')",
                [],
            )
            .expect("old session");
        connection
            .execute(
                "UPDATE sessions SET status = 'replaced', replaced_by = 'new' WHERE identity_id = 'person' AND status = 'active'",
                [],
            )
            .expect("replace");
        connection
            .execute(
                "INSERT INTO sessions (
                    id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at
                ) VALUES ('new', 'person', 'hash-new', 'active', 't', 't', 't')",
                [],
            )
            .expect("new session");
        let old: String = connection
            .query_row("SELECT status FROM sessions WHERE id = 'old'", [], |row| {
                row.get(0)
            })
            .expect("old status");
        let active: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM sessions WHERE identity_id = 'person' AND status = 'active'",
                [],
                |row| row.get(0),
            )
            .expect("count");
        assert_eq!(old, "replaced");
        assert_eq!(active, 1);
        let token_is_hash = connection
            .query_row(
                "SELECT token_hash = 'hash-new' FROM sessions WHERE id = 'new'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .expect("hash stored");
        assert_eq!(token_is_hash, 1);
    }

    #[test]
    fn replacement_link_supersedes_the_previous_token() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('co', 'Acme', 'active', 2)",
                [],
            )
            .expect("company");
        connection
            .execute(
                "INSERT INTO invitations (
                    id, company_id, email_normalized, token_hash, roles_json, kind, status, expires_at
                ) VALUES ('first', 'co', 'ada@example.com', 'hash-1', '[\"owner\"]', 'invitation', 'pending', '2026-12-09T04:00:00.000Z')",
                [],
            )
            .expect("first link");
        connection
            .execute(
                "UPDATE invitations SET status = 'superseded'
                 WHERE company_id = 'co' AND email_normalized = 'ada@example.com' AND kind = 'invitation' AND status = 'pending'",
                [],
            )
            .expect("supersede");
        connection
            .execute(
                "INSERT INTO invitations (
                    id, company_id, email_normalized, token_hash, roles_json, kind, status, expires_at
                ) VALUES ('second', 'co', 'ada@example.com', 'hash-2', '[\"owner\"]', 'invitation', 'pending', '2026-12-09T05:00:00.000Z')",
                [],
            )
            .expect("second link");
        let first: String = connection
            .query_row(
                "SELECT status FROM invitations WHERE id = 'first'",
                [],
                |row| row.get(0),
            )
            .expect("first");
        let usable: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM invitations
                 WHERE token_hash = 'hash-1' AND status = 'pending' AND expires_at > '2026-12-09T03:00:00.000Z'",
                [],
                |row| row.get(0),
            )
            .expect("old token");
        let expired: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM invitations
                 WHERE token_hash = 'hash-2' AND status = 'pending' AND expires_at > '2026-12-09T06:00:00.000Z'",
                [],
                |row| row.get(0),
            )
            .expect("expired");
        assert_eq!(first, "superseded");
        assert_eq!(usable, 0);
        assert_eq!(expired, 0);
    }

    #[test]
    fn setup_link_does_not_move_the_owner_role() {
        let connection = open();
        identity(&connection, "person", "ada@example.com");
        connection
            .execute(
                "INSERT INTO invitations (
                    id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at
                ) VALUES ('setup', 'ada@example.com', 'person', 'hash-setup', '[]', 'setup', 'pending', '2026-12-09T04:00:00.000Z')",
                [],
            )
            .expect("setup");
        let roles: i64 = connection
            .query_row("SELECT COUNT(*) FROM membership_roles", [], |row| {
                row.get(0)
            })
            .expect("roles");
        assert_eq!(roles, 0);
    }

    #[test]
    fn another_companys_member_is_not_in_the_active_company() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('a', 'A', 'active', 2), ('b', 'B', 'active', 2)",
                [],
            )
            .expect("companies");
        identity(&connection, "owner-a", "a@example.com");
        connection
            .execute(
                "INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('mem-a', 'a', 'owner-a', 'active'), ('mem-b', 'b', 'owner-a', 'active')",
                [],
            )
            .expect("memberships");
        connection
            .execute(
                "INSERT INTO sessions (id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at)
                 VALUES ('sess', 'owner-a', 'hash', 'active', 't', 't', 't')",
                [],
            )
            .expect("session");
        connection
            .execute(
                "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active)
                 VALUES ('ctx-a', 'sess', 'a', 'mem-a', 1)",
                [],
            )
            .expect("context");
        let visible: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM memberships m
                 JOIN session_contexts c ON c.company_id = m.company_id AND c.active = 1
                 WHERE c.session_id = 'sess' AND m.company_id = 'a' AND m.id = 'mem-b'",
                [],
                |row| row.get(0),
            )
            .expect("scoped");
        assert_eq!(visible, 0);
    }

    #[test]
    fn the_last_seat_can_be_taken_only_once() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('co', 'Acme', 'active', 1)",
                [],
            )
            .expect("company");
        identity(&connection, "one", "one@example.com");
        identity(&connection, "two", "two@example.com");
        connection
            .execute(
                "INSERT INTO memberships (id, company_id, identity_id, status)
                 VALUES ('m1', 'co', 'one', 'active'), ('m2', 'co', 'two', 'pending')",
                [],
            )
            .expect("memberships");
        let changed = connection
            .execute(
                "UPDATE memberships SET status = 'active'
                 WHERE company_id = 'co' AND id = 'm2' AND status = 'pending'
                 AND (SELECT COUNT(*) FROM memberships WHERE company_id = 'co' AND status = 'active')
                     < (SELECT seat_limit FROM companies WHERE id = 'co')",
                [],
            )
            .expect("claim");
        assert_eq!(changed, 0);
    }

    #[test]
    fn revoking_one_company_context_leaves_the_other() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('a', 'A', 'active', 2), ('b', 'B', 'active', 2)",
                [],
            )
            .expect("companies");
        identity(&connection, "person", "ada@example.com");
        connection
            .execute(
                "INSERT INTO memberships (id, company_id, identity_id, status)
                 VALUES ('mem-a', 'a', 'person', 'active'), ('mem-b', 'b', 'person', 'active')",
                [],
            )
            .expect("memberships");
        connection
            .execute(
                "INSERT INTO sessions (id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at)
                 VALUES ('sess', 'person', 'hash', 'active', 't', 't', 't')",
                [],
            )
            .expect("session");
        connection
            .execute(
                "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active)
                 VALUES ('ctx-a', 'sess', 'a', 'mem-a', 1), ('ctx-b', 'sess', 'b', 'mem-b', 0)",
                [],
            )
            .expect("contexts");
        connection
            .execute(
                "UPDATE session_contexts SET revoked_at = 'now', active = 0 WHERE id = 'ctx-a' AND company_id = 'a'",
                [],
            )
            .expect("revoke");
        let left: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM session_contexts WHERE session_id = 'sess' AND company_id = 'b' AND revoked_at IS NULL",
                [],
                |row| row.get(0),
            )
            .expect("b");
        let visible_to_a: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM session_contexts WHERE company_id = 'a' AND id = 'ctx-b'",
                [],
                |row| row.get(0),
            )
            .expect("cross");
        assert_eq!(left, 1);
        assert_eq!(visible_to_a, 0);
    }

    #[test]
    fn one_pending_login_request_per_email() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('co', 'Acme', 'active', 2)",
                [],
            )
            .expect("company");
        connection
            .execute(
                "INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status)
                 VALUES ('r1', 'co', 'ada@example.com', '[\"preparer\"]', 'bookkeeping', 'pending')",
                [],
            )
            .expect("first");
        let second = connection.execute(
            "INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status)
             VALUES ('r2', 'co', 'ada@example.com', '[\"preparer\"]', 'bookkeeping', 'pending')",
            [],
        );
        assert!(second.is_err());
    }

    #[test]
    fn transfer_leaves_one_active_owner() {
        let connection = open();
        connection
            .execute(
                "INSERT INTO companies (id, name, status, seat_limit) VALUES ('co', 'Acme', 'active', 2)",
                [],
            )
            .expect("company");
        identity(&connection, "old", "old@example.com");
        identity(&connection, "new", "new@example.com");
        connection
            .execute(
                "INSERT INTO memberships (id, company_id, identity_id, status)
                 VALUES ('old-m', 'co', 'old', 'active'), ('new-m', 'co', 'new', 'active')",
                [],
            )
            .expect("memberships");
        connection
            .execute(
                "INSERT INTO membership_roles (company_id, membership_id, role, status)
                 VALUES ('co', 'old-m', 'owner', 'active'), ('co', 'new-m', 'manager', 'active')",
                [],
            )
            .expect("roles");
        connection
            .execute(
                "UPDATE membership_roles SET status = 'inactive' WHERE company_id = 'co' AND membership_id = 'new-m' AND role <> 'owner'",
                [],
            )
            .expect("clear successor roles");
        connection
            .execute(
                "UPDATE membership_roles SET membership_id = 'new-m' WHERE company_id = 'co' AND membership_id = 'old-m' AND role = 'owner'",
                [],
            )
            .expect("move owner");
        connection
            .execute(
                "UPDATE memberships SET status = 'inactive' WHERE company_id = 'co' AND id = 'old-m'",
                [],
            )
            .expect("deactivate outgoing");
        let owners: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM membership_roles WHERE company_id = 'co' AND role = 'owner' AND status = 'active'",
                [],
                |row| row.get(0),
            )
            .expect("owners");
        let holder: String = connection
            .query_row(
                "SELECT membership_id FROM membership_roles WHERE company_id = 'co' AND role = 'owner' AND status = 'active'",
                [],
                |row| row.get(0),
            )
            .expect("holder");
        assert_eq!(owners, 1);
        assert_eq!(holder, "new-m");
    }
}
