import { useState, useEffect } from 'react';
import { PrivacyStorageManager } from '../../privacy/storage';
import { PrivacySettings } from '../../privacy/types';

interface PrivacyAllowlistEditorProps {
  onSettingsChange?: (settings: PrivacySettings) => void;
}

export function PrivacyAllowlistEditor({ onSettingsChange }: PrivacyAllowlistEditorProps) {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [newEntry, setNewEntry] = useState('');

  useEffect(() => {
    const storage = PrivacyStorageManager.getInstance();
    const currentSettings = storage.getSettings();
    setSettings(currentSettings);
    setIsLoading(false);
  }, []);

  const handleAddEntry = async () => {
    if (!settings || !newEntry.trim()) return;

    const storage = PrivacyStorageManager.getInstance();
    const normalizedEntry = newEntry.toLowerCase().trim();

    if (settings.allowlist.includes(normalizedEntry)) {
      return; // Already exists
    }

    const updatedAllowlist = [...settings.allowlist, normalizedEntry];
    const updatedSettings = { ...settings, allowlist: updatedAllowlist };

    try {
      await storage.updateSettings({ allowlist: updatedAllowlist });
      setSettings(updatedSettings);
      setNewEntry('');
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to add allowlist entry:', error);
    }
  };

  const handleRemoveEntry = async (entryToRemove: string) => {
    if (!settings) return;

    const storage = PrivacyStorageManager.getInstance();
    const updatedAllowlist = settings.allowlist.filter(entry => entry !== entryToRemove);
    const updatedSettings = { ...settings, allowlist: updatedAllowlist };

    try {
      await storage.updateSettings({ allowlist: updatedAllowlist });
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to remove allowlist entry:', error);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddEntry();
    }
  };

  if (isLoading || !settings) {
    return (
      <div className="p-4">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-8 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      <h3 className="text-lg font-semibold mb-4">Allowlist (Whitelist)</h3>
      
      <div className="mb-4">
        <p className="text-sm text-gray-600 mb-3">
          Add entries that should never be redacted. All entries are case-insensitive and normalized to lowercase.
        </p>
        
        <div className="flex space-x-2">
          <input
            type="text"
            value={newEntry}
            onChange={(e) => setNewEntry(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Enter text to allowlist (e.g., 'john@example.com', 'my-api-key')"
            className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <button
            onClick={handleAddEntry}
            disabled={!newEntry.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
          >
            Add
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {settings.allowlist.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <svg
              className="mx-auto h-12 w-12 text-gray-400 mb-2"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p className="text-sm">No allowlist entries yet</p>
            <p className="text-xs mt-1">Add entries above to prevent them from being redacted</p>
          </div>
        ) : (
          settings.allowlist.map((entry, index) => (
            <div
              key={index}
              className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200"
            >
              <div className="flex items-center space-x-3">
                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                <span className="text-sm font-mono text-gray-700">{entry}</span>
              </div>
              
              <button
                onClick={() => handleRemoveEntry(entry)}
                className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                title="Remove from allowlist"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          ))
        )}
      </div>

      {settings.allowlist.length > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            <strong>Note:</strong> Allowlist entries are checked case-insensitively. 
            If any allowlist entry is found within matched text, no redaction will occur.
          </p>
        </div>
      )}
    </div>
  );
}
