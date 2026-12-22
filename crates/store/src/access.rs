//! Access SQL. The statements live in `migrations/0001_access.sql`.

pub const MIGRATION_SQL: &str = include_str!("../migrations/0001_access.sql");
pub const LOCALE_MIGRATION_SQL: &str = include_str!("../migrations/0002_identity_locale.sql");

/// A signed-in person sets their own name: the update and its audit row, for one D1 batch. The update
/// rechecks the live session and its identity in SQL, and the audit row is written only when the update
/// changed a row, so a session that was replaced or signed out after it was read changes nothing and
/// records nothing. The caller reads the rows the first statement changed: 0 means nothing was written.
pub fn rename(
    identity_id: &str,
    session_id: &str,
    name: &str,
    audit_id: &str,
    actor_kind: &str,
    now: &str,
) -> [crate::batch::Stmt; 2] {
    use crate::batch::stmt;
    [
        stmt(
            "UPDATE identities SET name = ?1, row_version = row_version + 1
             WHERE id = ?2 AND EXISTS (
               SELECT 1 FROM sessions s
               WHERE s.id = ?3 AND s.identity_id = ?2 AND s.status = 'active' AND s.absolute_expires_at > ?4)",
            vec![name.into(), identity_id.into(), session_id.into(), now.into()],
        ),
        stmt(
            "INSERT INTO platform_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id)
             SELECT ?1, ?1, ?2, ?3, ?4, NULL, 'name_changed', 'name', ?1 WHERE changes() > 0",
            vec![audit_id.into(), now.into(), actor_kind.into(), identity_id.into()],
        ),
    ]
}

/// An audit row for a change made earlier in the same batch.
#[derive(Default)]
pub struct Event<'a> {
    pub id: &'a str,
    pub now: &'a str,
    pub actor_kind: &'a str,
    pub actor_id: &'a str,
    pub company_id: Option<&'a str>,
    pub action: &'a str,
    pub target: &'a str,
    pub reason: Option<&'a str>,
    pub before_json: Option<&'a str>,
    pub after_json: Option<&'a str>,
}

/// Written only when the statement before it in the batch changed one row, so a change that did not
/// happen is not recorded. Several of these can follow one another. `table` is `platform_audit` or
/// `customer_audit`.
pub fn audit_after(table: &'static str, event: &Event) -> crate::batch::Stmt {
    crate::batch::stmt(
        format!(
            "INSERT INTO {table} (id, action_id, at, actor_kind, actor_id, company_id, action, target, before_json, after_json, reason, request_id)
             SELECT ?1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?1 WHERE changes() = 1"
        ),
        vec![
            event.id.into(),
            event.now.into(),
            event.actor_kind.into(),
            event.actor_id.into(),
            event.company_id.into(),
            event.action.into(),
            event.target.into(),
            event.before_json.into(),
            event.after_json.into(),
            event.reason.into(),
        ],
    )
}

/// An operator's action on a person, copied into the trail of each company they are an active member
/// of (D-30). Follows the `platform_audit` row of the same event, and uses its id as the action id.
pub fn mirror_to_memberships(event: &Event, identity_id: &str) -> crate::batch::Stmt {
    crate::batch::stmt(
        "INSERT INTO customer_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id)
         SELECT ?1 || ':' || company_id, ?1, ?2, ?3, ?4, company_id, ?5, id, ?1
         FROM memberships WHERE identity_id = ?6 AND status = 'active' AND changes() = 1",
        vec![
            event.id.into(),
            event.now.into(),
            event.actor_kind.into(),
            event.actor_id.into(),
            event.action.into(),
            identity_id.into(),
        ],
    )
}

/// The person whose access changes, and who changes it. The caller has checked that the two differ.
pub struct MemberWrite<'a> {
    pub actor: &'a crate::batch::Actor<'a>,
    pub membership_id: &'a str,
    pub version: &'a str,
}

