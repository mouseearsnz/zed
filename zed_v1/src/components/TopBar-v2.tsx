import React, { useState, useEffect } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysManager } from '../services/api-keys-v2';
import { ApiKeysModal } from './ApiKeysModal';
import { PrivacySettingsModal } from './privacy/PrivacySettingsModal';
import { PrivacyStorageManager } from '../privacy/storage';
import { useChatContext } from '../contexts/ChatContext';
import { useModelSelection } from '../hooks/useModelSelection';

export const TopBarV2: React.FC = () => {
  const { currentChat, updateModelProvider } = useChatContext();
  const {
    selectedModel,
    selectModel,
    getAllModels,
    refreshModels,
    isLoadingModels,
  } = useModelSelection();
  
  const [configurationStatus, setConfigurationStatus] = useState<Record<ModelProvider, boolean>>({
    openai: false,
    anthropic: false,
    google: false,
  });
  const [isApiKeysModalOpen, setIsApiKeysModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);

  useEffect(() => {
    // Update configuration status when modal closes
    const updateStatus = () => {
      setConfigurationStatus(ApiKeysManager.getConfigurationStatus());
      // Refresh models when API keys might have changed
      refreshModels();
    };

    updateStatus();

    // Listen for storage changes (in case keys are updated elsewhere)
    const handleStorageChange = () => {
      updateStatus();
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [isApiKeysModalOpen, isPrivacyModalOpen, refreshModels]);

  const allModels = getAllModels();
  const isAnyModelLoading = Object.values(isLoadingModels).some(loading => loading);

  // Debug logging to help diagnose dropdown issues
  console.log('🔍 [TOPBAR] Dropdown state:', {
    allModelsCount: allModels.length,
    isAnyModelLoading,
    isLoadingModels,
    selectedModel: selectedModel?.id,
    hasModels: allModels.length > 0
  });

  const getPrivacyStatus = () => {
    const storage = PrivacyStorageManager.getInstance();
    const settings = storage.getSettings();
    return {
      enabled: settings.enabledGlobally,
      text: settings.enabledGlobally ? 'On' : 'Off'
    };
  };

  const handleModelChange = (modelId: string) => {
    console.log(`🔄 [TOPBAR] Model change requested: "${modelId}"`);
    console.log(`📋 [TOPBAR] Available models count: ${allModels.length} total`);
    
    const model = allModels.find(m => m.id === modelId);
    if (model) {
      selectModel(model);
      updateModelProvider(model.provider, model.id);
      console.log(`✅ [TOPBAR] Model selected: ${model.provider} - "${model.name}"`);
    } else {
      console.log(`❌ [TOPBAR] Model not found: "${modelId}"`);
    }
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

  const getStatusColor = (configured: boolean) => {
    return configured ? 'text-green-600' : 'text-amber-600';
  };

  return (
    <>
      <div className="h-16 bg-white/70 backdrop-blur-sm border-b border-gray-200 flex items-center justify-between px-6">
        <div className="flex items-center space-x-4">
          <h1 className="text-xl font-semibold text-slate-600">Zed</h1>
          <div className="text-sm text-slate-500">v1 MVP</div>
        </div>
        
        <div className="flex items-center space-x-4">
          {/* Model Selector with Status */}
          <div className="flex items-center space-x-2">
            <label className="text-sm text-slate-500">Model:</label>
            <select 
              value={selectedModel?.id || currentChat?.modelName || ''}
              onChange={(e) => handleModelChange(e.target.value)}
              disabled={isAnyModelLoading}
              className="px-3 py-1 text-sm bg-white border border-gray-300 rounded-md text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
            >
              <option value="">
                {isAnyModelLoading ? 'Loading models...' : 'Select Model'}
              </option>
              {allModels.map((model) => (
                <option key={model.id} value={model.id}>
                  {getProviderDisplayName(model.provider)} - {model.name}
                  {model.isDefault && ' (Default)'}
                </option>
              ))}
            </select>
            <span className={`text-sm ${getStatusColor(configurationStatus[currentChat?.modelProvider || 'openai'])}`}>
              {getStatusIcon(configurationStatus[currentChat?.modelProvider || 'openai'])}
            </span>
          </div>
          
          {/* Privacy Toggle */}
          <div className="flex items-center space-x-2">
            <label className="text-sm text-slate-500">Privacy:</label>
            <button 
              onClick={() => setIsPrivacyModalOpen(true)}
              className={`flex items-center space-x-2 px-3 py-1 text-sm rounded-md transition-colors ${
                getPrivacyStatus().enabled 
                  ? 'bg-green-50 border-green-200 text-green-600 hover:bg-green-100' 
                  : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-slate-200'
              }`}
            >
              <div className={`w-3 h-3 rounded-full mr-2 ${
                getPrivacyStatus().enabled ? 'bg-green-500' : 'bg-slate-400'
              }`}></div>
              <span>{getPrivacyStatus().text}</span>
            </button>
          </div>
          
          {/* API Keys Button */}
          <button
            onClick={() => setIsApiKeysModalOpen(true)}
            className="flex items-center space-x-2 px-3 py-1 text-sm bg-blue-50 border border-blue-200 rounded-md text-blue-600 hover:bg-blue-100 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
            <span>API Keys</span>
          </button>
          
          {/* Settings Button */}
          <button className="p-2 text-slate-500 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </div>

      {/* API Keys Modal */}
      <ApiKeysModal 
        isOpen={isApiKeysModalOpen}
        onClose={() => setIsApiKeysModalOpen(false)}
      />
      
      {/* Privacy Settings Modal */}
      <PrivacySettingsModal 
        isOpen={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
      />
    </>
  );
};
