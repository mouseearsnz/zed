import { PrivacySettings, PrivacyRule } from './types';

export const CUSTOM_PHRASE_STORAGE_KEY = 'zed_custom_phrase_rules_v1';

// 🔴 Tier 1 — Secrets & Credentials (Highest Priority)
const tier1Rules: PrivacyRule[] = [
  {
    id: 'api-key-high-entropy',
    name: 'API Keys (High Entropy)',
    description: 'Detects high-entropy API keys and tokens',
    pattern: '\\b[A-Za-z0-9+/]{32,}={0,2}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'openai-api-key',
    name: 'OpenAI API Keys',
    description: 'OpenAI API key format',
    pattern: '\\bsk-[A-Za-z0-9]{48}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'anthropic-api-key',
    name: 'Anthropic API Keys',
    description: 'Anthropic API key format',
    pattern: '\\bsk-ant-api[A-Za-z0-9_-]{16,120}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'google-api-key',
    name: 'Google/Gemini API Keys',
    description: 'Google API key format (includes Gemini)',
    pattern: '\\bAIzaSy[A-Za-z0-9_-]{25,40}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'huggingface-api-key',
    name: 'Hugging Face API Tokens',
    description: 'Hugging Face API token format',
    pattern: '\\bhf_[A-Za-z0-9_-]{20,}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'openrouter-api-key',
    name: 'OpenRouter API Keys',
    // OpenRouter keys have a distinctive "sk-or-" prefix, so they can be detected bare
    // (unlike DeepSeek's plain "sk-..." shape, which needs named-context to disambiguate).
    // Listed before deepseek-api-key below so a full-span tie against DeepSeek's bare
    // sk-... fallback (which a "sk-or-..." key also fits) resolves in favour of this
    // more specific rule.
    description: 'OpenRouter API key format (sk-or-...)',
    pattern: '\\bsk-or-[A-Za-z0-9_-]{20,}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'deepseek-api-key',
    name: 'DeepSeek API Keys',
    // Named context (DEEPSEEK_API_KEY=...) is tried first so the redaction is attributed to
    // DeepSeek with confidence. The bare sk-... fallback catches keys with no surrounding name,
    // same as the other bare-key rules in this tier - it's listed after openai/anthropic/google
    // above so a full-span tie (e.g. an Anthropic sk-ant-api... key also fits this bare pattern)
    // resolves in favour of the more specific existing rule rather than DeepSeek.
    description: 'DeepSeek API key format (sk-...), preferring DEEPSEEK_API_KEY=... context',
    pattern: '\\bDEEPSEEK_API_KEY\\s*[:=]\\s*sk-[A-Za-z0-9_-]{20,}\\b|\\bsk-[A-Za-z0-9_-]{20,}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'pinecone-api-key',
    name: 'Pinecone API Keys',
    // pcsk_... has a distinctive enough prefix to detect bare, like the other bare-key rules
    // above. The legacy UUID-style Pinecone key has no distinctive shape of its own - a bare UUID
    // is indistinguishable from countless non-secret identifiers (request IDs, session IDs, etc.),
    // so that half of the pattern only fires next to a recognised Pinecone env var name.
    description: 'Pinecone API key format: bare pcsk_... tokens, or UUID-style keys next to ' +
      'PINECONE_API_KEY / PINECONE_KEY / PINECONE_TOKEN to avoid over-redacting ordinary UUIDs',
    pattern: '\\bpcsk_[A-Za-z0-9_-]{20,}\\b|' +
      '\\b(?:PINECONE_API_KEY|PINECONE_KEY|PINECONE_TOKEN)\\s*[:=]\\s*' +
      '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\b',
    type: 'API_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'apiKeys'
  },
  {
    id: 'bearer-token',
    name: 'Bearer Tokens',
    description: 'Authorization bearer tokens',
    pattern: '\\bBearer\\s+[A-Za-z0-9\\-._~+/]+=*\\b',
    type: 'BEARER_TOKEN',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'authTokens'
  },
  {
    id: 'password-assignment',
    name: 'Password Assignments',
    description: 'Password field assignments',
    pattern: '\\b(?:password|pwd|pass)\\s*[:=]\\s*[^\\s\\\'"]+',
    type: 'PASSWORD',
    priority: 100,
    enabled: true,
    caseInsensitive: true,
    category: 'passwords'
  },
  {
    id: 'private-key-pem',
    name: 'Private Keys (PEM)',
    description: 'PEM format private keys',
    pattern: '-----BEGIN\\s+(?:RSA\\s+)?PRIVATE\\s+KEY-----[\\s\\S]*?-----END\\s+(?:RSA\\s+)?PRIVATE\\s+KEY-----',
    type: 'PRIVATE_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'privateKeys'
  },
  {
    id: 'ssh-private-key',
    name: 'SSH Private Keys',
    description: 'SSH private key format',
    pattern: '-----BEGIN\\s+OPENSSH\\s+PRIVATE\\s+KEY-----[\\s\\S]*?-----END\\s+OPENSSH\\s+PRIVATE\\s+KEY-----',
    type: 'SSH_PRIVATE_KEY',
    priority: 100,
    enabled: true,
    caseInsensitive: false,
    category: 'privateKeys'
  },
  {
    id: 'two-factor-code',
    name: '2FA Backup Codes',
    description: 'Two-factor authentication backup codes',
    pattern: '\\b\\d{4}[\\s-]+\\d{4}[\\s-]+\\d{4}[\\s-]+\\d{4}\\b',
    type: 'TWO_FA_CODE',
    priority: 100,
    enabled: true,
    caseInsensitive: true,
    category: 'authTokens'
  }
];

