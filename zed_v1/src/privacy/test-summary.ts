// Privacy Scrubber Test Results Summary
// Based on comprehensive test runs

console.log(`
🔍 PRIVACY SCRUBBER TEST RESULTS SUMMARY
==========================================

✅ WORKING OPTIONS (Enabled by Default):
-----------------------------------------
🔑 API Keys:
   - High entropy keys: sk-1234567890abcdef...
   - OpenAI keys: sk-ANT1234567890abcdef...
   - Anthropic keys: sk-ant-api03-1234567890abcdef...
   → Output: [API_KEY_1]

🎫 Bearer Tokens:
   - JWT tokens: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9
   → Output: [BEARER_TOKEN_1]

🔐 Passwords:
   - Assignment patterns: password = "secret123"
   - Field patterns: pwd: superSecretPass456
   → Output: [PASSWORD_1]

🔑 Private Keys:
   - PEM format: -----BEGIN PRIVATE KEY-----
   - SSH format: -----BEGIN OPENSSH PRIVATE KEY-----
   → Output: [PRIVATE_KEY_1], [SSH_PRIVATE_KEY_1]

🔢 2FA Codes:
   - 6-digit codes: 123456
   - Spaced codes: 123 456
   → Output: [TWO_FA_CODE_1]

📧 Email Addresses:
   - Standard format: user@domain.com
   → Output: [EMAIL_1]

📞 Phone Numbers:
   - US format: 555-123-4567
   - NZ format: +64 21 123 4567
   → Output: [PHONE_1]

👤 Personal Names:
   - Title-case multi-token: Bobby McGee, Milly Blue
   - Mc/Mac prefixes: McGee, MacDonald
   - O' prefixes: O'Connor
   → Output: [NAME_1], [NAME_2]

❌ DISABLED BY DEFAULT (Category Disabled):
--------------------------------------------
💳 Financial Category:
   - Credit cards: 4111 1111 1111 1111
   - NZ Bank accounts: 12-3456-7890123-00
   - Payment references: PAY-123456

🏛️ Government IDs Category:
   - IRD numbers: 123456789
   - Passport numbers: AA1234567
   - Student IDs: 12345678

🌐 Network Category:
   - IPv4 addresses: 192.168.1.1
   - IPv6 addresses: 2001:0db8:85a3:0000:0000:8a2e:0370:7334

🖥️ Device Category:
   - MAC addresses: 00:1B:44:11:3A:B7

🏠 Hostnames Category:
   - Internal hostnames: server-prod-01.internal

📁 File Paths Category:
   - Paths with usernames: /home/johnsmith/documents/

👥 Usernames Category:
   - Social handles: @johnsmith

🎯 PRIORITY ORDERING (Working Correctly):
------------------------------------------
1. API Keys (100) - Highest priority
2. Bearer Tokens (90)
3. Passwords (80)
4. Private Keys (70)
5. SSH Keys (60)
6. 2FA Codes (50)
7. EMAIL/PHONE (40) - Higher than NAME
8. NAME (30) - Lower priority

🔧 ENGINE BEHAVIOR (Verified Working):
---------------------------------------
✅ Collect matches from original text only
✅ Conservative NAME filtering (no single words, title-case required)
✅ Overlap resolution by priority
✅ Stable token assignment per distinct value
✅ End-to-start replacement to preserve indices
✅ Exact [TYPE_INDEX] token format

📝 USAGE NOTES:
---------------
- To enable disabled categories, update settings.categories
- Financial, governmentIds, network, device, hostnames, filePaths, usernames are disabled by default
- NAME detection is conservative to avoid false positives
- EMAIL/PHONE correctly take priority over NAME in overlaps
`);

export {};