/// Statement 0 of both status changes: it decides the whole batch, and rechecks the actor's session,
/// role and subscription, the version and the status inside the write. The seat limit is enforced by
/// the `memberships` triggers, which abort the batch with `company seats full`.
fn set_member_status(write: &MemberWrite, from: &str, to: &str) -> crate::batch::Stmt {
    let actor = write.actor;
    crate::batch::stmt(
        format!(
            "UPDATE memberships SET status = '{to}', row_version = row_version + 1
             WHERE company_id = ?1 AND id = ?6 AND status = '{from}' AND row_version = CAST(?7 AS INTEGER)
               AND NOT EXISTS (SELECT 1 FROM membership_roles
                 WHERE company_id = ?1 AND membership_id = ?6 AND role = 'owner' AND status = 'active')
               AND {guard}",
            guard = crate::batch::guard(actor.roles),
        ),
        vec![
            actor.company_id.into(),
            actor.session_id.into(),
            actor.membership_id.into(),
            actor.now.into(),
            actor.identity_id.into(),
            write.membership_id.into(),
            write.version.into(),
        ],
    )
}

/// Deactivation: the membership, its audit row, the company's session contexts, and a pending transfer
/// to the member with its audit row. `event.target` is the member, `cancel_id` the second audit row.
pub fn deactivate_member(
    write: &MemberWrite,
    event: &Event,
    cancel_id: &str,
) -> Vec<crate::batch::Stmt> {
    use crate::batch::stmt;
    let company = write.actor.company_id;
    let done = "EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)";
    vec![
        set_member_status(write, "active", "inactive"),
        audit_after("customer_audit", event),
        stmt(
            "UPDATE session_contexts SET revoked_at = ?4, active = 0
             WHERE company_id = ?1 AND membership_id = ?2 AND revoked_at IS NULL
               AND EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)",
            vec![
                company.into(),
                write.membership_id.into(),
                event.id.into(),
                event.now.into(),
            ],
        ),
        stmt(
            format!(
                "UPDATE ownership_transfers SET status = 'cancelled'
                 WHERE company_id = ?1 AND to_membership_id = ?2 AND status = 'pending' AND {done}"
            ),
            vec![company.into(), write.membership_id.into(), event.id.into()],
        ),
        audit_after(
            "customer_audit",
            &Event {
                id: cancel_id,
                action: "ownership_transfer_cancel",
                before_json: None,
                ..*event
            },
        ),
    ]
}

/// Reactivation with exactly `roles`. Every session the person has open now is shut out of the company,
/// so access comes back only with a new sign-in.
pub fn reactivate_member(
    write: &MemberWrite,
    roles: &[String],
    event: &Event,
) -> Vec<crate::batch::Stmt> {
    use crate::batch::stmt;
    let company = write.actor.company_id;
    let member = write.membership_id;
    let mut statements = vec![
        set_member_status(write, "inactive", "active"),
        audit_after("customer_audit", event),
        stmt(
            "UPDATE membership_roles SET status = 'inactive'
             WHERE company_id = ?1 AND membership_id = ?2 AND status = 'active'
               AND EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)",
            vec![company.into(), member.into(), event.id.into()],
        ),
    ];
    statements.extend(roles.iter().map(|role| {
        stmt(
            "INSERT INTO membership_roles (company_id, membership_id, role, status)
             SELECT ?1, ?2, ?4, 'active' WHERE EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)
             ON CONFLICT(company_id, membership_id, role) DO UPDATE SET status = 'active'",
            vec![
                company.into(),
                member.into(),
                event.id.into(),
                role.as_str().into(),
            ],
        )
    }));
    statements.push(stmt(
        "INSERT INTO session_contexts (id, session_id, company_id, membership_id, active, revoked_at)
         SELECT lower(hex(randomblob(16))), s.id, ?1, ?2, 0, ?4
         FROM sessions s JOIN memberships m ON m.identity_id = s.identity_id
         WHERE m.company_id = ?1 AND m.id = ?2 AND s.status = 'active'
           AND EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)
         ON CONFLICT(session_id, company_id) DO UPDATE SET
           active = 0, revoked_at = COALESCE(session_contexts.revoked_at, excluded.revoked_at)",
        vec![
            company.into(),
            member.into(),
            event.id.into(),
            event.now.into(),
        ],
    ));
    statements
}

/// Start of an ownership transfer and its audit row. `event.target` is the successor's membership.
/// The row is inserted only while the sender still holds the active owner role and the successor is
/// still active, because the checks made before this batch can be stale. Statement 0 changes no row
/// otherwise.
pub fn start_transfer(
    id: &str,
    from_membership: &str,
    keep_outgoing: bool,
    event: &Event,
) -> [crate::batch::Stmt; 2] {
    use crate::batch::stmt;
    [
        stmt(
            "INSERT INTO ownership_transfers (id, company_id, from_membership_id, to_membership_id, reason, keep_outgoing, status, created_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'pending', ?7 WHERE EXISTS (
               SELECT 1 FROM membership_roles
               WHERE company_id = ?2 AND membership_id = ?3 AND role = 'owner' AND status = 'active')
               AND EXISTS (SELECT 1 FROM memberships WHERE company_id = ?2 AND id = ?4 AND status = 'active')",
            vec![
                id.into(),
                event.company_id.into(),
                from_membership.into(),
                event.target.into(),
                event.reason.into(),
                i64::from(keep_outgoing).into(),
                event.now.into(),
            ],
        ),
        audit_after("customer_audit", event),
    ]
}

