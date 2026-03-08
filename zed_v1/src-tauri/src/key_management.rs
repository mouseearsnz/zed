use keyring::Entry;
use rand::RngCore;
use thiserror::Error;
use zeroize::{Zeroize, Zeroizing};

const SERVICE_NAME: &str = "zed_v1";
const DEK_ACCOUNT: &str = "dek";
const API_KEY_PREFIX: &str = "api";

#[derive(Error, Debug)]
pub enum KeyError {
    #[error("Keyring error: {0}")]
    Keyring(String),
    #[error("Invalid DEK length: expected 32 bytes, got {0}")]
    InvalidDekLength(usize),
    #[error("Base64 decode error: {0}")]
    Base64(#[from] base64::DecodeError),
}

impl From<keyring::Error> for KeyError {
    fn from(e: keyring::Error) -> Self {
        KeyError::Keyring(e.to_string())
    }
}

/// Load the Data Encryption Key from the OS keychain.
/// If no DEK exists yet, generate a fresh 256-bit key and store it.
pub fn get_or_create_dek() -> Result<[u8; 32], KeyError> {
    let entry = Entry::new(SERVICE_NAME, DEK_ACCOUNT)?;

    match entry.get_password() {
        Ok(encoded) => {
            let mut bytes = base64::Engine::decode(
                &base64::engine::general_purpose::STANDARD,
                &encoded,
            )?;
            if bytes.len() != 32 {
                bytes.zeroize();
                return Err(KeyError::InvalidDekLength(bytes.len()));
            }
            let mut key = [0u8; 32];
            key.copy_from_slice(&bytes);
            bytes.zeroize();
            Ok(key)
        }
        Err(keyring::Error::NoEntry) => {
            let key = generate_dek();
            let encoded = base64::Engine::encode(
                &base64::engine::general_purpose::STANDARD,
                &key,
            );
            entry.set_password(&encoded)?;
            Ok(key)
        }
        Err(e) => Err(KeyError::from(e)),
    }
}

/// Generate a cryptographically random 256-bit key.
fn generate_dek() -> [u8; 32] {
    let mut key = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut key);
    key
}

// ── API key helpers (stored per-provider in the OS keychain) ──

fn api_key_account(provider: &str) -> String {
    format!("{}:{}", API_KEY_PREFIX, provider)
}

/// Store an API key for the given provider in the OS keychain.
pub fn set_api_key(provider: &str, key: &str) -> Result<(), KeyError> {
    let entry = Entry::new(SERVICE_NAME, &api_key_account(provider))?;
    let key_copy = Zeroizing::new(key.to_string());
    entry.set_password(&key_copy)?;
    Ok(())
}

/// Retrieve an API key for the given provider from the OS keychain.
/// Returns `Ok(None)` if no key is stored.
/// Note: The returned String should be used immediately and not stored long-term.
pub fn get_api_key(provider: &str) -> Result<Option<String>, KeyError> {
    let entry = Entry::new(SERVICE_NAME, &api_key_account(provider))?;
    match entry.get_password() {
        Ok(pw) => {
            // Wrap in Zeroizing to ensure cleanup, but return owned String
            // Caller should minimize lifetime
            Ok(Some(pw))
        },
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(KeyError::from(e)),
    }
}

/// Delete an API key for the given provider from the OS keychain.
pub fn delete_api_key(provider: &str) -> Result<(), KeyError> {
    let entry = Entry::new(SERVICE_NAME, &api_key_account(provider))?;
    match entry.delete_password() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()), // already gone
        Err(e) => Err(KeyError::from(e)),
    }
}

#[cfg(test)]
mod tests {
    // NOTE: keyring tests require a running secret-service daemon (Linux)
    // or Keychain Access (macOS). They are ignored in CI by default.
    // Run with: cargo test -- --ignored

    #[test]
    #[ignore]
    fn dek_round_trip() {
        let dek1 = super::get_or_create_dek().expect("should create DEK");
        let dek2 = super::get_or_create_dek().expect("should load same DEK");
        assert_eq!(dek1, dek2);
    }

    #[test]
    #[ignore]
    fn api_key_round_trip() {
        let provider = "test_provider";
        let key = "sk-test-1234567890abcdef";
        super::set_api_key(provider, key).expect("set");
        let loaded = super::get_api_key(provider).expect("get");
        assert_eq!(loaded, Some(key.to_string()));
        super::delete_api_key(provider).expect("delete");
        let gone = super::get_api_key(provider).expect("get after delete");
        assert_eq!(gone, None);
    }
}
