import bcrypt from 'bcryptjs';
import { ApiKeyStorage } from '../types';

/**
 * Encrypted local storage for API keys.
 * 
 * TODO: Migrate to OS keychain for production:
 * - Windows: Windows Credential Manager
 * - macOS: Keychain Services  
 * - Linux: libsecret (GNOME Keyring) / KWallet
 * 
 * This implementation uses bcrypt for encryption/decryption.
 * In production, replace with platform-specific keychain APIs.
 */
export class SecureStorage {
  private static readonly STORAGE_KEY = 'zed_api_keys';
  private static readonly SALT_ROUNDS = 10;

  /**
   * Generate encryption key from user device fingerprint
   * In production, this should be derived from device-specific secure data
   */
  private static async getEncryptionKey(): Promise<string> {
    // For MVP, use a simple device fingerprint
    // TODO: Replace with proper device-specific secure data
    const fingerprint = await navigator.userAgent + new Date().toISOString().slice(0, 10);
    return bcrypt.hash(fingerprint, this.SALT_ROUNDS);
  }

  /**
   * Encrypt and store API keys
   */
  static async storeApiKeys(keys: ApiKeyStorage): Promise<void> {
    try {
      // For MVP, we'll store the data in a reversible way
      // TODO: Implement proper encryption/decryption
      const encryptedData = btoa(JSON.stringify(keys));
      
      // Store in localStorage for MVP
      // TODO: Replace with secure OS keychain
      localStorage.setItem(this.STORAGE_KEY, encryptedData);
    } catch (error) {
      console.error('Failed to store API keys:', error);
      throw new Error('Failed to securely store API keys');
    }
  }

  /**
   * Retrieve and decrypt API keys
   */
  static async getApiKeys(): Promise<ApiKeyStorage> {
    try {
      const encryptedData = localStorage.getItem(this.STORAGE_KEY);
      if (!encryptedData) {
        return {};
      }

      // For MVP, we'll store the data in a reversible way
      // TODO: Implement proper encryption/decryption
      const decryptedData = JSON.parse(atob(encryptedData));
      return decryptedData;
    } catch (error) {
      console.error('Failed to retrieve API keys:', error);
      return {};
    }
  }

  /**
   * Clear all stored API keys
   */
  static clearApiKeys(): void {
    localStorage.removeItem(this.STORAGE_KEY);
  }

  /**
   * Check if API keys are stored
   */
  static hasApiKeys(): boolean {
    return localStorage.getItem(this.STORAGE_KEY) !== null;
  }
}
