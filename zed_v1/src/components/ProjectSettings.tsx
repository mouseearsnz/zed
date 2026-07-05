import React, { useState, useEffect } from 'react';
import { Project, ProjectSettings as ProjectSettingsType, ModelProvider } from '../types';
import { useModelSelection } from '../hooks/useModelSelection';
import { useApiKeys } from '../hooks/useApiKeys';

interface ProjectSettingsProps {
  project: Project | null;
  onUpdateSettings: (projectId: string, settings: Partial<ProjectSettingsType>) => Promise<void>;
  onRenameProject: (projectId: string, name: string) => Promise<void>;
  onClose: () => void;
  isOpen: boolean;
}

const MODEL_PROVIDERS: { value: ModelProvider; label: string }[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'google', label: 'Google' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openrouter', label: 'OpenRouter' },
];

const CHAT_MODES = [
  { value: 'chat', label: 'Chat' },
  { value: 'agent', label: 'Agent' },
];

const VECTOR_SEARCH_MODES = [
  { value: 'cosine', label: 'Cosine Similarity' },
  { value: 'l2', label: 'L2 Distance' },
  { value: 'inner_product', label: 'Inner Product' },
];

export const ProjectSettings: React.FC<ProjectSettingsProps> = ({
  project,
  onUpdateSettings,
  onRenameProject,
  onClose,
  isOpen,
}) => {
  const [settings, setSettings] = useState<ProjectSettingsType>({
    rag_enabled: false,
  });
  const [projectName, setProjectName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [hasNameChange, setHasNameChange] = useState(false);
  
  // Use dynamic model fetching
  const { apiKeys } = useApiKeys();
  const { getModelsForProvider, isLoadingModels } = useModelSelection(apiKeys);

  useEffect(() => {
    if (project) {
      setSettings({
        chat_provider: project.chat_provider,
        chat_model: project.chat_model,
        chat_temperature: project.chat_temperature,
        system_prompt: project.system_prompt,
        chat_mode: project.chat_mode,
        rag_enabled: project.rag_enabled,
        similarity_threshold: project.similarity_threshold,
        top_n: project.top_n,
        vector_search_mode: project.vector_search_mode,
      });
      setProjectName(project.name);
      setHasChanges(false);
      setHasNameChange(false);
    }
  }, [project]);

  const handleSettingChange = (key: keyof ProjectSettingsType, value: any) => {
    setSettings((prev: ProjectSettingsType) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    if (!project) return;

    console.log('💾 [RAG] Saving project settings...', settings);
    console.log('💾 [RAG] RAG enabled in settings:', settings.rag_enabled);

    try {
      setIsSaving(true);
      
      if (hasNameChange && projectName.trim() !== project.name) {
        await onRenameProject(project.id, projectName.trim());
        console.log('✅ Project name updated successfully');
      }
      
      if (hasChanges) {
        await onUpdateSettings(project.id, settings);
        console.log('✅ [RAG] Project settings saved successfully');
      }
      
      setHasChanges(false);
      setHasNameChange(false);
    } catch (error) {
      console.error('❌ Failed to update project:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const getAvailableModels = () => {
    if (!settings.chat_provider) return [];
    return getModelsForProvider(settings.chat_provider as ModelProvider);
  };

  if (!isOpen || !project) {
    return null;
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">
              Project Settings: {project.name}
            </h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Project Name */}
          <div>
            <h3 className="text-md font-medium text-gray-900 mb-4">Project Information</h3>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Project Name
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value);
                  setHasNameChange(true);
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder="Enter project name..."
              />
            </div>
          </div>

          {/* Chat Settings */}
          <div>
            <h3 className="text-md font-medium text-gray-900 mb-4">Chat Settings</h3>
            
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Chat Provider
                  </label>
                  <select
                    value={settings.chat_provider || ''}
                    onChange={(e) => handleSettingChange('chat_provider', e.target.value || undefined)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="">Select provider...</option>
                    {MODEL_PROVIDERS.map(provider => (
                      <option key={provider.value} value={provider.value}>
                        {provider.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Model
                  </label>
                  <select
                    value={settings.chat_model || ''}
                    onChange={(e) => handleSettingChange('chat_model', e.target.value || undefined)}
                    disabled={!settings.chat_provider || isLoadingModels[settings.chat_provider as ModelProvider]}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100"
                  >
                    <option value="">
                      {isLoadingModels[settings.chat_provider as ModelProvider] 
                        ? 'Loading models...' 
                        : 'Select model...'
                      }
                    </option>
                    {getAvailableModels().map(model => (
                      <option key={model.id} value={model.id}>
                        {model.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Temperature
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="2"
                    step="0.1"
                    value={settings.chat_temperature ?? 0.7}
                    onChange={(e) => handleSettingChange('chat_temperature', parseFloat(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Chat Mode
                  </label>
                  <select
                    value={settings.chat_mode || 'chat'}
                    onChange={(e) => handleSettingChange('chat_mode', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {CHAT_MODES.map(mode => (
                      <option key={mode.value} value={mode.value}>
                        {mode.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  System Prompt
                </label>
                <textarea
                  value={settings.system_prompt || ''}
                  onChange={(e) => handleSettingChange('system_prompt', e.target.value)}
                  rows={4}
                  placeholder="Enter system prompt..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* RAG Settings */}
          <div>
            <h3 className="text-md font-medium text-gray-900 mb-4">RAG Settings</h3>
            
            <div className="space-y-4">
              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="rag_enabled"
                  checked={settings.rag_enabled}
                  onChange={(e) => {
                  console.log('⚙️ [RAG] RAG setting changed:', e.target.checked);
                  handleSettingChange('rag_enabled', e.target.checked);
                }}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                />
                <label htmlFor="rag_enabled" className="ml-2 block text-sm text-gray-900">
                  Enable RAG (Retrieval-Augmented Generation)
                </label>
              </div>

              {settings.rag_enabled && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Similarity Threshold
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="1"
                        step="0.1"
                        value={settings.similarity_threshold ?? 0.7}
                        onChange={(e) => handleSettingChange('similarity_threshold', parseFloat(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Top N Results
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={settings.top_n ?? 5}
                        onChange={(e) => handleSettingChange('top_n', parseInt(e.target.value))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Vector Search Mode
                    </label>
                    <select
                      value={settings.vector_search_mode || 'cosine'}
                      onChange={(e) => handleSettingChange('vector_search_mode', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      {VECTOR_SEARCH_MODES.map(mode => (
                        <option key={mode.value} value={mode.value}>
                          {mode.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-500">
              {(hasChanges || hasNameChange) ? 'You have unsaved changes' : 'All changes saved'}
            </div>
            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={(!hasChanges && !hasNameChange) || isSaving}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
