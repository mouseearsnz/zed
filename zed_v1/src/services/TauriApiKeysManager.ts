/**
 * TauriApiKeysManager
 *
 * Replaces the localStorage-based ApiKeysManager with OS keychain storage
 * via Tauri invoke commands. Same public interface so existing hooks/components
 * can switch transparently.
 */

import * as backend from './tauri-backend';
import { ModelProvider } from '../types';
import { ApiKeysState } from './api-keys-v2';

const PROVIDERS: ModelProvider[] = ['openai', 'anthropic', 'google', 'deepseek', 'openrouter'];

export class TauriApiKeysManager {
  /**
   * Get all API keys configuration.
   * Reads each provider from the OS keychain.
   */
  static async getApiKeys(): Promise<ApiKeysState> {
    const state = TauriApiKeysManager.getDefaultState();

    for (const provider of PROVIDERS) {
      try {
        const key = await backend.getApiKey(provider);
        if (key) {
          state[provider] = {
            provider,
            key,
            isConfigured: true,
            lastValidated: new Date(),
          };
        }
      } catch (err) {
        console.error(`Failed to load API key for ${provider}:`, err);
      }
    }

    return state;
  }

  /**
   * Update a single API key — stores in OS keychain.
   */
  static async updateApiKey(provider: ModelProvider, key: string): Promise<void> {
    const trimmed = key.trim();
    if (trimmed.length > 0) {
      await backend.setApiKey(provider, trimmed);
    } else {
      await backend.deleteApiKey(provider);
    }

    // Dispatch custom event to notify components of the change
    window.dispatchEvent(new CustomEvent('api-keys-changed'));
  }

  /**
   * Get API key for a specific provider.
   */
  static async getApiKey(provider: ModelProvider): Promise<string> {
    const key = await backend.getApiKey(provider);
    return key ?? '';
  }

  /**
   * Check if a provider is configured.
   */
  static async isConfigured(provider: ModelProvider): Promise<boolean> {
    const key = await backend.getApiKey(provider);
    return key !== null && key.length > 0;
  }

  /**
   * Get configuration status for all providers.
   */
  static async getConfigurationStatus(): Promise<Record<ModelProvider, boolean>> {
    const status: Record<ModelProvider, boolean> = {
      openai: false,
      anthropic: false,
      google: false,
      deepseek: false,
      openrouter: false,
    };

    for (const provider of PROVIDERS) {
      status[provider] = await TauriApiKeysManager.isConfigured(provider);
    }

    return status;
  }

  /**
   * Clear all API keys from the OS keychain.
   */
  static async clearApiKeys(): Promise<void> {
    for (const provider of PROVIDERS) {
      await backend.deleteApiKey(provider);
    }
  }

  /**
   * Validate API key format (same logic as the original).
   */
  static validateApiKeyFormat(provider: ModelProvider, key: string): boolean {
    const trimmedKey = key.trim();

    switch (provider) {
      case 'openai':
        return trimmedKey.startsWith('sk-') && trimmedKey.length > 20;
      case 'anthropic':
        return trimmedKey.startsWith('sk-ant-') && trimmedKey.length > 20;
      case 'google':
        return trimmedKey.length > 10;
      case 'deepseek':
        return trimmedKey.startsWith('sk-') && trimmedKey.length > 20;
      case 'openrouter':
        return trimmedKey.startsWith('sk-or-') && trimmedKey.length > 20;
      default:
        return trimmedKey.length > 0;
    }
  }

  private static getDefaultState(): ApiKeysState {
    return {
      openai: { provider: 'openai', key: '', isConfigured: false },
      anthropic: { provider: 'anthropic', key: '', isConfigured: false },
      google: { provider: 'google', key: '', isConfigured: false },
      deepseek: { provider: 'deepseek', key: '', isConfigured: false },
      openrouter: { provider: 'openrouter', key: '', isConfigured: false },
    };
  }
}
