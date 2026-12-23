//! Password policy and encoding. The Worker performs the hash.

pub const PBKDF2_ITERATIONS: u32 = 100_000;
pub const PEPPER_VERSION: u32 = 1;
pub const ALGORITHM: &str = "pbkdf2-sha256";
pub const SALT_LEN: usize = 16;
pub const HASH_LEN: usize = 32;
pub const PASSWORD_MIN_CHARS: usize = 12;
pub const PASSWORD_MAX_CHARS: usize = 128;

pub fn params_version() -> String {
    format!("iter={PBKDF2_ITERATIONS},pepper={PEPPER_VERSION}")
}

pub fn length_ok(password: &str) -> bool {
    let count = password.chars().count();
    (PASSWORD_MIN_CHARS..=PASSWORD_MAX_CHARS).contains(&count)
}

pub fn encode_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

pub fn decode_hex<const N: usize>(input: &str) -> Option<[u8; N]> {
    let bytes = input.as_bytes();
    if bytes.len() != N * 2 {
        return None;
    }
    let mut out = [0u8; N];
    for (index, slot) in out.iter_mut().enumerate() {
        let high = nibble(bytes[index * 2])?;
        let low = nibble(bytes[index * 2 + 1])?;
        *slot = (high << 4) | low;
    }
    Some(out)
}

pub const PEPPER_MISCONFIGURED: &str = "password pepper must be 64 hex characters";

/// Missing or malformed pepper. The Worker returns this status and code, and logs `PEPPER_MISCONFIGURED` without the value.
pub fn pepper_misconfigured(raw: Option<&str>) -> Option<(u16, &'static str)> {
    match raw {
        Some(value) if decode_pepper(value).is_ok() => None,
        _ => Some((503, "unavailable")),
    }
}

pub fn decode_pepper(input: &str) -> Result<[u8; HASH_LEN], ()> {
    decode_hex(input.trim()).ok_or(())
}

pub fn tags_match(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() || left.len() != HASH_LEN {
        return false;
    }
    let mut diff = 0u8;
    for (left_byte, right_byte) in left.iter().zip(right.iter()) {
        diff |= left_byte ^ right_byte;
    }
    diff == 0
}

fn nibble(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use hmac::{Hmac, KeyInit, Mac};
    use pbkdf2::pbkdf2_hmac;
    use sha2::Sha256;

    const PASSWORD: &[u8] = b"correct-horse";
    const SALT: &str = "00112233445566778899aabbccddeeff";
    const PEPPER: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
    /// Python `hashlib.pbkdf2_hmac` and Node `pbkdf2Sync`, then HMAC-SHA256. Checked 2026-12-09.
    const TAG: &str = "be5112577951640a6166a8be4ed0d4e1abe669abf3fc3cae209dfbad05a76824";

    #[test]
    fn iterations_and_pepper_version() {
        assert_eq!(PBKDF2_ITERATIONS, 100_000);
        assert_eq!(PEPPER_VERSION, 1);
        assert_eq!(params_version(), "iter=100000,pepper=1");
        assert_eq!(ALGORITHM, "pbkdf2-sha256");
    }

    #[test]
    fn length_bounds() {
        assert!(!length_ok("correct-hor"));
        assert!(length_ok("correct-hors"));
        assert!(length_ok(&"é".repeat(12)));
        assert!(length_ok(&"a".repeat(128)));
        assert!(!length_ok(&"a".repeat(129)));
    }

    #[test]
    fn a_bad_pepper_is_unavailable() {
        assert_eq!(
            PEPPER_MISCONFIGURED,
            "password pepper must be 64 hex characters"
        );
        assert_eq!(pepper_misconfigured(Some(PEPPER)), None);
        assert_eq!(pepper_misconfigured(None), Some((503, "unavailable")));
        assert_eq!(pepper_misconfigured(Some("")), Some((503, "unavailable")));
        assert_eq!(
            pepper_misconfigured(Some("abcd")),
            Some((503, "unavailable"))
        );
        assert_eq!(
            pepper_misconfigured(Some(&"g".repeat(64))),
            Some((503, "unavailable"))
        );
        assert_eq!(
            pepper_misconfigured(Some(&"ab".repeat(31))),
            Some((503, "unavailable"))
        );
    }

    #[test]
    fn pepper_decode_and_tag_compare() {
        assert!(decode_pepper(PEPPER).is_ok());
        assert!(decode_pepper("abcd").is_err());
        assert!(decode_pepper(&"zz".repeat(32)).is_err());
        let tag = decode_hex::<32>(TAG).expect("tag");
        assert!(tags_match(&tag, &tag));
        let mut other = tag;
        other[0] ^= 1;
        assert!(!tags_match(&tag, &other));
        assert!(!tags_match(&tag, &tag[..31]));
    }

    #[test]
    fn vector_matches_pbkdf2_then_pepper_hmac() {
        let salt = decode_hex::<16>(SALT).expect("salt");
        let pepper = decode_pepper(PEPPER).expect("pepper");
        let mut derived = [0u8; HASH_LEN];
        pbkdf2_hmac::<Sha256>(PASSWORD, &salt, PBKDF2_ITERATIONS, &mut derived);
        let mut mac = Hmac::<Sha256>::new_from_slice(&pepper).expect("pepper length");
        mac.update(&derived);
        let tag = mac.finalize().into_bytes();
        assert_eq!(encode_hex(&tag), TAG);
        assert_ne!(
            encode_hex(&tag),
            std::str::from_utf8(PASSWORD).expect("password")
        );
    }
}
