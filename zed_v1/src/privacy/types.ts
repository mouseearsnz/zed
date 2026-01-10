// Core types for Privacy Scrubber v1

export type ListType = "allow" | "block";
export type MatchType = "ci" | "exact" | "whole_word" | "regex";

export interface CustomPhraseRule {
  id: string;
  listType: ListType;
  name: string;       // CUSTOM, CUSTOM_1...
  phrase: string;
  matchType: MatchType; // default "ci"
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PrivacyType = 
  | 'API_KEY' | 'BEARER_TOKEN' | 'PASSWORD' | 'PRIVATE_KEY' | 'SSH_PRIVATE_KEY' | 'TWO_FA_CODE'
  | 'CREDIT_CARD' | 'BANK_ACCOUNT' | 'IRD_NUMBER' | 'PASSPORT' | 'PAYMENT_REF'
  | 'IP_ADDRESS' | 'MAC_ADDRESS' | 'HOSTNAME' | 'FILE_PATH'
  | 'NAME' | 'EMAIL' | 'PHONE' | 'ID_NUMBER' | 'USERNAME' | 'ADDRESS';

export interface PrivacyRule {
  id: string;
  name: string;
  description: string;
  pattern: string;
  type: PrivacyType; // The specific type this rule detects
  priority: number; // Higher number = higher priority
  enabled: boolean;
  caseInsensitive?: boolean;
  category?: PrivacyCategory;
}

export interface RedactionSpan {
  start: number;
  end: number;
  ruleId: string;
  type: PrivacyType; // The specific type detected
  token: string; // Generated token like [NAME_1], [EMAIL_1], etc.
  rawMatch: string; // The exact text that was matched
  normalizedKey: string; // Normalized value for grouping identical items
  matchedText?: string; // Only included if includeMatchedTextInAudit is enabled
  tier: 1 | 2 | 3 | 4; // Privacy tier for color coding
  label: string; // Human-readable label for UI
}

export interface ScrubberResult {
  original: string;
  sanitised: string;
  spans: RedactionSpan[];
}

export type ScrubResult = {
  text: string;
  redactionsApplied: number;
  breakdown?: Record<string, number>;
};

export interface PrivacySettings {
  enabledGlobally: boolean;
  rulesCount: number;
  enabledRules: string[];
  allowlist: string[];
  categories: PrivacyCategories;
  customPhrases?: CustomPhraseRule[];
}

// Helper: generate default CUSTOM name
export function generateNextCustomName(existing: CustomPhraseRule[], listType: "allow" | "block"): string {
  // Consider only existing item names matching: CUSTOM or CUSTOM_<number>
  const existingNames = existing
    .filter(rule => rule.listType === listType)
    .map(rule => rule.name);
  
  const customNumbers = existingNames
    .filter(name => name.startsWith('CUSTOM_'))
    .map(name => parseInt(name.split('_')[1]))
    .filter(num => !isNaN(num));
  
  const maxNumber = customNumbers.length > 0 ? Math.max(...customNumbers) : 0;
  
  // If CUSTOM unused → return CUSTOM
  if (!existingNames.includes('CUSTOM')) {
    return 'CUSTOM';
  }
  
  // Else return next available suffix (CUSTOM_1, CUSTOM_2, …)
  return `CUSTOM_${maxNumber + 1}`;
}

export interface PrivacyCategories {
  name: boolean;           // Personal names (user-defined rules only)
  email: boolean;          // Email addresses
  phone: boolean;          // Phone numbers
  address: boolean;         // Physical addresses (user-defined rules only)
  apiKeys: boolean;         // API keys and tokens
  authTokens: boolean;      // Bearer tokens, JWT tokens
  passwords: boolean;        // Password assignments
  privateKeys: boolean;      // PEM/SSH private keys
  financial: boolean;       // Credit cards, bank accounts, payment refs
  governmentIds: boolean;    // Passports, IRD numbers, government IDs
  network: boolean;         // IP addresses, MAC addresses
  device: boolean;          // Device identifiers
  hostnames: boolean;       // Internal domains and hostnames
  filePaths: boolean;      // File paths with usernames
  usernames: boolean;       // Social media handles, usernames
  locations: boolean;        // GPS coordinates, what3words
}

export interface PrivacySettings {
  enabledGlobally: boolean;
  previewBeforeSend: boolean;
  allowlist: string[]; // Normalised to lowercase
  includeMatchedTextInAudit: boolean;
  rules: PrivacyRule[];
  categories: PrivacyCategories; // Category-based toggles
}

export interface PrivacyStorage {
  settings: PrivacySettings;
  lastUpdated: Date;
}

export type PrivacyCategory = keyof PrivacyCategories;
