import { useState, useEffect, useCallback } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysManager, ApiKeysState } from '../services/api-keys-v2';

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

export function useApiKeys(): UseApiKeysReturn {
  const [apiKeys, setApiKeys] = useState<ApiKeysState>(ApiKeysManager.getApiKeys());

  const refreshKeys = useCallback(() => {
    setApiKeys(ApiKeysManager.getApiKeys());
  }, []);

  const configurationStatus: Record<ModelProvider, boolean> = {
    openai: apiKeys.openai.isConfigured,
    anthropic: apiKeys.anthropic.isConfigured,
    google: apiKeys.google.isConfigured,
  };

  const isConfigured = useCallback((provider: ModelProvider): boolean => {
    return ApiKeysManager.isConfigured(provider);
  }, [apiKeys]);

  const getApiKey = useCallback((provider: ModelProvider): string => {
    return ApiKeysManager.getApiKey(provider);
  }, [apiKeys]);

  const updateApiKey = useCallback((provider: ModelProvider, key: string) => {
    ApiKeysManager.updateApiKey(provider, key);
    refreshKeys();
  }, [refreshKeys]);

  const clearApiKey = useCallback((provider: ModelProvider) => {
    ApiKeysManager.updateApiKey(provider, '');
    refreshKeys();
  }, [refreshKeys]);

  const validateKeyFormat = useCallback((provider: ModelProvider, key: string): boolean => {
    return ApiKeysManager.validateApiKeyFormat(provider, key);
  }, []);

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
