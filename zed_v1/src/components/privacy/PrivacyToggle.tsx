import { useState, useEffect } from 'react';
import { PrivacyStorageManager } from '../../privacy/storage';
import { PrivacySettings } from '../../privacy/types';

interface PrivacyToggleProps {
  onSettingsChange?: (settings: PrivacySettings) => void;
}

export function PrivacyToggle({ onSettingsChange }: PrivacyToggleProps) {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storage = PrivacyStorageManager.getInstance();
    const currentSettings = storage.getSettings();
    setSettings(currentSettings);
    setIsLoading(false);
  }, []);

  const handleToggleGlobal = async () => {
    if (!settings) return;

    const storage = PrivacyStorageManager.getInstance();
    const nextEnabledGlobally = !settings.enabledGlobally;
    const updatedCategories = Object.keys(settings.categories).reduce((acc, category) => {
      acc[category as keyof typeof settings.categories] = nextEnabledGlobally;
      return acc;
    }, {} as typeof settings.categories);
    const updatedSettings = {
      ...settings,
      enabledGlobally: nextEnabledGlobally,
      categories: updatedCategories
    };

    try {
      await storage.updateSettings({ enabledGlobally: nextEnabledGlobally, categories: updatedCategories });
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to update privacy settings:', error);
    }
  };

  const handleTogglePreview = async () => {
    if (!settings) return;

    const storage = PrivacyStorageManager.getInstance();
    const updatedSettings = {
      ...settings,
      previewBeforeSend: !settings.previewBeforeSend
    };

    try {
      await storage.updateSettings({ previewBeforeSend: !settings.previewBeforeSend });
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to update preview setting:', error);
    }
  };

  if (isLoading || !settings) {
    return (
      <div className="flex items-center space-x-2 p-2">
        <div className="animate-pulse bg-gray-200 h-4 w-4 rounded"></div>
        <div className="animate-pulse bg-gray-200 h-4 w-24 rounded"></div>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-2 p-2">
      <div className="flex items-center space-x-2">
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={settings.enabledGlobally}
            onChange={handleToggleGlobal}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
        </label>
        <span className="text-sm font-medium text-gray-700">
          Privacy Scrubber
        </span>
        {settings.enabledGlobally && (
          <span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded">
            Active
          </span>
        )}
      </div>

      {settings.enabledGlobally && (
        <div className="flex items-center space-x-2 ml-13">
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={settings.previewBeforeSend}
              onChange={handleTogglePreview}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
          <span className="text-xs text-gray-600">
            Preview before send
          </span>
        </div>
      )}
    </div>
  );
}