/// Acceptance of a pending transfer by `event.target`. Statement 1 moves the owner role and decides
/// the whole batch: when the transfer is no longer pending, or the sender no longer holds the role,
/// nothing is written.
pub fn accept_transfer(
    transfer_id: &str,
    from_membership: &str,
    keep_outgoing: bool,
    event: &Event,
) -> Vec<crate::batch::Stmt> {
    use crate::batch::stmt;
    let company = event.company_id;
    let successor = event.target;
    let pending = "EXISTS (SELECT 1 FROM ownership_transfers WHERE id = ?4 AND status = 'pending')";
    let mut statements = vec![
        // The successor gives up their other roles first: the owner role is held alone.
        stmt(
            format!(
                "UPDATE membership_roles SET status = 'inactive'
                 WHERE company_id = ?1 AND membership_id = ?2 AND role <> 'owner' AND {pending}
                   AND EXISTS (SELECT 1 FROM membership_roles o
                     WHERE o.company_id = ?1 AND o.membership_id = ?3 AND o.role = 'owner' AND o.status = 'active')"
            ),
            vec![
                company.into(),
                successor.into(),
                from_membership.into(),
                transfer_id.into(),
            ],
        ),
        stmt(
            format!(
                "UPDATE membership_roles SET membership_id = ?2
                 WHERE company_id = ?1 AND membership_id = ?3 AND role = 'owner' AND status = 'active' AND {pending}"
            ),
            vec![
                company.into(),
                successor.into(),
                from_membership.into(),
                transfer_id.into(),
            ],
        ),
        stmt(
            "UPDATE ownership_transfers SET status = 'accepted'
             WHERE id = ?1 AND status = 'pending' AND changes() = 1",
            vec![transfer_id.into()],
        ),
        audit_after("customer_audit", event),
    ];
    if !keep_outgoing {
        // Only after this batch accepted the transfer, which its audit row shows.
        let accepted = "EXISTS (SELECT 1 FROM customer_audit WHERE id = ?3)";
        statements.push(stmt(
            format!(
                "UPDATE memberships SET status = 'inactive' WHERE company_id = ?1 AND id = ?2 AND {accepted}"
            ),
            vec![company.into(), from_membership.into(), event.id.into()],
        ));
        statements.push(stmt(
            "UPDATE session_contexts SET revoked_at = ?3, active = 0
             WHERE company_id = ?1 AND membership_id = ?2 AND revoked_at IS NULL
               AND EXISTS (SELECT 1 FROM customer_audit WHERE id = ?4)",
            vec![
                company.into(),
                from_membership.into(),
                event.now.into(),
                event.id.into(),
            ],
        ));
    }
    statements
}

/// Cancellation of a pending transfer and its audit row. `event.target` is the successor's membership.
/// Statement 0 changes no row when the transfer was already decided or `owner_membership` no longer
/// holds the owner role, so an accept that wins leaves no cancellation behind.
pub fn cancel_transfer(
    transfer_id: &str,
    owner_membership: &str,
    event: &Event,
) -> [crate::batch::Stmt; 2] {
    [
        crate::batch::stmt(
            "UPDATE ownership_transfers SET status = 'cancelled'
             WHERE id = ?1 AND company_id = ?2 AND status = 'pending' AND EXISTS (
               SELECT 1 FROM membership_roles
               WHERE company_id = ?2 AND membership_id = ?3 AND role = 'owner' AND status = 'active')",
            vec![
                transfer_id.into(),
                event.company_id.into(),
                owner_membership.into(),
            ],
        ),
        audit_after("customer_audit", event),
    ]
}

/// A new owner invitation, in place of the ones sent before.
pub struct OwnerInvitation<'a> {
    pub id: &'a str,
    pub email: &'a str,
    pub identity_id: &'a str,
    pub membership_id: &'a str,
    pub token_hash: &'a str,
    pub expires_at: &'a str,
}