// 🟠 Tier 2 — Financial & Government Identifiers
const tier2Rules: PrivacyRule[] = [
  {
    id: 'credit-card',
    name: 'Credit Card Numbers',
    description: 'Major credit card numbers',
pattern: '\\b(?:4\\d{3}(?:[ -]?\\d{4}){3}|5[1-5]\\d{2}(?:[ -]?\\d{4}){3}|3[47]\\d{2}[ -]?\\d{6}[ -]?\\d{5}|6(?:011|5\\d{2})(?:[ -]?\\d{4}){3})\\b',
    type: 'CREDIT_CARD',
    priority: 80,
    enabled: true,
    caseInsensitive: false,
    category: 'financial'
  },
  {
    id: 'nz-bank-account',
    name: 'NZ Bank Account Numbers',
    description: 'New Zealand bank account format',
    pattern: '\\b\\d{2,3}-\\d{4}-\\d{7,8}-\\d{2,3}\\b',
    type: 'BANK_ACCOUNT',
    priority: 80,
    enabled: true,
    caseInsensitive: false,
    category: 'financial'
  },
  {
    id: 'ird-number',
    name: 'IRD Numbers',
    description: 'New Zealand IRD tax numbers',
    pattern: '\\b\\d{2,3}-\\d{3}-\\d{3}\\b',
    type: 'IRD_NUMBER',
    priority: 80,
    enabled: true,
    caseInsensitive: false,
    category: 'governmentIds'
  },
  {
    id: 'passport-number',
    name: 'Passport Numbers',
    description: 'Passport number formats',
    pattern: '\\b[A-Za-z]{1,2}\\d{7,9}\\b',
    type: 'PASSPORT',
    priority: 80,
    enabled: true,
    caseInsensitive: false,
    category: 'governmentIds'
  },
  {
    id: 'payment-reference',
    name: 'Payment References',
    description: 'Structured payment reference numbers',
    pattern: '\\b(?:REF|PAY|INV)\\s*[:#]?\\s*\\d{6,}\\b',
    type: 'PAYMENT_REF',
    priority: 80,
    enabled: true,
    caseInsensitive: true,
    category: 'financial'
  }
];

