import React, { useState, useEffect, useRef } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysState } from '../services/api-keys-v2';
import { useApiKeys } from '../hooks/useApiKeys';
import { useModelSelection } from '../hooks/useModelSelection';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';

interface ApiKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
}

export const ApiKeysModal: React.FC<ApiKeysModalProps> = ({ isOpen, onClose, embedded = false }) => {
  const { currentProject, updateProjectSettings } = useProjectStorageContext();
  const { apiKeys: hookApiKeys, updateApiKey: hookUpdateApiKey, clearApiKey: hookClearApiKey, validateKeyFormat: hookValidateKeyFormat, refreshKeys } = useApiKeys();
  const [apiKeys, setApiKeys] = useState<ApiKeysState>(hookApiKeys);
  const [showKeys, setShowKeys] = useState<Record<ModelProvider, boolean>>({
    openai: false,
    anthropic: false,
    google: false,
    deepseek: false,
    openrouter: false,
  });
  const [validationErrors, setValidationErrors] = useState<Record<ModelProvider, string>>({
    openai: '',
    anthropic: '',
    google: '',
    deepseek: '',
    openrouter: '',
  });
  
  const {
    isLoadingModels,
    fetchModelsForProvider,
    clearModelsForProvider,
    getModelsForProvider,
    selectModel,
    selectedModel,
  } = useModelSelection(hookApiKeys);
  
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Sync local state when the hook's state changes (e.g. after async Tauri load)
  useEffect(() => {
    setApiKeys(hookApiKeys);
  }, [hookApiKeys]);

  useEffect(() => {
    if (isOpen) {
      refreshKeys();
      // Store current focus element
      previousFocusRef.current = document.activeElement as HTMLElement;
      // Focus first focusable element in modal
      setTimeout(() => {
        const firstFocusable = modalRef.current?.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') as HTMLElement;
        firstFocusable?.focus();
      }, 0);
    } else {
      // Restore focus when modal closes
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        onClose();
      }
      if (event.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') as NodeListOf<HTMLElement>;
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        
        if (event.shiftKey) {
          if (document.activeElement === firstElement) {
            event.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            event.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Prevent body scroll
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  const handleKeyChange = async (provider: ModelProvider, value: string) => {
    const trimmedValue = value.trim();
    
    // Validate format
    let error = '';
    if (trimmedValue.length > 0 && !hookValidateKeyFormat(provider, trimmedValue)) {
      switch (provider) {
        case 'openai':
          error = 'OpenAI keys must start with "sk-" and be at least 20 characters';
          break;
        case 'anthropic':
          error = 'Anthropic keys must start with "sk-ant-" and be at least 20 characters';
          break;
        case 'google':
          error = 'Google API keys must be at least 10 characters';
          break;
        case 'deepseek':
          error = 'DeepSeek keys must start with "sk-" and be at least 20 characters';
          break;
        case 'openrouter':
          error = 'OpenRouter keys must start with "sk-or-" and be at least 20 characters';
          break;
      }
    }

    setValidationErrors(prev => ({ ...prev, [provider]: error }));
    setApiKeys(prev => ({
      ...prev,
      [provider]: {
        ...prev[provider],
        key: value,
        isConfigured: trimmedValue.length > 0 && error === '',
      },
    }));

    hookUpdateApiKey(provider, value);

    // Fetch models if we have a valid API key
    if (trimmedValue.length > 0 && error === '') {
      await fetchModelsForProvider(provider, trimmedValue);
    } else {
      // Clear models if key is invalid or empty
      clearModelsForProvider(provider);
    }
  };

  const handleModelSelect = async (model: any) => {
    selectModel(model);
    
    // Update project settings if we have a current project
    if (currentProject) {
      try {
        await updateProjectSettings(currentProject.id, {
          chat_provider: model.provider,
          chat_model: model.id
        });
        console.log(`✅ [API_KEYS] Updated project ${currentProject.id} to use ${model.provider}/${model.id}`);
      } catch (error) {
        console.error(`❌ [API_KEYS] Failed to update project settings:`, error);
      }
    }
    
    // Close modal after selection for better UX
    setTimeout(() => onClose(), 500);
  };

  const handleClear = (provider: ModelProvider) => {
    setApiKeys(prev => ({
      ...prev,
      [provider]: {
        ...prev[provider],
        key: '',
        isConfigured: false,
        lastValidated: undefined,
      },
    }));
    setValidationErrors(prev => ({ ...prev, [provider]: '' }));
    hookClearApiKey(provider);
    clearModelsForProvider(provider);
  };

  const toggleKeyVisibility = (provider: ModelProvider) => {
    setShowKeys(prev => ({ ...prev, [provider]: !prev[provider] }));
  };

  const getProviderDisplayName = (provider: ModelProvider): string => {
    switch (provider) {
      case 'openai': return 'OpenAI';
      case 'anthropic': return 'Anthropic';
      case 'google': return 'Google';
      case 'deepseek': return 'DeepSeek';
      case 'openrouter': return 'OpenRouter';
    }
  };

  const getStatusIcon = (configured: boolean) => {
    return configured ? '✅' : '⚠️';
  };

  const getStatusText = (configured: boolean) => {
    return configured ? 'Configured' : 'Not configured';
  };

  if (!isOpen) return null;

  const content = (
    <>
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-gray-900">API Keys Configuration</h2>
          {!embedded && (
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
        <p className="text-sm text-gray-600 mt-2">
          Configure your API keys for AI providers. Keys are stored locally and encrypted.
          <span className="block text-amber-600 font-medium">
            ⚠️ MVP: Using local encryption. TODO: Migrate to OS keychain in production.
          </span>
          <span className="block text-green-600 font-medium mt-1">
            Changes save automatically.
          </span>
        </p>
      </div>

      <div className="p-6 space-y-6">
        {(['openai', 'anthropic', 'google', 'deepseek', 'openrouter'] as ModelProvider[]).map(provider => {
          const config = apiKeys[provider];
          const isVisible = showKeys[provider];
          const error = validationErrors[provider];
          const models = getModelsForProvider(provider);
          const isLoading = isLoadingModels[provider];

          return (
            <div key={provider} className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-2">
                  <h3 className="font-medium text-gray-900">{getProviderDisplayName(provider)}</h3>
                  <span className="text-sm">
                    {getStatusIcon(config.isConfigured)} {getStatusText(config.isConfigured)}
                  </span>
                </div>
                {config.key && (
                  <button
                    onClick={() => toggleKeyVisibility(provider)}
                    className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
                  >
                    {isVisible ? 'Hide' : 'Show'}
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="relative">
                  <input
                    type={isVisible ? 'text' : 'password'}
                    value={config.key}
                    onChange={(e) => handleKeyChange(provider, e.target.value)}
                    placeholder={`Enter ${getProviderDisplayName(provider)} API key...`}
                    className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      error ? 'border-red-300' : 'border-gray-300'
                    }`}
                  />
                  {config.key && (
                    <button
                      onClick={() => handleClear(provider)}
                      className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>

                {error && (
                  <p className="text-sm text-red-600">{error}</p>
                )}

                {models.length > 0 && (
                  <div className="mt-3 p-3 bg-gray-50 rounded-md">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-sm font-medium text-gray-700">Available Models ({models.length})</h4>
                      <span className="text-xs text-green-600 bg-green-100 px-2 py-1 rounded">
                        ✓ API Key Valid
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mb-2">Click any model to select it for your chat</p>
                    <div className="max-h-32 overflow-y-auto">
                      <div className="space-y-1">
                        {models.map((model) => (
                          <div
                            key={model.id}
                            onClick={() => handleModelSelect(model)}
                            className={`text-xs font-mono px-2 py-1 rounded border cursor-pointer transition-all ${
                              selectedModel?.id === model.id
                                ? 'bg-blue-100 border-blue-300 text-blue-700'
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300'
                            }`}
                          >
                            {model.name}
                            {model.isDefault && (
                              <span className="ml-2 text-blue-600 font-medium">(Default)</span>
                            )}
                            {selectedModel?.id === model.id && (
                              <span className="ml-2 text-green-600">✓ Selected</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {isLoading && (
                  <div className="mt-3 p-3 bg-blue-50 rounded-md">
                    <div className="flex items-center space-x-2">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                      <span className="text-sm text-blue-600">Fetching available models...</span>
                    </div>
                  </div>
                )}

                <div className="text-xs text-gray-500">
                  {provider === 'openai' && 'Get your API key from platform.openai.com'}
                  {provider === 'anthropic' && 'Get your API key from console.anthropic.com'}
                  {provider === 'google' && 'Get your API key from console.cloud.google.com'}
                  {provider === 'deepseek' && 'Get your API key from platform.deepseek.com'}
                  {provider === 'openrouter' && 'Get your API key from openrouter.ai/keys'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-6 border-t border-gray-200 flex justify-end space-x-3">
        {!embedded && (
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Done
          </button>
        )}
      </div>
    </>
  );

  if (embedded) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        {content}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[9999]" onClick={(e) => e.target === e.currentTarget && onClose()}
         onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div ref={modalRef} className="bg-white rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto outline-none" 
           onClick={(e) => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
};
