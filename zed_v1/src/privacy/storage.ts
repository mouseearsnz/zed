import { PrivacySettings, PrivacyStorage as PrivacyStorageType } from './types';
import { DEFAULT_PRIVACY_SETTINGS, PRIVACY_STORAGE_KEY } from './defaults';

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
          // Ensure rules is always an array
          rules: Array.isArray(parsed.settings?.rules) 
            ? parsed.settings.rules.map((rule: any) => ({
                ...DEFAULT_PRIVACY_SETTINGS.rules.find(r => r.id === rule.id) || rule,
                ...rule
              }))
            : DEFAULT_PRIVACY_SETTINGS.rules,
          // Ensure categories is always present
          categories: {
            ...DEFAULT_PRIVACY_SETTINGS.categories,
            ...parsed.settings.categories
          }
        };
      }
    } catch (error) {
      console.error('Failed to load privacy settings:', error);
      this.settings = DEFAULT_PRIVACY_SETTINGS;
    }
  }

  async save(): Promise<void> {
    try {
      const storageData: PrivacyStorageType = {
        settings: this.settings,
        lastUpdated: new Date()
      };
      localStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(storageData));
      
      // Dispatch custom event for React hooks to listen to
      window.dispatchEvent(new CustomEvent('privacy-settings-changed'));
    } catch (error) {
      console.error('Failed to save privacy settings:', error);
      throw new Error('Failed to save privacy settings');
    }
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

  async updateRule(ruleId: string, updates: Partial<import('./types').PrivacyRule>): Promise<void> {
    const ruleIndex = this.settings.rules.findIndex(rule => rule.id === ruleId);
    if (ruleIndex > -1) {
      this.settings.rules[ruleIndex] = {
        ...this.settings.rules[ruleIndex],
        ...updates
      };
      await this.save();
    }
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