// 🟡 Tier 3 — Network, Device & System Identifiers
const tier3Rules: PrivacyRule[] = [
  {
    id: 'ipv4-address',
    name: 'IPv4 Addresses',
    description: 'IPv4 address format',
    pattern: '\\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\b',
    type: 'IP_ADDRESS',
    priority: 60,
    enabled: true,
    caseInsensitive: false,
    category: 'network'
  },
  {
    id: 'ipv6-address',
    name: 'IPv6 Addresses',
    description: 'IPv6 address format',
    pattern: '\\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,5}(?::[0-9a-fA-F]{1,4}){1,2}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,4}(?::[0-9a-fA-F]{1,4}){1,3}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,3}(?::[0-9a-fA-F]{1,4}){1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,2}(?::[0-9a-fA-F]{1,4}){1,5}\\b|\\b[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,6}\\b|\\b::(?::[0-9a-fA-F]{1,4}){1,7}\\b|\\b::[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){0,6}\\b|\\b::[0-9a-fA-F]{1,4}\\b|(?<![0-9A-Fa-f:])::1(?![0-9A-Fa-f:])|(?<![0-9A-Fa-f:])::(?![0-9A-Fa-f:])',
    type: 'IP_ADDRESS',
    priority: 60,
    enabled: true,
    caseInsensitive: false,
    category: 'network'
  },
  {
    id: 'mac-address',
    name: 'MAC Addresses',
    description: 'MAC address format',
    pattern: '\\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\\b',
    type: 'MAC_ADDRESS',
    priority: 60,
    enabled: true,
    caseInsensitive: false,
    category: 'device'
  },
  {
    id: 'internal-hostname',
    name: 'Internal Hostnames',
    description: 'Internal network hostnames',
    pattern: '\\b[a-zA-Z0-9-]+(?:\\.(?:internal|corp|ac\\.nz|govt\\.nz|local|lan))\\b',
    type: 'HOSTNAME',
    priority: 60,
    enabled: true,
    caseInsensitive: true,
    category: 'hostnames'
  },
  {
    id: 'file-path-username',
    name: 'File Paths with Usernames',
    description: 'File paths containing usernames',
    pattern: '(?:/home/[^/\\s]+|C:\\\\Users\\\\[^\\\\\\s]+)(?:/|\\\\)[^\\s]*',
    type: 'FILE_PATH',
    priority: 60,
    enabled: true,
    caseInsensitive: false,
    category: 'filePaths'
  }
];

