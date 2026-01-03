import React, { useState, useEffect } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysManager, ApiKeysState } from '../services/api-keys-v2';

interface ApiKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ApiKeysModal: React.FC<ApiKeysModalProps> = ({ isOpen, onClose }) => {
  const [apiKeys, setApiKeys] = useState<ApiKeysState>(ApiKeysManager.getApiKeys());
  const [showKeys, setShowKeys] = useState<Record<ModelProvider, boolean>>({
    openai: false,
    anthropic: false,
    google: false,
  });
  const [validationErrors, setValidationErrors] = useState<Record<ModelProvider, string>>({
    openai: '',
    anthropic: '',
    google: '',
  });

  useEffect(() => {
    if (isOpen) {
      setApiKeys(ApiKeysManager.getApiKeys());
    }
  }, [isOpen]);

  const handleKeyChange = (provider: ModelProvider, value: string) => {
    const trimmedValue = value.trim();
    
    // Validate format
    let error = '';
    if (trimmedValue.length > 0 && !ApiKeysManager.validateApiKeyFormat(provider, trimmedValue)) {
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
  };

  const handleSave = () => {
    // Check for validation errors
    const hasErrors = Object.values(validationErrors).some(error => error.length > 0);
    if (hasErrors) {
      alert('Please fix validation errors before saving');
      return;
    }

    // Save all keys
    Object.entries(apiKeys).forEach(([provider, config]) => {
      ApiKeysManager.updateApiKey(provider as ModelProvider, config.key);
    });

    onClose();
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
  };

  const toggleKeyVisibility = (provider: ModelProvider) => {
    setShowKeys(prev => ({ ...prev, [provider]: !prev[provider] }));
  };

  const getProviderDisplayName = (provider: ModelProvider): string => {
    switch (provider) {
      case 'openai': return 'OpenAI';
      case 'anthropic': return 'Anthropic';
      case 'google': return 'Google';
    }
  };

  const getStatusIcon = (configured: boolean) => {
    return configured ? '✅' : '⚠️';
  };

  const getStatusText = (configured: boolean) => {
    return configured ? 'Configured' : 'Not configured';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-gray-900">API Keys Configuration</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="text-sm text-gray-600 mt-2">
            Configure your API keys for AI providers. Keys are stored locally and encrypted.
            <span className="block text-amber-600 font-medium">
              ⚠️ MVP: Using local encryption. TODO: Migrate to OS keychain in production.
            </span>
          </p>
        </div>

        <div className="p-6 space-y-6">
          {(['openai', 'anthropic', 'google'] as ModelProvider[]).map(provider => {
            const config = apiKeys[provider];
            const isVisible = showKeys[provider];
            const error = validationErrors[provider];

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

                  <div className="text-xs text-gray-500">
                    {provider === 'openai' && 'Get your API key from platform.openai.com'}
                    {provider === 'anthropic' && 'Get your API key from console.anthropic.com'}
                    {provider === 'google' && 'Get your API key from console.cloud.google.com'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-6 border-t border-gray-200 flex justify-end space-x-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
          >
            Save Keys
          </button>
        </div>
      </div>
    </div>
  );
};
