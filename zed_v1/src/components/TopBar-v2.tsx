import React, { useState, useEffect, useMemo } from 'react';
import { ModelProvider } from '../types';
import { ApiKeysModal } from './ApiKeysModal';
import { PrivacySettingsModal } from './privacy/PrivacySettingsModal';
import { PrivacyStorageManager } from '../privacy/storage';
import { useChatContext } from '../contexts/ChatContext';
import { useApiKeys } from '../hooks/useApiKeys';
import { useModelSelection } from '../hooks/useModelSelection';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';
import { useAuth } from '../contexts/AuthContext';
import logo from '../assets/logo.png';

export const TopBarV2: React.FC = () => {
  const { currentChat } = useChatContext();
  const { currentProject } = useProjectStorageContext();
  const { user, signOut } = useAuth();
  const { apiKeys, configurationStatus } = useApiKeys();
  const {
    selectedModel,
    selectModel,
    getAllModels,
    refreshModels,
    isLoadingModels,
  } = useModelSelection(apiKeys);
  
  const [isApiKeysModalOpen, setIsApiKeysModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  useEffect(() => {
    // Refresh models when API keys modal closes
    refreshModels();
  }, [isApiKeysModalOpen, refreshModels]);

  const allModels = useMemo(() => getAllModels(), [getAllModels]);
  const isAnyModelLoading = Object.values(isLoadingModels).some(loading => loading);
  const configuredProviders = Object.entries(configurationStatus).filter(([_, configured]) => configured).length;

  // Debug logging to help diagnose dropdown issues
  console.log('🔍 [TOPBAR] Dropdown state:', {
    allModelsCount: allModels.length,
    isAnyModelLoading,
    isLoadingModels,
    selectedModel: selectedModel?.id,
    hasModels: allModels.length > 0,
    configuredProviders,
    availableModels: allModels.map(m => ({ id: m.id, provider: m.provider, name: m.name.substring(0, 30) }))
  });

  // Sort models by provider and then by name for better organization
  const sortedModels = useMemo(() => {
    return allModels.sort((a, b) => {
      // First sort by provider (openai > anthropic > google > deepseek > openrouter)
      const providerOrder = { 'openai': 0, 'anthropic': 1, 'google': 2, 'deepseek': 3, 'openrouter': 4 };
      const providerDiff = providerOrder[a.provider] - providerOrder[b.provider];
      if (providerDiff !== 0) return providerDiff;
      
      // Then sort by name (but put defaults first)
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      
      return a.name.localeCompare(b.name);
    });
  }, [allModels]);

  // Get the effective model - prioritize project settings, then current chat, then selected model
  const effectiveModel = useMemo(() => {
    // If we have a current project with model settings, use those
    if (currentProject?.chat_provider && currentProject?.chat_model) {
      const projectModel = sortedModels.find(m => 
        m.provider === currentProject.chat_provider && m.id === currentProject.chat_model
      );
      if (projectModel) {
        return projectModel;
      }
    }
    
    // Otherwise fall back to current chat or selected model
    return selectedModel;
  }, [currentProject, selectedModel, sortedModels]);

  // Sync model selection with project settings
  useEffect(() => {
    if (currentProject?.chat_provider && currentProject?.chat_model) {
      const projectModel = sortedModels.find(m => 
        m.provider === currentProject.chat_provider && m.id === currentProject.chat_model
      );
      if (projectModel && (!selectedModel || selectedModel.id !== projectModel.id)) {
        selectModel(projectModel);
      }
    }
  }, [currentProject, sortedModels, selectedModel, selectModel]);

  const getPrivacyStatus = () => {
    const storage = PrivacyStorageManager.getInstance();
    const settings = storage.getSettings();
    return {
      enabled: settings.enabledGlobally,
      text: settings.enabledGlobally ? 'On' : 'Off'
    };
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

  const getStatusColor = (configured: boolean) => {
    return configured ? 'text-green-600' : 'text-amber-600';
  };

  return (
    <>
      <div className="h-16 bg-white/70 backdrop-blur-sm border-b border-gray-200 flex items-center justify-between px-6">
        <div className="flex items-center space-x-4">
          <img src={logo} alt="Xed Logo" className="h-8 w-8" />
          <h1 className="text-xl font-semibold text-slate-600">Xed</h1>
        </div>
        
        <div className="flex items-center space-x-4">
          {/* Model Display */}
          <div className="flex items-center space-x-2">
            <label className="text-sm text-slate-500">Model:</label>
            <div className="px-3 py-1 text-sm bg-white border border-gray-300 rounded-md text-slate-600 min-w-64">
              {effectiveModel ? (
                <span>
                  {getProviderDisplayName(effectiveModel.provider)} - {effectiveModel.name}
                  {effectiveModel.isDefault && ' (Default)'}
                </span>
              ) : (
                <span className="text-gray-400">
                  {isAnyModelLoading 
                    ? 'Loading models...' 
                    : configuredProviders === 0 
                      ? 'Configure API keys first'
                      : 'No model selected'
                  }
                </span>
              )}
            </div>
            <span className={`text-sm ${getStatusColor(configurationStatus[effectiveModel?.provider || currentChat?.modelProvider || 'openai'])}`}>
              {getStatusIcon(configurationStatus[effectiveModel?.provider || currentChat?.modelProvider || 'openai'])}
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
          <button
            onClick={() => setIsSettingsModalOpen(true)}
            className="p-2 text-slate-500 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
            title="Settings"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>

          {/* User / Sign Out */}
          {user && (
            <div className="flex items-center space-x-2 pl-2 border-l border-gray-200">
              <span className="text-xs text-slate-400 truncate max-w-[120px]" title={user.email}>
                {user.email}
              </span>
              <button
                onClick={() => signOut()}
                className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                title="Sign out"
              >
                Sign out
              </button>
            </div>
          )}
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

      {isSettingsModalOpen && (
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[9999]"
          onClick={(e) => e.target === e.currentTarget && setIsSettingsModalOpen(false)}
          onKeyDown={(e) => e.key === 'Escape' && setIsSettingsModalOpen(false)}
        >
          <div
            className="bg-slate-50 rounded-lg shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-y-auto mx-4 outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-white rounded-t-lg">
              <div>
                <h2 className="text-xl font-semibold text-gray-900">Settings</h2>
                <p className="text-sm text-gray-600 mt-1">Privacy controls and provider configuration in one place.</p>
              </div>
              <button
                onClick={() => setIsSettingsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-6 space-y-6">
              <PrivacySettingsModal
                isOpen={isSettingsModalOpen}
                onClose={() => setIsSettingsModalOpen(false)}
                embedded={true}
              />

              <ApiKeysModal
                isOpen={isSettingsModalOpen}
                onClose={() => setIsSettingsModalOpen(false)}
                embedded={true}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
