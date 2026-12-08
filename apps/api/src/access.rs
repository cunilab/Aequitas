//! Password hashing for the Worker. PBKDF2 and HMAC go through WebCrypto.

use aequitas_core::password::{
    self, ALGORITHM, HASH_LEN, PBKDF2_ITERATIONS, PEPPER_VERSION, SALT_LEN, decode_hex,
};
use js_sys::{Array, ArrayBuffer, Function, Object, Promise, Reflect, Uint8Array};
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;
use worker::{Env, Error, Result};

const _: () = assert!(PBKDF2_ITERATIONS == 100_000);
const _: () = assert!(PEPPER_VERSION == 1);

pub struct PasswordCredential {
    pub algorithm: &'static str,
    pub params_version: String,
    pub salt_hex: String,
    pub password_hash: String,
}

pub async fn pepper_from_env(env: &Env) -> Result<[u8; HASH_LEN]> {
    let store = env.secret_store("PASSWORD_PEPPER")?;
    let Some(raw) = store.get().await? else {
        return Err(Error::RustError("missing password pepper".into()));
    };
    password::decode_pepper(&raw).map_err(|_| Error::RustError("bad password pepper".into()))
}

pub async fn hash_password(password: &str, pepper: &[u8; HASH_LEN]) -> Result<PasswordCredential> {
    if !password::length_ok(password) {
        return Err(Error::RustError("password length".into()));
    }
    let salt = random_salt().await?;
    let tag = derive_tag(password, &salt, pepper).await?;
    Ok(PasswordCredential {
        algorithm: ALGORITHM,
        params_version: password::params_version(),
        salt_hex: password::encode_hex(&salt),
        password_hash: password::encode_hex(&tag),
    })
}

pub async fn verify_password(
    password: &str,
    salt_hex: &str,
    password_hash: &str,
    params_version: &str,
    pepper: &[u8; HASH_LEN],
) -> Result<bool> {
    if params_version != password::params_version() {
        return Ok(false);
    }
    let Some(salt) = decode_hex::<SALT_LEN>(salt_hex) else {
        return Ok(false);
    };
    let Some(expected) = decode_hex::<HASH_LEN>(password_hash) else {
        return Ok(false);
    };
    let tag = derive_tag(password, &salt, pepper).await?;
    Ok(password::tags_match(&tag, &expected))
}

async fn random_salt() -> Result<[u8; SALT_LEN]> {
    let bytes = random_bytes(SALT_LEN).await?;
    bytes
        .try_into()
        .map_err(|_| Error::RustError("webcrypto failed".into()))
}

pub(crate) async fn random_bytes(len: usize) -> Result<Vec<u8>> {
    let crypto = crypto_global()?;
    let buffer = Uint8Array::new_with_length(len as u32);
    let get_random = function(&crypto, "getRandomValues")?;
    let args = Array::of1(&buffer);
    get_random
        .apply(&crypto, &args)
        .map_err(|_| crypto_failed())?;
    Ok(buffer.to_vec())
}

async fn derive_tag(
    password: &str,
    salt: &[u8],
    pepper: &[u8; HASH_LEN],
) -> Result<[u8; HASH_LEN]> {
    let subtle = subtle()?;
    let password_bytes = Uint8Array::from(password.as_bytes());
    let derive_usages = Array::of1(&JsValue::from_str("deriveBits"));
    let base_key = invoke(
        &subtle,
        "importKey",
        &[
            &JsValue::from_str("raw"),
            &password_bytes.into(),
            &JsValue::from_str("PBKDF2"),
            &JsValue::FALSE,
            &derive_usages.into(),
        ],
    )
    .await?;

    let salt_bytes = Uint8Array::from(salt);
    let params = object(&[
        ("name", JsValue::from_str("PBKDF2")),
        ("salt", salt_bytes.into()),
        (
            "iterations",
            JsValue::from_f64(f64::from(PBKDF2_ITERATIONS)),
        ),
        ("hash", JsValue::from_str("SHA-256")),
    ])?;
    let derived = invoke(
        &subtle,
        "deriveBits",
        &[
            &params.into(),
            &base_key,
            &JsValue::from_f64(f64::from((HASH_LEN * 8) as u32)),
        ],
    )
    .await?;
    let derived = bytes(&derived)?;

    let pepper_bytes = Uint8Array::from(pepper.as_slice());
    let hmac_params = object(&[
        ("name", JsValue::from_str("HMAC")),
        ("hash", JsValue::from_str("SHA-256")),
    ])?;
    let sign_usages = Array::of1(&JsValue::from_str("sign"));
    let hmac_key = invoke(
        &subtle,
        "importKey",
        &[
            &JsValue::from_str("raw"),
            &pepper_bytes.into(),
            &hmac_params.into(),
            &JsValue::FALSE,
            &sign_usages.into(),
        ],
    )
    .await?;
    let message = Uint8Array::from(derived.as_slice());
    let signature = invoke(
        &subtle,
        "sign",
        &[&JsValue::from_str("HMAC"), &hmac_key, &message.into()],
    )
    .await?;
    let tag = bytes(&signature)?;
    tag.try_into()
        .map_err(|_| Error::RustError("webcrypto failed".into()))
}

fn crypto_global() -> Result<JsValue> {
    let crypto = Reflect::get(&js_sys::global(), &JsValue::from_str("crypto"))
        .map_err(|_| crypto_failed())?;
    if crypto.is_undefined() || crypto.is_null() {
        return Err(crypto_failed());
    }
    Ok(crypto)
}

fn subtle() -> Result<JsValue> {
    let crypto = crypto_global()?;
    let subtle =
        Reflect::get(&crypto, &JsValue::from_str("subtle")).map_err(|_| crypto_failed())?;
    if subtle.is_undefined() || subtle.is_null() {
        return Err(crypto_failed());
    }
    Ok(subtle)
}

fn function(target: &JsValue, name: &str) -> Result<Function> {
    Reflect::get(target, &JsValue::from_str(name))
        .and_then(|value| value.dyn_into())
        .map_err(|_| crypto_failed())
}

async fn invoke(subtle: &JsValue, method: &str, args: &[&JsValue]) -> Result<JsValue> {
    let function = function(subtle, method)?;
    let arguments = Array::new();
    for arg in args {
        arguments.push(arg);
    }
    let promise = function
        .apply(subtle, &arguments)
        .map_err(|_| crypto_failed())?
        .dyn_into::<Promise>()
        .map_err(|_| crypto_failed())?;
    JsFuture::from(promise).await.map_err(|_| crypto_failed())
}

fn object(entries: &[(&str, JsValue)]) -> Result<Object> {
    let object = Object::new();
    for (key, value) in entries {
        Reflect::set(&object, &JsValue::from_str(key), value).map_err(|_| crypto_failed())?;
    }
    Ok(object)
}

fn bytes(value: &JsValue) -> Result<Vec<u8>> {
    let buffer = value
        .clone()
        .dyn_into::<ArrayBuffer>()
        .map_err(|_| crypto_failed())?;
    Ok(Uint8Array::new(&buffer).to_vec())
}

fn crypto_failed() -> Error {
    Error::RustError("webcrypto failed".into())
}

pub(crate) async fn sha256_hex(bytes: &[u8]) -> Result<String> {
    let subtle = subtle()?;
    let data = Uint8Array::from(bytes);
    let digest = invoke(
        &subtle,
        "digest",
        &[&JsValue::from_str("SHA-256"), &data.into()],
    )
    .await?;
    Ok(password::encode_hex(&bytes_of(&digest)?))
}

fn bytes_of(value: &JsValue) -> Result<Vec<u8>> {
    bytes(value)
}
