use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Key, Nonce,
};
use rand::RngCore;
use thiserror::Error;

/// Nonce size for AES-256-GCM (96 bits / 12 bytes).
const NONCE_LEN: usize = 12;

#[derive(Error, Debug)]
pub enum CryptoError {
    #[error("Encryption failed")]
    EncryptFailed,
    #[error("Decryption failed (wrong key or corrupted data)")]
    DecryptFailed,
    #[error("Ciphertext too short (missing nonce)")]
    TooShort,
}

/// Encrypt `plaintext` with AES-256-GCM using the provided 256-bit `key`.
///
/// Returns `nonce || ciphertext` (12 + N bytes).
pub fn encrypt(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>, CryptoError> {
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));

    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|_| CryptoError::EncryptFailed)?;

    // Prepend nonce to ciphertext
    let mut out = Vec::with_capacity(NONCE_LEN + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

/// Decrypt data produced by [`encrypt`].
///
/// Expects input = `nonce (12 bytes) || ciphertext`.
pub fn decrypt(key: &[u8; 32], data: &[u8]) -> Result<Vec<u8>, CryptoError> {
    if data.len() < NONCE_LEN {
        return Err(CryptoError::TooShort);
    }

    let (nonce_bytes, ciphertext) = data.split_at(NONCE_LEN);
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let nonce = Nonce::from_slice(nonce_bytes);

    cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| CryptoError::DecryptFailed)
}

/// Convenience: encrypt a UTF-8 string, return base64-encoded ciphertext.
pub fn encrypt_string(key: &[u8; 32], plaintext: &str) -> Result<String, CryptoError> {
    let ct = encrypt(key, plaintext.as_bytes())?;
    Ok(base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        &ct,
    ))
}

/// Convenience: decrypt a base64-encoded ciphertext back to a UTF-8 string.
pub fn decrypt_string(key: &[u8; 32], b64: &str) -> Result<String, CryptoError> {
    let data = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, b64)
        .map_err(|_| CryptoError::DecryptFailed)?;
    let pt = decrypt(key, &data)?;
    String::from_utf8(pt).map_err(|_| CryptoError::DecryptFailed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_key() -> [u8; 32] {
        let mut k = [0u8; 32];
        rand::rngs::OsRng.fill_bytes(&mut k);
        k
    }

    #[test]
    fn round_trip_bytes() {
        let key = test_key();
        let plaintext = b"Hello, world! This is sensitive data.";
        let ct = encrypt(&key, plaintext).unwrap();
        let pt = decrypt(&key, &ct).unwrap();
        assert_eq!(pt, plaintext);
    }

    #[test]
    fn round_trip_string() {
        let key = test_key();
        let msg = "API response with PII: John Doe, SSN 123-45-6789";
        let ct = encrypt_string(&key, msg).unwrap();
        let pt = decrypt_string(&key, &ct).unwrap();
        assert_eq!(pt, msg);
    }

    #[test]
    fn wrong_key_fails() {
        let key1 = test_key();
        let key2 = test_key();
        let ct = encrypt(&key1, b"secret").unwrap();
        assert!(decrypt(&key2, &ct).is_err());
    }

    #[test]
    fn too_short_fails() {
        let key = test_key();
        assert!(decrypt(&key, &[0u8; 5]).is_err());
    }

    #[test]
    fn empty_plaintext() {
        let key = test_key();
        let ct = encrypt(&key, b"").unwrap();
        let pt = decrypt(&key, &ct).unwrap();
        assert!(pt.is_empty());
    }

    #[test]
    fn unicode_round_trip() {
        let key = test_key();
        let msg = "日本語テスト 🔐 émojis ñ";
        let ct = encrypt_string(&key, msg).unwrap();
        let pt = decrypt_string(&key, &ct).unwrap();
        assert_eq!(pt, msg);
    }
}