// 🟢 Tier 4 — Contact & Identity Information
const tier4Rules: PrivacyRule[] = [
  {
    id: 'street-address-nz-basic',
    name: 'Street Addresses (Basic)',
    description: 'Common street address formats',
    pattern: '\\b\\d{1,5}[A-Za-z]?(?:-\\d{1,5}[A-Za-z]?)?\\s+(?:[A-Z][a-z]+(?:\\s[A-Z][a-z]+){0,3})\\s+(?:St|Street|Rd|Road|Ave|Avenue|Dr|Drive|Ln|Lane|Ct|Court|Pl|Place|Cres|Crescent|Tce|Terrace|Way|Close|Hwy|Highway)\\b',
    type: 'ADDRESS',
    priority: 50,
    enabled: true,
    caseInsensitive: true,
    category: 'address'
  },
  {
    id: 'personal-name',
    name: 'Personal Names',
    description: 'Conservative personal name patterns (first name + last name)',
    pattern: '\\b(?:[A-Z][a-z]+|Mc[A-Z][a-z]+|Mac[A-Z][a-z]+|O[\\\'\\u2019][A-Z][a-z]+|[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?)\\s+(?!St\\b|Street\\b|Rd\\b|Road\\b|Ave\\b|Avenue\\b|Dr\\b|Drive\\b|Ln\\b|Lane\\b|Ct\\b|Court\\b|Pl\\b|Place\\b|Cres\\b|Crescent\\b|Tce\\b|Terrace\\b|Way\\b|Close\\b|Hwy\\b|Highway\\b)[A-Z][a-z]+(?:[\\\'\\-][A-Z][a-z]+)?\\b',
    type: 'NAME',
    priority: 30,
    enabled: true,
    caseInsensitive: false,  // Must be case-sensitive to avoid matching lowercase words
    category: 'name'
  },
  {
    id: 'email-address',
    name: 'Email Addresses',
    description: 'Email address format',
    pattern: '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b',
    type: 'EMAIL',
    priority: 40,
    enabled: true,
    caseInsensitive: true,
    category: 'email'
  },
  {
    id: 'nz-phone-number',
    name: 'NZ Phone Numbers',
    description: 'New Zealand phone number formats',
pattern: '(?<!\\w)(?:\\+64\\s*[2-9]\\d\\s*\\d{3,4}\\s*\\d{3,4}|(?:\\+64\\s*|0)(?:[2-9]\\d{1,3})?[ -]?\\d{3,4}[ -]?\\d{3,4})(?!\\w)',
    type: 'PHONE',
    priority: 40,
    enabled: true,
    caseInsensitive: false,
    category: 'phone'
  },
  {
    id: 'us-phone-number',
    name: 'US Phone Numbers',
    description: 'US phone number formats',
    pattern: '\\b(?:\\+1\\s*)?(?:\\(?\\d{3}\\)?[ -]?|\\d{3}[ -]?)\\d{3}[ -]?\\d{4}\\b',
    type: 'PHONE',
    priority: 40,
    enabled: true,
    caseInsensitive: false,
    category: 'phone'
  },
  {
    id: 'student-id',
    name: 'Student/Staff ID Numbers',
    description: 'Student or staff ID formats',
    pattern: '\\b(?:STUDENT|STAFF|ID)\\s*[:#]?\\s*[A-Za-z0-9]{4,12}\\b',
    type: 'ID_NUMBER',
    priority: 40,
    enabled: true,
    caseInsensitive: true,
    category: 'governmentIds'
  },
  {
    id: 'username-handle',
    name: 'Usernames/Handles',
    description: 'Common username patterns',
    pattern: '(?<!\\w)@[A-Za-z0-9_]{3,20}\\b',
    type: 'USERNAME',
    priority: 40,
    enabled: true,
    caseInsensitive: false,
    category: 'usernames'
  }
];

// Combine all rules with proper priority ordering
const allRules = [...tier1Rules, ...tier2Rules, ...tier3Rules, ...tier4Rules];

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  enabledGlobally: true,
  previewBeforeSend: true,
  allowlist: [],
  includeMatchedTextInAudit: false,
  // Off by default: Rampart is an optional, separately-installed model-based
  // detector. Users opt in explicitly via Privacy Settings.
  smartScrubEnabled: false,
  // On by default so Send redacts sensitive text unless the user opts out.
  autoScrubEnabled: true,
  rules: allRules,
  categories: {
    name: true,            // Personal names (user-defined rules only)
    email: true,          // Email addresses
    phone: true,          // Phone numbers
    address: true,         // Physical addresses (user-defined rules only)
    apiKeys: true,         // API keys and tokens
    authTokens: true,      // Bearer tokens, JWT tokens
    passwords: true,        // Password assignments
    privateKeys: true,      // PEM/SSH private keys
    financial: false,       // Credit cards, bank accounts, payment refs
    governmentIds: false,    // Passports, IRD numbers, government IDs
    network: false,         // IP addresses, MAC addresses
    device: false,          // Device identifiers
    hostnames: false,       // Internal domains and hostnames
    filePaths: false,      // File paths with usernames
    usernames: true,       // Social media handles, usernames
    locations: false,        // GPS coordinates, what3words
  }
};

export const PRIVACY_STORAGE_KEY = 'zed_privacy_settings';
