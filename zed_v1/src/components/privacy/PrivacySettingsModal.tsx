import { useState, useEffect, useRef } from 'react';
import { PrivacyStorageManager } from '../../privacy/storage';
import { PrivacySettings, PrivacyCategories, PrivacyCategory } from '../../privacy/types';
import { privacyScrubber } from '../../privacy/scrubber';
import { CustomPhrases } from '../CustomPhrases';

interface PrivacySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
}

interface CategoryConfig {
  key: PrivacyCategory;
  label: string;
  description: string;
  enabled: boolean;
}

export function PrivacySettingsModal({ isOpen, onClose, embedded = false }: PrivacySettingsModalProps) {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [localCategories, setLocalCategories] = useState<PrivacyCategories | null>(null);
  const [smartScrubStatus, setSmartScrubStatus] = useState<'idle' | 'checking' | 'available' | 'unavailable'>('idle');
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      const storage = PrivacyStorageManager.getInstance();
      const currentSettings = storage.getSettings();
      setSettings(currentSettings);
      setLocalCategories(currentSettings.categories);
      // Store current focus element
      previousFocusRef.current = document.activeElement as HTMLElement;

      // Non-blocking availability check so a stale "available" badge never lingers
      // from a previous session if the model/package can no longer be loaded.
      if (currentSettings.smartScrubEnabled) {
        setSmartScrubStatus('checking');
        privacyScrubber.isSmartScrubAvailable().then((available) => {
          setSmartScrubStatus(available ? 'available' : 'unavailable');
        });
      } else {
        setSmartScrubStatus('idle');
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.addEventListener('mousedown', handleClickOutside);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
      document.body.style.overflow = 'unset';
      // Restore focus to previous element
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  const handleGlobalToggle = async () => {
    if (!settings || !localCategories) return;
    
    const storage = PrivacyStorageManager.getInstance();
    const nextEnabledGlobally = !settings.enabledGlobally;
    const updatedCategories = Object.keys(localCategories).reduce((acc, category) => {
      acc[category as PrivacyCategory] = nextEnabledGlobally;
      return acc;
    }, {} as PrivacyCategories);
    const updatedSettings = {
      ...settings,
      enabledGlobally: nextEnabledGlobally,
      categories: updatedCategories
    };
    
    await storage.updateSettings({ enabledGlobally: nextEnabledGlobally, categories: updatedCategories });
    setSettings(updatedSettings);
    setLocalCategories(updatedCategories);
  };

  const handleSmartScrubToggle = async () => {
    if (!settings) return;

    const nextEnabled = !settings.smartScrubEnabled;
    const storage = PrivacyStorageManager.getInstance();
    const updatedSettings = {
      ...settings,
      smartScrubEnabled: nextEnabled
    };

    await storage.updateSettings({ smartScrubEnabled: nextEnabled });
    setSettings(updatedSettings);

    if (nextEnabled) {
      setSmartScrubStatus('checking');
      const available = await privacyScrubber.isSmartScrubAvailable();
      setSmartScrubStatus(available ? 'available' : 'unavailable');
    } else {
      setSmartScrubStatus('idle');
    }
  };

  const handleCategoryToggle = async (category: PrivacyCategory) => {
    console.log('[CATEGORY_TOGGLE] Toggling category:', category, 'from', localCategories?.[category], 'to', !localCategories?.[category]);
    
    if (!settings || !localCategories) return;
    
    const storage = PrivacyStorageManager.getInstance();
    
    const updatedCategories = {
      ...localCategories,
      [category]: !localCategories[category]
    };
    
    console.log('[CATEGORY_TOGGLE] Updated categories:', updatedCategories);
    
    const updatedSettings = {
      ...settings,
      categories: updatedCategories
    };
    
    console.log('[CATEGORY_TOGGLE] Updated settings:', updatedSettings);
    
    await storage.updateSettings({ categories: updatedCategories });
    setSettings(updatedSettings);
    setLocalCategories(updatedCategories);
  };

  const categories: CategoryConfig[] = [
    {
      key: 'name',
      label: 'Names',
      description: 'Personal names (user-defined rules only)',
      enabled: localCategories?.name ?? false
    },
    {
      key: 'email',
      label: 'Email Addresses',
      description: 'Email address detection',
      enabled: localCategories?.email ?? false
    },
    {
      key: 'phone',
      label: 'Phone Numbers',
      description: 'Phone number detection',
      enabled: localCategories?.phone ?? false
    },
    {
      key: 'address',
      label: 'Addresses',
      description: 'Physical addresses (user-defined rules only)',
      enabled: localCategories?.address ?? false
    },
    {
      key: 'hostnames',
      label: 'Hostnames',
      description: 'Internal domains and hostnames',
      enabled: localCategories?.hostnames ?? false
    },
    {
      key: 'filePaths',
      label: 'File Paths',
      description: 'File paths containing usernames',
      enabled: localCategories?.filePaths ?? false
    },
    {
      key: 'usernames',
      label: 'Usernames',
      description: 'Social media handles and usernames',
      enabled: localCategories?.usernames ?? false
    },
    {
      key: 'locations',
      label: 'Locations',
      description: 'GPS coordinates and location data',
      enabled: localCategories?.locations ?? false
    },
    {
      key: 'financial',
      label: 'Financial Information',
      description: 'Credit cards, bank accounts, payment references',
      enabled: localCategories?.financial ?? false
    },
    {
      key: 'governmentIds',
      label: 'Government IDs',
      description: 'Passports, IRD numbers, government identification',
      enabled: localCategories?.governmentIds ?? false
    },
    {
      key: 'network',
      label: 'Network Information',
      description: 'IP addresses, MAC addresses, network identifiers',
      enabled: localCategories?.network ?? false
    },
    {
      key: 'device',
      label: 'Device Information',
      description: 'Device identifiers, serial numbers, hardware info',
      enabled: localCategories?.device ?? false
    },
    {
      key: 'privateKeys',
      label: 'Private Keys',
      description: 'PEM/SSH private keys and cryptographic keys',
      enabled: localCategories?.privateKeys ?? false
    },
    {
      key: 'passwords',
      label: 'Passwords',
      description: 'Password assignments and authentication credentials',
      enabled: localCategories?.passwords ?? false
    },
    {
      key: 'authTokens',
      label: 'Authentication Tokens',
      description: 'Bearer tokens, JWT tokens, API access tokens',
      enabled: localCategories?.authTokens ?? false
    }
  ];

  if (!isOpen || !settings || !localCategories) {
    return null;
  }

  const content = (
    <>
      <div className="border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-gray-900">
            Privacy Settings
          </h2>
          {!embedded && (
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="px-6 py-4 overflow-y-auto" style={{ maxHeight: embedded ? 'none' : '60vh' }}>
        <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div className="flex items-start space-x-3">
            <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0m-7 7h18a2 2 0 002 2v-8a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h8a2 2 0 002 2v8a2 2 0 00-2-2V6a2 2 0 00-2-2H4a2 2 0 00-2-2v-2z" />
              </svg>
            </div>
            <div>
              <h3 className="text-lg font-medium text-blue-900 mb-2">
                Local-Only Privacy Protection
              </h3>
              <p className="text-sm text-blue-800 leading-relaxed">
                Xed scrubs your messages locally before sending them to AI providers. 
                Only sanitized content leaves your device. Enable/disable specific categories below.
              </p>
              <div className="mt-3 text-xs text-blue-700">
                <strong>Guarantee:</strong> No sensitive content is sent to external APIs
              </div>
            </div>
          </div>
        </div>

        <div className="mb-6">
          <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
            <div className="flex items-start space-x-3">
              <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-medium text-green-900 mb-2">
                  Custom Allowlist & Blocklist
                </h3>
                <p className="text-sm text-green-800 leading-relaxed">
                  Add custom phrases that should never be redacted (allowlist) or always be redacted (blocklist).
                  These rules override the default privacy categories.
                </p>
                <div className="mt-3 text-xs text-green-700">
                  <strong>Override:</strong> Custom phrases take precedence over default rules
                </div>
              </div>
            </div>
          </div>

          <CustomPhrases />
        </div>

        <div className="mb-6">
          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200">
            <div>
              <h3 className="text-lg font-medium text-gray-900">
                Master Privacy Control
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                Turn this off to disable all privacy scrubbing
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabledGlobally}
                onChange={handleGlobalToggle}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:after:bg-blue-600 peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"></div>
            </label>
          </div>
        </div>

        <div className="mb-6">
          <div className="p-4 bg-purple-50 rounded-lg border border-purple-200">
            <div className="flex items-center justify-between">
              <div className="pr-4">
                <h3 className="text-lg font-medium text-gray-900 flex items-center gap-2">
                  Smart Scrub
                  <span className="text-xs font-normal bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
                    Enhanced PII Detection
                  </span>
                </h3>
                <p className="text-sm text-gray-600 mt-1">
                  Adds a local, model-based second pass (powered by{' '}
                  <a
                    href="https://github.com/nationaldesignstudio/rampart"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-purple-700"
                  >
                    Rampart
                  </a>
                  ) that looks for contextual PII the rules above can miss, such as names or
                  addresses in unusual phrasing. It runs entirely on this device - nothing is
                  sent anywhere except the sanitised message you approve.
                </p>
                <p className="text-xs text-gray-500 mt-2">
                  Defence-in-depth, not a guarantee: this is a probabilistic model and can still
                  miss things or over-redact. The deterministic rules above always take priority
                  when the two disagree. Always review the preview before sending.
                </p>
                {settings.smartScrubEnabled && smartScrubStatus === 'checking' && (
                  <p className="text-xs text-gray-500 mt-2">Checking local model availability...</p>
                )}
                {settings.smartScrubEnabled && smartScrubStatus === 'unavailable' && (
                  <p className="text-xs text-amber-700 mt-2">
                    Could not load the local Rampart model (offline, blocked, or not installed).
                    Falling back to the deterministic rules only - your message is still scrubbed,
                    just without the enhanced pass.
                  </p>
                )}
                {settings.smartScrubEnabled && smartScrubStatus === 'available' && (
                  <p className="text-xs text-green-700 mt-2">Local model loaded and ready.</p>
                )}
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  checked={settings.smartScrubEnabled}
                  onChange={handleSmartScrubToggle}
                  disabled={!settings.enabledGlobally}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-purple-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:after:bg-purple-600 peer-checked:bg-purple-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all disabled:opacity-50 disabled:cursor-not-allowed"></div>
              </label>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            Scrubbing Categories
          </h3>
          <p className="text-sm text-gray-600 mb-4">
            Toggle individual categories to control what gets scrubbed. Disabled categories will not be applied at all.
          </p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((category) => (
              <div
                key={category.key}
                className="flex items-start space-x-3 p-4 bg-gray-50 rounded-lg border border-gray-200"
              >
                <label className="relative inline-flex items-center cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={category.enabled}
                    onChange={() => handleCategoryToggle(category.key)}
                    disabled={!settings.enabledGlobally}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:after:bg-blue-600 peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"></div>
                </label>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-gray-900">
                    {category.label}
                  </div>
                  <div className="text-sm text-gray-600 mt-1">
                    {category.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {!embedded && (
          <div className="border-t border-gray-200 px-6 py-4 bg-gray-50 -mx-6 -mb-4 mt-6">
            <div className="flex justify-end">
              <button
                onClick={onClose}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                Done
              </button>
            </div>
          </div>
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
      <div ref={modalRef} className="bg-white rounded-lg shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden outline-none" 
           onClick={(e) => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
}
