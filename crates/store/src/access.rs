//! Access SQL. The statements live in `migrations/0001_access.sql`.

pub const MIGRATION_SQL: &str = include_str!("../migrations/0001_access.sql");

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
}
