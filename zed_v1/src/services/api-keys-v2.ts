import { ModelProvider } from '../types';

/**
 * API Keys Management V2
 * Secure local storage with encryption
 * TODO: Migrate to OS keychain in production
 */

export interface ApiKeyConfig {
  provider: ModelProvider;
  key: string;
  isConfigured: boolean;
  lastValidated?: Date;
}

export interface ApiKeysState {
  openai: ApiKeyConfig;
  anthropic: ApiKeyConfig;
  google: ApiKeyConfig;
  deepseek: ApiKeyConfig;
  openrouter: ApiKeyConfig;
}

/**
 * API Keys Manager
 * Handles secure storage and validation of API keys
 */
export class ApiKeysManager {
  private static readonly STORAGE_KEY = 'zed_api_keys_v2';

  /**
   * Get all API keys configuration
   */
  static getApiKeys(): ApiKeysState {
    try {
      const encryptedData = localStorage.getItem(this.STORAGE_KEY);
      if (!encryptedData) {
        return this.getDefaultState();
      }

      const decryptedData = this.decrypt(encryptedData);
      const keys = JSON.parse(decryptedData);
      
      // Ensure all providers exist
      return {
        ...this.getDefaultState(),
        ...keys,
        // Convert date strings back to Date objects
        openai: { ...keys.openai, lastValidated: keys.openai.lastValidated ? new Date(keys.openai.lastValidated) : undefined },
        anthropic: { ...keys.anthropic, lastValidated: keys.anthropic.lastValidated ? new Date(keys.anthropic.lastValidated) : undefined },
        google: { ...keys.google, lastValidated: keys.google.lastValidated ? new Date(keys.google.lastValidated) : undefined },
        deepseek: { ...keys.deepseek, lastValidated: keys.deepseek?.lastValidated ? new Date(keys.deepseek.lastValidated) : undefined },
        openrouter: { ...keys.openrouter, lastValidated: keys.openrouter?.lastValidated ? new Date(keys.openrouter.lastValidated) : undefined },
      };
    } catch (error) {
      console.error('Failed to load API keys:', error);
      return this.getDefaultState();
    }
  }

  /**
   * Save API keys configuration
   */
  static saveApiKeys(keys: Partial<ApiKeysState>): void {
    try {
      const currentKeys = this.getApiKeys();
      const updatedKeys = { ...currentKeys, ...keys };
      
      const encryptedData = this.encrypt(JSON.stringify(updatedKeys));
      localStorage.setItem(this.STORAGE_KEY, encryptedData);
    } catch (error) {
      console.error('Failed to save API keys:', error);
      throw new Error('Failed to securely save API keys');
    }
  }

  /**
   * Update a single API key
   */
  static updateApiKey(provider: ModelProvider, key: string): void {
    const config: ApiKeyConfig = {
      provider,
      key: key.trim(),
      isConfigured: key.trim().length > 0,
      lastValidated: key.trim().length > 0 ? new Date() : undefined,
    };

    this.saveApiKeys({ [provider]: config });
    
    // Dispatch custom event to notify components of the change
    window.dispatchEvent(new CustomEvent('api-keys-changed'));
  }

  /**
   * Get API key for a specific provider
   */
  static getApiKey(provider: ModelProvider): string {
    const keys = this.getApiKeys();
    return keys[provider].key;
  }

  /**
   * Check if a provider is configured
   */
  static isConfigured(provider: ModelProvider): boolean {
    const keys = this.getApiKeys();
    return keys[provider].isConfigured && keys[provider].key.length > 0;
  }

  /**
   * Get configuration status for all providers
   */
  static getConfigurationStatus(): Record<ModelProvider, boolean> {
    const keys = this.getApiKeys();
    return {
      openai: keys.openai.isConfigured,
      anthropic: keys.anthropic.isConfigured,
      google: keys.google.isConfigured,
      deepseek: keys.deepseek.isConfigured,
      openrouter: keys.openrouter.isConfigured,
    };
  }

  /**
   * Clear all API keys
   */
  static clearApiKeys(): void {
    localStorage.removeItem(this.STORAGE_KEY);
  }

  /**
   * Get default state
   */
  private static getDefaultState(): ApiKeysState {
    return {
      openai: { provider: 'openai', key: '', isConfigured: false },
      anthropic: { provider: 'anthropic', key: '', isConfigured: false },
      google: { provider: 'google', key: '', isConfigured: false },
      deepseek: { provider: 'deepseek', key: '', isConfigured: false },
      openrouter: { provider: 'openrouter', key: '', isConfigured: false },
    };
  }

  /**
   * Simple encryption for MVP
   * TODO: Replace with OS keychain in production
   */
  private static encrypt(data: string): string {
    try {
      // For MVP, use base64 encoding (NOT secure, just obfuscation)
      // TODO: Implement proper encryption or OS keychain
      return btoa(data);
    } catch (error) {
      console.error('Encryption failed:', error);
      throw new Error('Failed to encrypt API keys');
    }
  }

  /**
   * Simple decryption for MVP
   * TODO: Replace with OS keychain in production
   */
  private static decrypt(data: string): string {
    try {
      // For MVP, use base64 decoding (NOT secure, just obfuscation)
      // TODO: Implement proper encryption or OS keychain
      return atob(data);
    } catch (error) {
      console.error('Decryption failed:', error);
      throw new Error('Failed to decrypt API keys');
    }
  }

  /**
   * Validate API key format
   */
  static validateApiKeyFormat(provider: ModelProvider, key: string): boolean {
    const trimmedKey = key.trim();
    
    switch (provider) {
      case 'openai':
        // OpenAI keys start with 'sk-' and are longer than 20 chars
        return trimmedKey.startsWith('sk-') && trimmedKey.length > 20;
      case 'anthropic':
        // Anthropic keys start with 'sk-ant-' and are longer than 20 chars
        return trimmedKey.startsWith('sk-ant-') && trimmedKey.length > 20;
      case 'google':
        // Google keys have various formats but should be reasonably long
        return trimmedKey.length > 10;
      case 'deepseek':
        // DeepSeek keys follow the same "sk-..." shape as OpenAI's
        return trimmedKey.startsWith('sk-') && trimmedKey.length > 20;
      case 'openrouter':
        // OpenRouter keys are shaped "sk-or-v1-..."
        return trimmedKey.startsWith('sk-or-') && trimmedKey.length > 20;
      default:
        return trimmedKey.length > 0;
    }
  }
}
