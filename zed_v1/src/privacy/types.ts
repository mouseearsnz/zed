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
  color?: string;     // candy palette key, e.g. 'green', 'coral'
  createdAt: string;
  updatedAt: string;
}

export const CANDY_COLORS = [
  { id: 'pink',     label: 'Pink',     bg: '#fce7f3', border: '#fbcfe8', text: '#831843' },
  { id: 'rose',     label: 'Rose',     bg: '#ffe4e6', border: '#fecdd3', text: '#9f1239' },
  { id: 'coral',    label: 'Coral',    bg: '#ffede5', border: '#fca5a5', text: '#c2410c' },
  { id: 'peach',    label: 'Peach',    bg: '#ffedd5', border: '#fed7aa', text: '#9a3412' },
  { id: 'yellow',   label: 'Yellow',   bg: '#fef9c3', border: '#fef08a', text: '#854d0e' },
  { id: 'mint',     label: 'Mint',     bg: '#d1fae5', border: '#a7f3d0', text: '#065f46' },
  { id: 'green',    label: 'Green',    bg: '#dcfce7', border: '#bbf7d0', text: '#166534' },
  { id: 'cyan',     label: 'Cyan',     bg: '#cffafe', border: '#a5f3fc', text: '#155e75' },
  { id: 'sky',      label: 'Sky',      bg: '#e0f2fe', border: '#bae6fd', text: '#075985' },
  { id: 'blue',     label: 'Blue',     bg: '#dbeafe', border: '#bfdbfe', text: '#1e40af' },
  { id: 'lavender', label: 'Lavender', bg: '#ede9fe', border: '#ddd6fe', text: '#6d28d9' },
  { id: 'purple',   label: 'Purple',   bg: '#f3e8ff', border: '#e9d5ff', text: '#7e22ce' },
] as const;

export type CandyColorId = typeof CANDY_COLORS[number]['id'];

export function getCandyColor(id?: string) {
  return CANDY_COLORS.find(c => c.id === id) ?? CANDY_COLORS[0];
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
  customColor?: string; // Candy palette key for custom phrase rules
  source?: 'deterministic' | 'rampart'; // Which pass produced this span; undefined = deterministic
}

export interface ScrubberResult {
  original: string;
  sanitised: string;
  spans: RedactionSpan[];
  // Placeholder -> original value (e.g. "[EMAIL_1]" -> "person@example.com").
  // Local-only: callers must never send this to an AI provider, only use it to
  // locally rehydrate an already-received response for display. See privacy/rehydrate.ts.
  redactionMap: Record<string, string>;
}

export type ScrubResult = {
  text: string;
  redactionsApplied: number;
  breakdown?: Record<string, number>;
};

// Helper: generate default CUSTOM name
export function generateNextCustomName(existing: CustomPhraseRule[], listType: "allow" | "block"): string {
  // Consider only existing item names matching the correct prefix for this listType
  const prefix = listType === 'allow' ? 'ALLOW' : 'CUSTOM';
  
  const existingNames = existing
    .filter(rule => rule.listType === listType)
    .map(rule => rule.name)
    .filter(name => name.startsWith(prefix)); // Only consider names with correct prefix
  
  const customNumbers = existingNames
    .filter(name => name.startsWith(`${prefix}_`))
    .map(name => parseInt(name.split('_')[1]))
    .filter(num => !isNaN(num));
  
  const maxNumber = customNumbers.length > 0 ? Math.max(...customNumbers) : 0;
  
  console.log('[GENERATE_NAME_DEBUG] listType:', listType, 'prefix:', prefix, 'existingNames:', existingNames, 'customNumbers:', customNumbers, 'maxNumber:', maxNumber);
  
  // If prefix unused → return prefix
  if (!existingNames.includes(prefix)) {
    console.log('[GENERATE_NAME_DEBUG] Returning base prefix:', prefix);
    return prefix;
  }
  
  // Else return next available suffix (ALLOW_1, ALLOW_2, … / CUSTOM_1, CUSTOM_2, …)
  const result = `${prefix}_${maxNumber + 1}`;
  console.log('[GENERATE_NAME_DEBUG] Returning numbered name:', result);
  return result;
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
  customPhrases?: CustomPhraseRule[];
  // Optional "Smart Scrub" second pass (Rampart contextual detector). Defence-in-depth
  // on top of the deterministic rules above, off by default - see rampartAdapter.ts.
  smartScrubEnabled: boolean;
  // When true, the chat composer runs the scrubber automatically before sending
  // (Send button and Enter key). When false, the user must press "Scrub" manually
  // before sending if they want the message redacted.
  autoScrubEnabled: boolean;
}

export interface PrivacyStorage {
  settings: PrivacySettings;
  lastUpdated: Date;
}

export type PrivacyCategory = keyof PrivacyCategories;