/// Statement 0 supersedes the older owner invitations and statement 1 inserts the new one, both only
/// while the company has no active owner and a free seat. The audit rows follow the insert:
/// `platform_audit` names the person, `customer_audit` their membership (D-30).
pub fn reissue_owner_invitation(
    invite: &OwnerInvitation,
    event: &Event,
) -> [crate::batch::Stmt; 4] {
    use crate::batch::stmt;
    let company = event.company_id;
    let open = "NOT EXISTS (SELECT 1 FROM membership_roles WHERE company_id = ?1 AND role = 'owner' AND status = 'active')
        AND (SELECT COUNT(*) FROM memberships WHERE company_id = ?1 AND status = 'active')
          < (SELECT seat_limit FROM companies WHERE id = ?1)";
    [
        stmt(
            format!(
                "UPDATE invitations SET status = 'superseded'
                 WHERE company_id = ?1 AND kind = 'invitation' AND roles_json = '[\"owner\"]' AND status = 'pending' AND {open}"
            ),
            vec![company.into()],
        ),
        stmt(
            format!(
                "INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at)
                 SELECT ?2, ?1, ?3, ?4, ?5, '[\"owner\"]', 'invitation', 'pending', ?6 WHERE {open}"
            ),
            vec![
                company.into(),
                invite.id.into(),
                invite.email.into(),
                invite.identity_id.into(),
                invite.token_hash.into(),
                invite.expires_at.into(),
            ],
        ),
        audit_after(
            "platform_audit",
            &Event {
                target: invite.identity_id,
                ..*event
            },
        ),
        audit_after(
            "customer_audit",
            &Event {
                target: invite.membership_id,
                ..*event
            },
        ),
    ]
}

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

    #[test]
    fn rename_needs_the_live_session_and_audits_only_what_it_wrote() {
        let connection = open();
        identity(&connection, "person", "ada@example.com");
        identity(&connection, "other", "bob@example.com");
        connection
            .execute(
                "INSERT INTO sessions (id, identity_id, token_hash, status, created_at, last_seen_at, absolute_expires_at)
                 VALUES ('live', 'person', 'h1', 'active', 't', 't', '2027-01-01T00:00:00Z')",
                [],
            )
            .expect("session");
        let names = |connection: &Connection| -> (String, String, i64) {
            let name = |id: &str| -> String {
                connection
                    .query_row("SELECT name FROM identities WHERE id = ?1", [id], |row| {
                        row.get(0)
                    })
                    .expect("name")
            };
            let audits: i64 = connection
                .query_row("SELECT COUNT(*) FROM platform_audit", [], |row| row.get(0))
                .expect("audits");
            (name("person"), name("other"), audits)
        };
        let now = "2026-12-18T10:00:00Z";
        let run =
            |connection: &Connection, identity: &str, session: &str, audit: &str, at: &str| {
                crate::testkit::run(
                    connection,
                    &super::rename(identity, session, "Siti Rahayu", audit, "customer", at),
                )
                .expect("batch")
            };

        // The live session renames its own identity and leaves one audit row.
        assert_eq!(run(&connection, "person", "live", "a1", now), 1);
        assert_eq!(names(&connection), ("Siti Rahayu".into(), "Ada".into(), 1));

        // Another identity's session cannot rename this one: nothing changes, nothing is recorded.
        assert_eq!(run(&connection, "other", "live", "a2", now), 0);
        assert_eq!(names(&connection), ("Siti Rahayu".into(), "Ada".into(), 1));

        // A session replaced (or revoked, or past its absolute expiry) after it was read renames nothing.
        for (status, at) in [
            ("replaced", now),
            ("revoked", now),
            ("active", "2027-02-01T00:00:00Z"),
        ] {
            connection
                .execute(
                    "UPDATE sessions SET status = ?1 WHERE id = 'live'",
                    [status],
                )
                .expect("status");
            connection
                .execute("UPDATE identities SET name = 'Ada' WHERE id = 'person'", [])
                .expect("reset");
            assert_eq!(
                run(&connection, "person", "live", "a3", at),
                0,
                "{status} at {at}"
            );
            assert_eq!(
                names(&connection),
                ("Ada".into(), "Ada".into(), 1),
                "{status} at {at}"
            );
        }
    }

    /// Company "co" with an owner, a manager and a preparer.
    fn three() -> (Connection, [crate::testkit::Member; 3]) {
        let connection = crate::testkit::open();
        crate::testkit::company(&connection, "co", "active");
        let members = ["owner", "manager", "preparer"]
            .map(|role| crate::testkit::member(&connection, "co", role));
        (connection, members)
    }

    fn event<'a>(
        id: &'a str,
        action: &'a str,
        actor: &'a str,
        target: &'a str,
    ) -> super::Event<'a> {
        super::Event {
            id,
            now: "2026-12-22T00:00:00.000Z",
            actor_kind: "customer",
            actor_id: actor,
            company_id: Some("co"),
            action,
            target,
            reason: Some("Handover"),
            ..Default::default()
        }
    }

    #[test]
    fn a_transfer_starts_only_while_the_sender_is_the_owner() {
        use crate::testkit::{count, run};
        let (db, [owner, manager, preparer]) = three();
        let start = |id: &str, from: &crate::testkit::Member, to: &crate::testkit::Member| {
            let audit = format!("a-{id}");
            let event = event(
                &audit,
                "ownership_transfer_start",
                &from.identity,
                &to.membership,
            );
            run(
                &db,
                &super::start_transfer(id, &from.membership, true, &event),
            )
            .expect("batch")
        };
        assert_eq!(start("t1", &manager, &preparer), 0);
        assert_eq!(count(&db, "SELECT COUNT(*) FROM ownership_transfers"), 0);
        assert_eq!(count(&db, "SELECT COUNT(*) FROM customer_audit"), 0);
        assert_eq!(start("t2", &owner, &manager), 1);
        assert_eq!(count(&db, "SELECT COUNT(*) FROM customer_audit"), 1);
    }

    /// Accepts a transfer from `from` to the preparer, who does not keep the sender on.
    fn accept(db: &Connection, from: &crate::testkit::Member, to: &crate::testkit::Member) {
        db.execute(
            "INSERT INTO ownership_transfers (id, company_id, from_membership_id, to_membership_id, reason, keep_outgoing, status, created_at)
             VALUES ('t', 'co', ?1, ?2, 'Handover', 0, 'pending', '2026-12-22T00:00:00.000Z')",
            [&from.membership, &to.membership],
        )
        .expect("transfer");
        let event = event(
            "a",
            "ownership_transfer_accept",
            &to.identity,
            &to.membership,
        );
        crate::testkit::run(
            db,
            &super::accept_transfer("t", &from.membership, false, &event),
        )
        .expect("batch");
    }

    #[test]
    fn accepting_a_transfer_moves_the_owner_role() {
        use crate::testkit::{count, text};
        let (db, [owner, _, preparer]) = three();
        accept(&db, &owner, &preparer);
        assert_eq!(
            text(
                &db,
                "SELECT membership_id FROM membership_roles WHERE role = 'owner'"
            ),
            preparer.membership
        );
        assert_eq!(
            text(&db, "SELECT status FROM ownership_transfers"),
            "accepted"
        );
        assert_eq!(count(&db, "SELECT COUNT(*) FROM customer_audit"), 1);
        assert_eq!(
            count(
                &db,
                "SELECT COUNT(*) FROM memberships WHERE status = 'inactive'"
            ),
            1
        );
        assert_eq!(
            count(
                &db,
                "SELECT COUNT(*) FROM session_contexts WHERE revoked_at IS NOT NULL"
            ),
            1
        );
    }

    #[test]
    fn a_stale_acceptance_changes_nothing() {
        use crate::testkit::{count, text};
        let (db, [owner, manager, preparer]) = three();
        // The owner role moved to the manager after this transfer was started.
        db.execute(
            "UPDATE membership_roles SET status = 'inactive' WHERE membership_id = ?1",
            [&manager.membership],
        )
        .expect("free the manager");
        db.execute(
            "UPDATE membership_roles SET membership_id = ?1 WHERE role = 'owner'",
            [&manager.membership],
        )
        .expect("move owner");
        accept(&db, &owner, &preparer);
        assert_eq!(
            text(
                &db,
                "SELECT membership_id FROM membership_roles WHERE role = 'owner'"
            ),
            manager.membership
        );
        assert_eq!(
            text(&db, "SELECT status FROM ownership_transfers"),
            "pending"
        );
        assert_eq!(count(&db, "SELECT COUNT(*) FROM customer_audit"), 0);
        for sql in [
            "SELECT COUNT(*) FROM memberships WHERE status <> 'active'",
            "SELECT COUNT(*) FROM session_contexts WHERE revoked_at IS NOT NULL",
        ] {
            assert_eq!(count(&db, sql), 0, "{sql}");
        }
        assert_eq!(
            count(
                &db,
                "SELECT COUNT(*) FROM membership_roles WHERE role = 'preparer' AND status = 'active'"
            ),
            1
        );
    }

    #[test]
    fn a_cancel_and_an_accept_never_both_apply() {
        use crate::testkit::{count, run, text};
        let (db, [owner, manager, preparer]) = three();
        let start = event(
            "s",
            "ownership_transfer_start",
            &owner.identity,
            &preparer.membership,
        );
        run(
            &db,
            &super::start_transfer("t", &owner.membership, false, &start),
        )
        .expect("batch");
        let cancel = |audit: &str, by: &crate::testkit::Member| {
            let event = event(
                audit,
                "ownership_transfer_cancel",
                &by.identity,
                &preparer.membership,
            );
            run(&db, &super::cancel_transfer("t", &by.membership, &event)).expect("batch")
        };
        let cancels =
            "SELECT COUNT(*) FROM customer_audit WHERE action = 'ownership_transfer_cancel'";
        assert_eq!(cancel("c1", &manager), 0);
        assert_eq!(count(&db, cancels), 0);
        assert_eq!(cancel("c2", &owner), 1);
        assert_eq!(cancel("c3", &owner), 0);
        assert_eq!(count(&db, cancels), 1);
        // The accept of a cancelled transfer moves nothing.
        let accepted = event(
            "a",
            "ownership_transfer_accept",
            &preparer.identity,
            &preparer.membership,
        );
        run(
            &db,
            &super::accept_transfer("t", &owner.membership, false, &accepted),
        )
        .expect("batch");
        assert_eq!(
            text(
                &db,
                "SELECT membership_id FROM membership_roles WHERE role = 'owner'"
            ),
            owner.membership
        );
        assert_eq!(
            text(&db, "SELECT status FROM ownership_transfers"),
            "cancelled"
        );
        assert_eq!(count(&db, "SELECT COUNT(*) FROM customer_audit"), 2);
    }

    #[test]
    fn an_owner_invitation_is_reissued_only_without_an_owner_and_with_a_free_seat() {
        use crate::testkit::{count, run};
        let db = crate::testkit::open();
        crate::testkit::company(&db, "co", "active");
        db.execute_batch(
            "INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('p', 'customer', 'p@example.test', 'P', 'active');
             INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('m', 'co', 'p', 'pending');
             INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at)
             VALUES ('old', 'co', 'p@example.test', 'p', 'h0', '[\"owner\"]', 'invitation', 'pending', '2000-01-01T00:00:00.000Z');",
        )
        .expect("rows");
        let reissue = |n: &str| {
            let (id, hash) = (format!("i{n}"), format!("h{n}"));
            let audit = format!("a{n}");
            let invite = super::OwnerInvitation {
                id: &id,
                email: "p@example.test",
                identity_id: "p",
                membership_id: "m",
                token_hash: &hash,
                expires_at: "2099-01-01T00:00:00.000Z",
            };
            let event = event(&audit, "owner_invitation", "operator", "");
            run(&db, &super::reissue_owner_invitation(&invite, &event)).expect("batch");
            count(&db, "SELECT COUNT(*) FROM invitations")
        };
        let pending = "SELECT COUNT(*) FROM invitations WHERE status = 'pending'";
        assert_eq!(reissue("1"), 2);
        assert_eq!(count(&db, pending), 1);
        assert_eq!(
            count(
                &db,
                "SELECT COUNT(*) FROM platform_audit WHERE target = 'p'"
            ),
            1
        );
        assert_eq!(
            count(
                &db,
                "SELECT COUNT(*) FROM customer_audit WHERE target = 'm'"
            ),
            1
        );
        // No free seat: nothing is superseded, added or recorded.
        db.execute("UPDATE companies SET seat_limit = 0", [])
            .expect("limit");
        assert_eq!(reissue("2"), 2);
        assert_eq!(count(&db, pending), 1);
        // An owner: the same.
        db.execute("UPDATE companies SET seat_limit = 5", [])
            .expect("limit");
        crate::testkit::member(&db, "co", "owner");
        assert_eq!(reissue("3"), 2);
        assert_eq!(count(&db, pending), 1);
        assert_eq!(count(&db, "SELECT COUNT(*) FROM platform_audit"), 1);
    }
}
