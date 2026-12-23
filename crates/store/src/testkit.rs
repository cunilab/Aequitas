//! Helpers for the store tests: an in-memory database with the migrations, and a D1-like batch runner.

use crate::batch::{Param, Stmt};
use rusqlite::{Connection, params_from_iter, types::Value};

pub fn open() -> Connection {
    let connection = open_before_reporting();
    connection
        .execute_batch(crate::reporting::MIGRATION_SQL)
        .expect("migration applies");
    connection
        .execute_batch(crate::reporting::STATEMENTS_MIGRATION_SQL)
        .expect("migration applies");
    connection
        .execute_batch(crate::reporting::notes::MIGRATION_SQL)
        .expect("migration applies");
    connection
}

/// Every migration but 0009, for a test of what it does to a database that already has books.
pub fn open_before_reporting() -> Connection {
    let connection = open_before_opening();
    connection
        .execute_batch(crate::journal::OPENING_MIGRATION_SQL)
        .expect("migration applies");
    connection
}

/// Every migration up to 0004, for a test of what 0010 does to a database that already has books.
pub fn open_before_opening() -> Connection {
    let connection = Connection::open_in_memory().expect("memory db");
    connection
        .execute_batch("PRAGMA foreign_keys = ON")
        .expect("pragma");
    for sql in [
        crate::access::MIGRATION_SQL,
        crate::access::LOCALE_MIGRATION_SQL,
        crate::ledger::MIGRATION_SQL,
        crate::journal::MIGRATION_SQL,
    ] {
        connection.execute_batch(sql).expect("migration applies");
    }
    connection
}

pub fn company(connection: &Connection, id: &str, status: &str) {
    connection
        .execute(
            "INSERT INTO companies (id, name, status, seat_limit) VALUES (?1, ?1, ?2, 5)",
            [id, status],
        )
        .expect("company");
}

pub struct Member {
    pub company: String,
    pub session: String,
    pub membership: String,
    pub identity: String,
}

/// An active member with one role and a live session in the company.
pub fn member(connection: &Connection, company: &str, role: &str) -> Member {
    let key = format!("{company}-{role}");
    let identity = format!("id-{key}");
    let session = format!("s-{key}");
    let membership = format!("m-{key}");
    let run = |sql: &str, params: &[&str]| {
        connection
            .execute(sql, params_from_iter(params.iter()))
            .expect(sql);
    };
    run(
        "INSERT INTO identities (id, kind, email_normalized, name, status) VALUES (?1, 'customer', ?2, ?3, 'active')",
        &[
            &identity,
            &format!("{key}@example.test"),
            &format!("Person {role}"),
        ],
    );
    run(
        "INSERT INTO memberships (id, company_id, identity_id, status) VALUES (?1, ?2, ?3, 'active')",
        &[&membership, company, &identity],
    );
    run(
        "INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES (?1, ?2, ?3, 'active')",
        &[company, &membership, role],
    );
    run(
        "INSERT INTO sessions (id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at)
         VALUES (?1, ?2, ?3, 'active', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z', '2099-01-01T00:00:00.000Z')",
        &[&session, &identity, &format!("hash-{key}")],
    );
    run(
        "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active) VALUES (?1, ?2, ?3, ?4, 1)",
        &[&format!("ctx-{key}"), &session, company, &membership],
    );
    Member {
        company: company.to_string(),
        session,
        membership,
        identity,
    }
}

fn value(param: &Param) -> Value {
    match param {
        Param::Text(text) => Value::Text(text.clone()),
        Param::Int(number) => Value::Integer(*number),
        Param::Null => Value::Null,
    }
}

/// Run the statements in one transaction like a D1 batch. Returns the rows the first one changed.
pub fn run(connection: &Connection, statements: &[Stmt]) -> rusqlite::Result<usize> {
    let transaction = connection.unchecked_transaction()?;
    let mut first = 0;
    for (index, statement) in statements.iter().enumerate() {
        let changed = transaction.execute(
            &statement.sql,
            params_from_iter(statement.params.iter().map(value)),
        )?;
        if index == 0 {
            first = changed;
        }
    }
    transaction.commit()?;
    Ok(first)
}

/// Run a batch like D1: one transaction, any failing statement rolls everything back. SELECT
/// statements return rows, so the rows of the last one come back.
pub fn batch(connection: &Connection, statements: &[Stmt]) -> rusqlite::Result<Vec<Vec<String>>> {
    let transaction = connection.unchecked_transaction()?;
    let mut rows = Vec::new();
    for statement in statements {
        if statement.sql.trim_start().starts_with("SELECT") {
            let mut prepared = transaction.prepare(&statement.sql)?;
            let columns = prepared.column_count();
            rows = prepared
                .query_map(
                    params_from_iter(statement.params.iter().map(value)),
                    |row| {
                        (0..columns)
                            .map(|i| {
                                Ok(match row.get::<_, Value>(i)? {
                                    Value::Null => "NULL".to_string(),
                                    Value::Integer(n) => n.to_string(),
                                    Value::Real(n) => n.to_string(),
                                    Value::Text(s) => s,
                                    Value::Blob(_) => "blob".to_string(),
                                })
                            })
                            .collect::<rusqlite::Result<Vec<String>>>()
                    },
                )?
                .collect::<rusqlite::Result<Vec<_>>>()?;
        } else {
            transaction.execute(
                &statement.sql,
                params_from_iter(statement.params.iter().map(value)),
            )?;
        }
    }
    transaction.commit()?;
    Ok(rows)
}

pub fn count(connection: &Connection, sql: &str) -> i64 {
    connection.query_row(sql, [], |row| row.get(0)).expect(sql)
}

pub fn text(connection: &Connection, sql: &str) -> String {
    connection.query_row(sql, [], |row| row.get(0)).expect(sql)
}

/// Rows of one query as a vector of text cells (NULL becomes "NULL").
pub fn query(connection: &Connection, statement: &Stmt) -> Vec<Vec<String>> {
    let mut prepared = connection.prepare(&statement.sql).expect(&statement.sql);
    let columns = prepared.column_count();
    prepared
        .query_map(
            params_from_iter(statement.params.iter().map(value)),
            |row| {
                (0..columns)
                    .map(|i| {
                        Ok(match row.get::<_, Value>(i)? {
                            Value::Null => "NULL".to_string(),
                            Value::Integer(n) => n.to_string(),
                            Value::Real(n) => n.to_string(),
                            Value::Text(s) => s,
                            Value::Blob(_) => "blob".to_string(),
                        })
                    })
                    .collect()
            },
        )
        .expect("query")
        .map(|row| row.expect("row"))
        .collect()
}
