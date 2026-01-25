import { useState, useEffect, useCallback } from 'react';
import { ModelProvider } from '../types';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { ApiKeysManager } from '../services/api-keys-v2';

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
}

export function useModelSelection(): ModelSelectionState & ModelSelectionActions {
  const [availableModels, setAvailableModels] = useState<Record<ModelProvider, ModelInfo[]>>({
    openai: [],
    anthropic: [],
    google: [],
  });

  const [isLoadingModels, setIsLoadingModels] = useState<Record<ModelProvider, boolean>>({
    openai: false,
    anthropic: false,
    google: false,
  });

  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null);

  const fetchModelsForProvider = useCallback(async (provider: ModelProvider, apiKey: string) => {
    console.log(`🤖 [MODEL FETCH] Starting fetch for ${provider}...`);
    setIsLoadingModels(prev => ({ ...prev, [provider]: true }));
    
    try {
      const client = ModelFactoryV2.createClient(provider, apiKey);
      const modelIds = await client.getAvailableModels(apiKey);
      const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
      
      console.log(`📋 [MODEL FETCH] ${provider} received ${modelIds.length} models:`, modelIds);
      console.log(`🎯 [MODEL FETCH] ${provider} default model: "${defaultModel}"`);
      
      const modelInfos: ModelInfo[] = modelIds.map(modelId => ({
        id: modelId,
        name: modelId,
        provider,
        isDefault: modelId === defaultModel,
      }));

      console.log(`✅ [MODEL FETCH] ${provider} created ${modelInfos.length} model infos`);
      setAvailableModels(prev => ({ ...prev, [provider]: modelInfos }));
      
      // Auto-select the default model for this provider if no model is selected
      setSelectedModel(currentSelectedModel => {
        if (!currentSelectedModel || currentSelectedModel.provider !== provider) {
          const defaultModelInfo = modelInfos.find(m => m.isDefault);
          if (defaultModelInfo) {
            console.log(`🎯 [MODEL SELECTION] Auto-selected ${provider} default: "${defaultModelInfo.name}"`);
            return defaultModelInfo;
          }
        }
        return currentSelectedModel;
      });
    } catch (error) {
      console.error(`❌ [MODEL FETCH] Failed for ${provider}:`, error);
      setAvailableModels(prev => ({ ...prev, [provider]: [] }));
    } finally {
      setIsLoadingModels(prev => ({ ...prev, [provider]: false }));
      console.log(`⏹️ [MODEL FETCH] Completed fetch for ${provider}`);
    }
  }, []); // Remove all dependencies to prevent infinite loops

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
    return availableModels[provider] || [];
  }, [availableModels]);

  const getAllModels = useCallback((): ModelInfo[] => {
    return Object.values(availableModels).flat();
  }, [availableModels]);

  // Initialize with default models for configured providers
  useEffect(() => {
    console.log(`🚀 [MODEL INIT] Starting model selection initialization...`);
    const apiKeys = ApiKeysManager.getApiKeys();
    console.log(`🔑 [MODEL INIT] API Keys state:`, {
      openai: { configured: apiKeys.openai.isConfigured, hasKey: !!apiKeys.openai.key },
      anthropic: { configured: apiKeys.anthropic.isConfigured, hasKey: !!apiKeys.anthropic.key },
      google: { configured: apiKeys.google.isConfigured, hasKey: !!apiKeys.google.key }
    });
    
    const configuredProviders = Object.entries(apiKeys)
      .filter(([_, config]) => {
        console.log(`🔍 [MODEL INIT] Checking ${_}: configured=${config.isConfigured}, keyLength=${config.key.length}`);
        return config.isConfigured;
      })
      .map(([provider, _]) => provider as ModelProvider);

    console.log(`⚙️ [MODEL INIT] Configured providers to initialize:`, configuredProviders);

    configuredProviders.forEach(provider => {
      const apiKey = apiKeys[provider].key;
      console.log(`🔑 [MODEL INIT] Initializing ${provider} with key ending in: ${apiKey ? '***' + apiKey.slice(-4) : 'none'}`);
      if (apiKey) {
        fetchModelsForProvider(provider, apiKey);
      }
    });
    
    console.log(`✅ [MODEL INIT] Initialization complete`);
  }, []); // Remove fetchModelsForProvider dependency to prevent infinite loop

  return {
    availableModels,
    isLoadingModels,
    selectedModel,
    fetchModelsForProvider,
    selectModel,
    clearModelsForProvider,
    getModelsForProvider,
    getAllModels,
  };
}
