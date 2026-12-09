//! Create the first platform owner and print a one-time setup link.
//! Does not set a password and does not send mail.
//!
//! cargo run -p aequitas-store --features seed --bin seed-platform-owner -- --db path --email you@example.com --name "Your name"

use std::env;
use std::fs::File;
use std::io::Read;

use aequitas_core::password;
use aequitas_store::access::{LOCALE_MIGRATION_SQL, MIGRATION_SQL};
use rusqlite::Connection;
use sha2::{Digest, Sha256};

fn main() {
    let args = env::args().skip(1).collect::<Vec<_>>();
    let db_path = flag(&args, "--db").expect("--db is required");
    let email = flag(&args, "--email").expect("--email is required");
    let name = flag(&args, "--name").expect("--name is required");
    let email = email.trim().to_lowercase();
    let connection = Connection::open(db_path).expect("open database");
    connection
        .execute_batch("PRAGMA foreign_keys = ON")
        .expect("foreign keys");
    let ready: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'identities'",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if ready == 0 {
        connection.execute_batch(MIGRATION_SQL).expect("migration");
        connection
            .execute_batch(LOCALE_MIGRATION_SQL)
            .expect("locale migration");
    }
    let existing: i64 = connection
        .query_row("SELECT COUNT(*) FROM operator_roles", [], |row| row.get(0))
        .expect("count operators");
    if existing != 0 {
        eprintln!("a platform owner already exists");
        std::process::exit(1);
    }
    let identity_id = uuid();
    let invitation_id = uuid();
    let raw = random_bytes(32);
    let token = password::encode_hex(&raw);
    let token_hash = sha256_hex(&raw);
    let expires = iso_plus(4 * 60 * 60);
    connection
        .execute(
            "INSERT INTO identities (id, kind, email_normalized, name, status) VALUES (?1, 'operator', ?2, ?3, 'active')",
            rusqlite::params![identity_id, email, name],
        )
        .expect("identity");
    connection
        .execute(
            "INSERT INTO operator_roles (identity_id, role) VALUES (?1, 'platform_owner')",
            [&identity_id],
        )
        .expect("role");
    connection
        .execute(
            "INSERT INTO invitations (
                id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at
            ) VALUES (?1, ?2, ?3, ?4, '[]', 'setup', 'pending', ?5)",
            rusqlite::params![invitation_id, email, identity_id, token_hash, expires],
        )
        .expect("setup link");
    println!("https://aequitas.andresholivin.tech/recovery?token={token}");
}

fn flag<'a>(args: &'a [String], name: &str) -> Option<&'a str> {
    args.iter()
        .position(|arg| arg == name)
        .and_then(|index| args.get(index + 1))
        .map(String::as_str)
}

fn random_bytes(len: usize) -> Vec<u8> {
    let mut file = File::open("/dev/urandom").expect("urandom");
    let mut bytes = vec![0u8; len];
    file.read_exact(&mut bytes).expect("read urandom");
    bytes
}

fn sha256_hex(bytes: &[u8]) -> String {
    password::encode_hex(Sha256::digest(bytes).as_slice())
}

fn iso_plus(secs: u64) -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock")
        .as_secs()
        + secs;
    let days = now / 86_400;
    let tod = now % 86_400;
    let (year, month, day) = civil_from_unix_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z",
        tod / 3600,
        tod % 3600 / 60,
        tod % 60
    )
}

fn civil_from_unix_days(days: u64) -> (i32, u32, u32) {
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    (year as i32, month as u32, day as u32)
}

fn uuid() -> String {
    let bytes = random_bytes(16);
    format!(
        "{}-{}-{}-{}-{}",
        password::encode_hex(&bytes[0..4]),
        password::encode_hex(&bytes[4..6]),
        password::encode_hex(&bytes[6..8]),
        password::encode_hex(&bytes[8..10]),
        password::encode_hex(&bytes[10..16]),
    )
}
