import { useState, useEffect } from 'react';
import { PrivacyStorageManager } from '../../privacy/storage';
import { PrivacyRule, PrivacySettings } from '../../privacy/types';

interface PrivacyRulesEditorProps {
  onSettingsChange?: (settings: PrivacySettings) => void;
}

export function PrivacyRulesEditor({ onSettingsChange }: PrivacyRulesEditorProps) {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedRule, setExpandedRule] = useState<string | null>(null);

  useEffect(() => {
    const storage = PrivacyStorageManager.getInstance();
    const currentSettings = storage.getSettings();
    setSettings(currentSettings);
    setIsLoading(false);
  }, []);

  const handleToggleRule = async (ruleId: string) => {
    if (!settings) return;

    const storage = PrivacyStorageManager.getInstance();
    const updatedRules = settings.rules.map(rule =>
      rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule
    );

    const updatedSettings = { ...settings, rules: updatedRules };

    try {
      await storage.updateSettings({ rules: updatedRules });
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to update rule:', error);
    }
  };

  const handleRuleChange = async (ruleId: string, updates: Partial<PrivacyRule>) => {
    if (!settings) return;

    const storage = PrivacyStorageManager.getInstance();
    const updatedRules = settings.rules.map(rule =>
      rule.id === ruleId ? { ...rule, ...updates } : rule
    );

    const updatedSettings = { ...settings, rules: updatedRules };

    try {
      await storage.updateSettings({ rules: updatedRules });
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
    } catch (error) {
      console.error('Failed to update rule:', error);
    }
  };

  const getPriorityColor = (priority: number) => {
    if (priority >= 100) return 'text-red-600 bg-red-50'; // Tier 1
    if (priority >= 80) return 'text-orange-600 bg-orange-50'; // Tier 2
    if (priority >= 60) return 'text-yellow-600 bg-yellow-50'; // Tier 3
    return 'text-green-600 bg-green-50'; // Tier 4
  };

  const getPriorityLabel = (priority: number) => {
    if (priority >= 100) return '🔴 Tier 1 - Secrets';
    if (priority >= 80) return '🟠 Tier 2 - Financial';
    if (priority >= 60) return '🟡 Tier 3 - Network';
    return '🟢 Tier 4 - Contact';
  };

  if (isLoading || !settings) {
    return (
      <div className="p-4">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/4"></div>
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-12 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      <h3 className="text-lg font-semibold mb-4">Privacy Rules</h3>
      
      <div className="space-y-2">
        {settings.rules.map((rule) => (
          <div
            key={rule.id}
            className="border rounded-lg p-3 bg-white shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3 flex-1">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule.id)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
                
                <div className="flex-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-medium text-sm">{rule.name}</span>
                    <span className={`text-xs px-2 py-1 rounded ${getPriorityColor(rule.priority)}`}>
                      {getPriorityLabel(rule.priority)}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mt-1">{rule.description}</p>
                </div>
              </div>

              <button
                onClick={() => setExpandedRule(expandedRule === rule.id ? null : rule.id)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <svg
                  className={`w-4 h-4 transform transition-transform ${expandedRule === rule.id ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>

            {expandedRule === rule.id && (
              <div className="mt-3 pt-3 border-t space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Pattern (Regex)
                  </label>
                  <input
                    type="text"
                    value={rule.pattern}
                    onChange={(e) => handleRuleChange(rule.id, { pattern: e.target.value })}
                    className="w-full px-2 py-1 text-xs border rounded font-mono"
                    disabled={!rule.enabled}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Replacement Text
                  </label>
                  <input
                    type="text"
                    value={rule.replacement}
                    onChange={(e) => handleRuleChange(rule.id, { replacement: e.target.value })}
                    className="w-full px-2 py-1 text-xs border rounded"
                    disabled={!rule.enabled}
                  />
                </div>

                <div className="flex items-center space-x-4">
                  <label className="flex items-center space-x-1">
                    <input
                      type="checkbox"
                      checked={rule.caseInsensitive || false}
                      onChange={(e) => handleRuleChange(rule.id, { caseInsensitive: e.target.checked })}
                      className="rounded"
                      disabled={!rule.enabled}
                    />
                    <span className="text-xs text-gray-700">Case Insensitive</span>
                  </label>

                  <div className="text-xs text-gray-500">
                    Priority: {rule.priority}
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
