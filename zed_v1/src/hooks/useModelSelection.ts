import { useState, useEffect, useCallback, useRef } from 'react';
import { ModelProvider } from '../types';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { ApiKeysState } from '../services/api-keys-v2';
import { logger } from '../utils/logger';

export interface ModelInfo {
  id: string;
  name: string;
  provider: ModelProvider;
  isDefault: boolean;
}

export interface ModelSelectionState {
  availableModels: Record<ModelProvider, ModelInfo[]>;
  isLoadingModels: Record<ModelProvider, boolean>;
  selectedModel: ModelInfo | null;
}

export interface ModelSelectionActions {
  fetchModelsForProvider: (provider: ModelProvider, apiKey: string) => Promise<void>;
  selectModel: (model: ModelInfo) => void;
  clearModelsForProvider: (provider: ModelProvider) => void;
  getModelsForProvider: (provider: ModelProvider) => ModelInfo[];
  getAllModels: () => ModelInfo[];
  refreshModels: () => void;
}

export function useModelSelection(apiKeys: ApiKeysState): ModelSelectionState & ModelSelectionActions {
  const [availableModels, setAvailableModels] = useState<Record<ModelProvider, ModelInfo[]>>({
    openai: [],
    anthropic: [],
    google: [],
    deepseek: [],
    openrouter: [],
  });

  const [isLoadingModels, setIsLoadingModels] = useState<Record<ModelProvider, boolean>>({
    openai: false,
    anthropic: false,
    google: false,
    deepseek: false,
    openrouter: false,
  });

  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null);

  // Refs to prevent duplicate initialization and track abort controllers
  const initializationRef = useRef<string>('');
  const abortControllersRef = useRef<Map<ModelProvider, AbortController>>(new Map());
  const fetchCacheRef = useRef<Map<string, Promise<string[]>>>(new Map());

  const fetchModelsForProvider = useCallback(async (provider: ModelProvider, apiKey: string) => {
    // Create cache key and check if request is already in progress
    const cacheKey = `${provider}_${apiKey.substring(0, 10)}`;
    
    if (fetchCacheRef.current.has(cacheKey)) {
      logger.debug('model:fetch', `Using cached fetch for ${provider}`);
      await fetchCacheRef.current.get(cacheKey);
      return;
    }
    
    // Abort any existing request for this provider
    const existingController = abortControllersRef.current.get(provider);
    if (existingController) {
      existingController.abort();
      logger.debug('model:fetch', `Aborted previous fetch for ${provider}`);
    }
    
    // Create new abort controller
    const abortController = new AbortController();
    abortControllersRef.current.set(provider, abortController);
    
    logger.info('model:fetch', `Starting fetch for ${provider}`);
    setIsLoadingModels(prev => ({ ...prev, [provider]: true }));
    
    try {
      const client = ModelFactoryV2.createClient(provider, apiKey);
      
      // Create and cache the fetch promise
      const fetchPromise = client.getAvailableModels(apiKey);
      fetchCacheRef.current.set(cacheKey, fetchPromise);
      
      const modelIds = await fetchPromise;
      const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
      
      logger.info('model:fetch', `${provider} received ${modelIds.length} models`, { 
        provider, 
        modelCount: modelIds.length,
        defaultModel 
      });
      
      const modelInfos: ModelInfo[] = modelIds.map(modelId => ({
        id: modelId,
        name: modelId,
        provider,
        isDefault: modelId === defaultModel,
      }));

      setAvailableModels(prev => ({ ...prev, [provider]: modelInfos }));
      
      // Auto-select the default model for this provider if no model is selected
      setSelectedModel(currentSelectedModel => {
        if (!currentSelectedModel || currentSelectedModel.provider !== provider) {
          const defaultModelInfo = modelInfos.find(m => m.isDefault);
          if (defaultModelInfo) {
            logger.info('model:init', `Auto-selected ${provider} default: "${defaultModelInfo.name}"`);
            return defaultModelInfo;
          }
        }
        return currentSelectedModel;
      });
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        logger.error('model:fetch', `Failed for ${provider}`, { error: error.message });
        setAvailableModels(prev => ({ ...prev, [provider]: [] }));
      } else if (error instanceof Error) {
        logger.debug('model:fetch', `Fetch aborted for ${provider}`);
      } else {
        logger.error('model:fetch', `Unknown error for ${provider}`, { error: String(error) });
        setAvailableModels(prev => ({ ...prev, [provider]: [] }));
      }
    } finally {
      // Always clear loading state and clean up, even if aborted
      setIsLoadingModels(prev => ({ ...prev, [provider]: false }));
      abortControllersRef.current.delete(provider);
    }
  }, []);

  const selectModel = useCallback((model: ModelInfo) => {
    setSelectedModel(model);
  }, []);

  const clearModelsForProvider = useCallback((provider: ModelProvider) => {
    setAvailableModels(prev => ({ ...prev, [provider]: [] }));
    setSelectedModel(currentSelectedModel => {
      if (currentSelectedModel?.provider === provider) {
        return null;
      }
      return currentSelectedModel;
    });
  }, []);

  const getModelsForProvider = useCallback((provider: ModelProvider): ModelInfo[] => {
    const models = availableModels[provider] || [];
    const isConfigured = apiKeys[provider].isConfigured && apiKeys[provider].key.length > 0;

    // If no models are loaded but provider is configured, show default model as fallback
    if (models.length === 0 && isConfigured) {
      const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
      return [{
        id: defaultModel,
        name: `${defaultModel} (Default)`,
        provider,
        isDefault: true,
      }];
    }
    
    // If provider is not configured, show placeholder
    if (models.length === 0) {
      const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
      return [{
        id: defaultModel,
        name: `${defaultModel} (Configure API key to use)`,
        provider,
        isDefault: true,
      }];
    }
    
    return models;
  }, [availableModels, apiKeys]);

  const getAllModels = useCallback((): ModelInfo[] => {
    const allProviders: ModelProvider[] = ['openai', 'anthropic', 'google', 'deepseek', 'openrouter'];
    const models = allProviders.flatMap(provider => getModelsForProvider(provider));
    
    // Debug logging to help diagnose dropdown issues
    logger.debug('model:init', 'getAllModels called', {
      availableModels,
      isLoadingModels,
      resultCount: models.length,
      models: models.map(m => ({ id: m.id, name: m.name.substring(0, 50) }))
    });
    
    return models;
  }, [getModelsForProvider, availableModels, isLoadingModels]);

  const refreshModels = useCallback(() => {
    logger.info('model:init', 'Refreshing models - clearing cache and reinitializing');
    
    // Clear cache and abort existing requests
    fetchCacheRef.current.clear();
    abortControllersRef.current.forEach(controller => controller.abort());
    abortControllersRef.current.clear();

    // Force the init effect below to re-run even if apiKeys hasn't changed
    initializationRef.current = '';
  }, []);

  // Initialize with default models for configured providers.
  // Re-runs whenever the caller's apiKeys state changes (e.g. once the
  // OS keychain finishes loading keys asynchronously in Tauri mode).
  useEffect(() => {
    // Create fingerprint to detect duplicate initialization
    const fingerprint = Object.entries(apiKeys)
      .map(([provider, config]) => `${provider}:${config.isConfigured}:${config.key.length}`)
      .sort()
      .join('|');

    if (initializationRef.current === fingerprint) {
      logger.debug('model:init', 'Skipping duplicate initialization');
      return;
    }

    initializationRef.current = fingerprint;
    logger.info('model:init', 'Starting model selection initialization');

    const configuredProviders = Object.entries(apiKeys)
      .filter(([_, config]) => config.isConfigured && config.key.length > 0)
      .map(([provider, _]) => provider as ModelProvider);

    logger.info('model:init', 'Configured providers to initialize', { providers: configuredProviders });

    // Initialize all configured providers in parallel
    const initializePromises = configuredProviders.map(provider => {
      const apiKey = apiKeys[provider].key;
      logger.debug('model:init', `Initializing ${provider} with key ending in: ***${apiKey?.slice(-4) || 'none'}`);
      if (apiKey) {
        return fetchModelsForProvider(provider, apiKey);
      }
      return Promise.resolve();
    });

    Promise.allSettled(initializePromises).then((results) => {
      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;
      logger.info('model:init', `Initialization complete: ${successful} successful, ${failed} failed`);
    }).catch(error => {
      logger.error('model:init', 'Initialization failed', {
        error: error instanceof Error ? error.message : String(error)
      });
    });
  }, [apiKeys, fetchModelsForProvider]);

  // Listen for API key changes and refresh models
  useEffect(() => {
    const handleApiKeysChange = () => {
      logger.info('model:init', 'API keys changed, refreshing models');
      refreshModels();
    };

    window.addEventListener('api-keys-changed', handleApiKeysChange);
    return () => window.removeEventListener('api-keys-changed', handleApiKeysChange);
  }, [refreshModels]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortControllersRef.current.forEach(controller => controller.abort());
      abortControllersRef.current.clear();
    };
  }, []);

  return {
    availableModels,
    isLoadingModels,
    selectedModel,
    fetchModelsForProvider,
    selectModel,
    clearModelsForProvider,
    getModelsForProvider,
    getAllModels,
    refreshModels,
  };
}
