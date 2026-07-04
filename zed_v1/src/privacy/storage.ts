import { PrivacySettings, PrivacyStorage as PrivacyStorageType, CustomPhraseRule, PrivacyRule } from './types';
import { DEFAULT_PRIVACY_SETTINGS, PRIVACY_STORAGE_KEY, CUSTOM_PHRASE_STORAGE_KEY } from './defaults';

export class PrivacyStorageManager {
  private static instance: PrivacyStorageManager;
  private settings: PrivacySettings;

  private constructor() {
    this.settings = DEFAULT_PRIVACY_SETTINGS;
    this.load();
  }

  static getInstance(): PrivacyStorageManager {
    if (!PrivacyStorageManager.instance) {
      PrivacyStorageManager.instance = new PrivacyStorageManager();
    }
    return PrivacyStorageManager.instance;
  }

  private load(): void {
    try {
      // Load main privacy settings
      const stored = localStorage.getItem(PRIVACY_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as PrivacyStorageType;
        // Validate and merge with defaults to handle schema changes
        this.settings = {
          ...DEFAULT_PRIVACY_SETTINGS,
          ...parsed.settings,
          // Ensure allowlist is always an array and normalized
          allowlist: Array.isArray(parsed.settings?.allowlist) 
            ? parsed.settings.allowlist.map((entry: string) => entry.toLowerCase().trim())
            : [],
          // Ensure rules is always an array. Merge stored rules with their current
          // defaults (so user overrides like `enabled` survive), then append any
          // built-in rules that didn't exist yet when these settings were first saved -
          // otherwise rules added in later app versions (e.g. google-api-key) would
          // never reach users with pre-existing localStorage settings.
          rules: (() => {
            const storedRules: PrivacyRule[] = Array.isArray(parsed.settings?.rules)
              ? parsed.settings.rules
              : [];
            const merged = storedRules.map((rule: any) => ({
              ...DEFAULT_PRIVACY_SETTINGS.rules.find(r => r.id === rule.id) || rule,
              ...rule
            }));
            const knownIds = new Set(merged.map(r => r.id));
            const newDefaultRules = DEFAULT_PRIVACY_SETTINGS.rules.filter(r => !knownIds.has(r.id));
            return [...merged, ...newDefaultRules];
          })(),
          // Ensure categories is always present
          categories: {
            ...DEFAULT_PRIVACY_SETTINGS.categories,
            ...parsed.settings.categories
          }
        };
      }

      // Load custom phrase rules
      const customStored = localStorage.getItem(CUSTOM_PHRASE_STORAGE_KEY);
      if (customStored) {
        const customParsed = JSON.parse(customStored) as CustomPhraseRule[];
        this.settings.customPhrases = Array.isArray(customParsed) ? customParsed : [];
      } else {
        this.settings.customPhrases = [];
      }
    } catch (error) {
      console.error('Failed to load privacy settings:', error);
      this.settings = DEFAULT_PRIVACY_SETTINGS;
      this.settings.customPhrases = [];
    }
  }

  async save(): Promise<void> {
    try {
      const storageData: PrivacyStorageType = {
        settings: this.settings,
        lastUpdated: new Date()
      };
      localStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(storageData));
      
      // Save custom phrase rules separately
      if (this.settings.customPhrases) {
        localStorage.setItem(CUSTOM_PHRASE_STORAGE_KEY, JSON.stringify(this.settings.customPhrases));
      }
    } catch (error) {
      console.error('Failed to save privacy settings:', error);
      throw new Error('Failed to save privacy settings');
    }
    window.dispatchEvent(new CustomEvent('privacy-settings-changed'));
  }

  getSettings(): PrivacySettings {
    return { ...this.settings };
  }

  async updateSettings(updates: Partial<PrivacySettings>): Promise<void> {
    this.settings = {
      ...this.settings,
      ...updates,
      // Normalize allowlist when updating
      allowlist: updates.allowlist 
        ? updates.allowlist.map(entry => entry.toLowerCase().trim()).filter(entry => entry.length > 0)
        : this.settings.allowlist
    };
    await this.save();
  }

  async addToAllowlist(entry: string): Promise<void> {
    const normalized = entry.toLowerCase().trim();
    if (normalized && !this.settings.allowlist.includes(normalized)) {
      this.settings.allowlist.push(normalized);
      await this.save();
    }
  }

  async removeFromAllowlist(entry: string): Promise<void> {
    const normalized = entry.toLowerCase().trim();
    const index = this.settings.allowlist.indexOf(normalized);
    if (index > -1) {
      this.settings.allowlist.splice(index, 1);
      await this.save();
    }
  }

  async updateRule(ruleId: string, updates: Partial<PrivacyRule>): Promise<void> {
    const ruleIndex = this.settings.rules.findIndex(rule => rule.id === ruleId);
    if (ruleIndex > -1) {
      this.settings.rules[ruleIndex] = {
        ...this.settings.rules[ruleIndex],
        ...updates
      };
      await this.save();
    }
  }

  // Custom phrase management methods
  async addCustomPhrase(rule: Omit<CustomPhraseRule, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
    const now = new Date().toISOString();
    const newRule: CustomPhraseRule = {
      ...rule,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now
    };
    
    this.settings.customPhrases = [...(this.settings.customPhrases || []), newRule];
    await this.save();
  }

  async updateCustomPhrase(id: string, updates: Partial<CustomPhraseRule>): Promise<void> {
    const index = this.settings.customPhrases?.findIndex(rule => rule.id === id);
    if (index !== undefined && index > -1) {
      this.settings.customPhrases![index] = {
        ...this.settings.customPhrases![index],
        ...updates,
        updatedAt: new Date().toISOString()
      };
      await this.save();
    }
  }

  async deleteCustomPhrase(id: string): Promise<void> {
    if (this.settings.customPhrases) {
      this.settings.customPhrases = this.settings.customPhrases.filter(rule => rule.id !== id);
      await this.save();
    }
  }

  getCustomPhrases(): CustomPhraseRule[] {
    return this.settings.customPhrases || [];
  }

  async resetToDefaults(): Promise<void> {
    this.settings = { ...DEFAULT_PRIVACY_SETTINGS };
    await this.save();
  }

  isAllowlisted(text: string): boolean {
    const normalizedText = text.toLowerCase();
    return this.settings.allowlist.some(entry => 
      normalizedText.includes(entry) || entry.includes(normalizedText)
    );
  }
}
