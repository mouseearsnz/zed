import { useState, useEffect, useCallback, useRef } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysManager, ApiKeysState } from '../services/api-keys-v2';
import { TauriApiKeysManager } from '../services/TauriApiKeysManager';
import { isTauri } from '../services/tauri-backend';

export interface UseApiKeysReturn {
  apiKeys: ApiKeysState;
  configurationStatus: Record<ModelProvider, boolean>;
  isConfigured: (provider: ModelProvider) => boolean;
  getApiKey: (provider: ModelProvider) => string;
  updateApiKey: (provider: ModelProvider, key: string) => void;
  clearApiKey: (provider: ModelProvider) => void;
  validateKeyFormat: (provider: ModelProvider, key: string) => boolean;
  refreshKeys: () => void;
}

const DEFAULT_STATE: ApiKeysState = {
  openai: { provider: 'openai', key: '', isConfigured: false },
  anthropic: { provider: 'anthropic', key: '', isConfigured: false },
  google: { provider: 'google', key: '', isConfigured: false },
  deepseek: { provider: 'deepseek', key: '', isConfigured: false },
  openrouter: { provider: 'openrouter', key: '', isConfigured: false },
};

export function useApiKeys(): UseApiKeysReturn {
  const useTauri = isTauri();
  const [apiKeys, setApiKeys] = useState<ApiKeysState>(
    useTauri ? DEFAULT_STATE : ApiKeysManager.getApiKeys()
  );
  const initializedRef = useRef(false);

  // Load keys from OS keychain on mount when in Tauri mode
  useEffect(() => {
    if (useTauri && !initializedRef.current) {
      initializedRef.current = true;
      TauriApiKeysManager.getApiKeys()
        .then(setApiKeys)
        .catch((err) => console.error('Failed to load API keys from keychain:', err));
    }
  }, [useTauri]);

  const refreshKeys = useCallback(() => {
    if (useTauri) {
      TauriApiKeysManager.getApiKeys()
        .then(setApiKeys)
        .catch((err) => console.error('Failed to refresh API keys from keychain:', err));
    } else {
      setApiKeys(ApiKeysManager.getApiKeys());
    }
  }, [useTauri]);

  const configurationStatus: Record<ModelProvider, boolean> = {
    openai: apiKeys.openai.isConfigured,
    anthropic: apiKeys.anthropic.isConfigured,
    google: apiKeys.google.isConfigured,
    deepseek: apiKeys.deepseek.isConfigured,
    openrouter: apiKeys.openrouter.isConfigured,
  };

  const isConfigured = useCallback((provider: ModelProvider): boolean => {
    return apiKeys[provider].isConfigured && apiKeys[provider].key.length > 0;
  }, [apiKeys]);

  const getApiKey = useCallback((provider: ModelProvider): string => {
    return apiKeys[provider].key;
  }, [apiKeys]);

  const updateApiKey = useCallback((provider: ModelProvider, key: string) => {
    if (useTauri) {
      TauriApiKeysManager.updateApiKey(provider, key)
        .then(() => refreshKeys())
        .catch((err) => console.error('Failed to update API key in keychain:', err));
    } else {
      ApiKeysManager.updateApiKey(provider, key);
      refreshKeys();
    }
  }, [useTauri, refreshKeys]);

  const clearApiKey = useCallback((provider: ModelProvider) => {
    if (useTauri) {
      TauriApiKeysManager.updateApiKey(provider, '')
        .then(() => refreshKeys())
        .catch((err) => console.error('Failed to clear API key in keychain:', err));
    } else {
      ApiKeysManager.updateApiKey(provider, '');
      refreshKeys();
    }
  }, [useTauri, refreshKeys]);

  const validateKeyFormat = useCallback((provider: ModelProvider, key: string): boolean => {
    // Validation is the same logic regardless of backend
    return useTauri
      ? TauriApiKeysManager.validateApiKeyFormat(provider, key)
      : ApiKeysManager.validateApiKeyFormat(provider, key);
  }, [useTauri]);

  // Listen for storage changes from other tabs/windows and API key updates
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'zed_api_keys_v2') {
        refreshKeys();
      }
    };

    const handleApiKeysChange = () => {
      refreshKeys();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('api-keys-changed', handleApiKeysChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('api-keys-changed', handleApiKeysChange);
    };
  }, [refreshKeys]);

  return {
    apiKeys,
    configurationStatus,
    isConfigured,
    getApiKey,
    updateApiKey,
    clearApiKey,
    validateKeyFormat,
    refreshKeys,
  };
}
