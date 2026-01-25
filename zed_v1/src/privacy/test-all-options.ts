// Comprehensive Text Tests for Privacy Scrubber Options
// Tests all privacy types beyond the basic email/phone/name requirements

import { PrivacyScrubber } from './scrubber';

// Mock window and localStorage for Node.js
(global as any).window = {};
(global as any).localStorage = {
  length: 0,
  clear: () => {},
  getItem: (key: string) => null,
  key: (index: number) => null,
  removeItem: (key: string) => {},
  setItem: (key: string, value: string) => {}
};

const scrubber = new PrivacyScrubber();

async function runTest(testName: string, input: string, expectedContains?: string[], expectedNotContains?: string[]) {
  console.log(`\n=== ${testName} ===`);
  console.log(`Input: "${input}"`);
  
  try {
    const result = await scrubber.scrub(input);
    console.log(`Output: "${result.sanitised}"`);
    console.log(`Spans: ${result.spans.length} found`);
    
    result.spans.forEach((span, index) => {
      console.log(`  ${index + 1}: ${span.type} "${span.rawMatch}" -> ${span.token}`);
    });
    
    // Check expectations
    if (expectedContains) {
      expectedContains.forEach(expected => {
        const contains = result.sanitised.includes(expected);
        console.log(`  ✅ Contains "${expected}": ${contains}`);
        if (!contains) console.log(`    ❌ FAILED - Expected to contain: ${expected}`);
      });
    }
    
    if (expectedNotContains) {
      expectedNotContains.forEach(notExpected => {
        const contains = result.sanitised.includes(notExpected);
        console.log(`  ✅ Does NOT contain "${notExpected}": ${!contains}`);
        if (contains) console.log(`    ❌ FAILED - Should not contain: ${notExpected}`);
      });
    }
    
  } catch (error) {
    console.log(`  ❌ ERROR: ${error}`);
  }
}

async function runAllTests() {
  console.log('🧪 COMPREHENSIVE PRIVACY SCRUBBER TESTS');
  console.log('=====================================');

  // API Keys
  await runTest(
    'High Entropy API Key',
    'API key: sk-1234567890abcdef1234567890abcdef12345678',
    ['[API_KEY_1]'],
    ['sk-1234567890abcdef1234567890abcdef12345678']
  );

  await runTest(
    'OpenAI API Key',
    'Use key: sk-ANT1234567890abcdef1234567890abcdef12345678',
    ['[API_KEY_1]'],
    ['sk-ANT1234567890abcdef1234567890abcdef12345678']
  );

  await runTest(
    'Anthropic API Key',
    'Key: sk-ant-api03-1234567890abcdef1234567890abcdef12345678',
    ['[API_KEY_1]'],
    ['sk-ant-api03-1234567890abcdef1234567890abcdef12345678']
  );

  // Bearer Tokens
  await runTest(
    'Bearer Token',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
    ['[BEARER_TOKEN_1]'],
    ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9']
  );

  // Passwords
  await runTest(
    'Password Assignment',
    'password = "mySecret123!"',
    ['[PASSWORD_1]'],
    ['mySecret123!']
  );

  await runTest(
    'Password Field',
    'pwd: superSecretPass456',
    ['[PASSWORD_1]'],
    ['superSecretPass456']
  );

  // Private Keys
  await runTest(
    'PEM Private Key',
    '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKB\n',
    ['[PRIVATE_KEY_1]'],
    ['-----BEGIN PRIVATE KEY-----']
  );

  await runTest(
    'SSH Private Key',
    '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW\n',
    ['[SSH_PRIVATE_KEY_1]'],
    ['-----BEGIN OPENSSH PRIVATE KEY-----']
  );

  // 2FA Codes
  await runTest(
    '2FA Code',
    'Your code is: 123456',
    ['[TWO_FA_CODE_1]'],
    ['123456']
  );

  await runTest(
    '2FA Code with spaces',
    'Enter: 123 456',
    ['[TWO_FA_CODE_1]'],
    ['123 456']
  );

  // Credit Cards (if enabled)
  await runTest(
    'Credit Card Number',
    'Card: 4111 1111 1111 1111',
    [], // May not match if financial category disabled
    ['4111 1111 1111 1111']
  );

  // Bank Accounts (if enabled)
  await runTest(
    'NZ Bank Account',
    'Account: 12-3456-7890123-00',
    [], // May not match if financial category disabled
    ['12-3456-7890123-00']
  );

  // Government IDs (if enabled)
  await runTest(
    'IRD Number',
    'IRD: 123456789',
    [], // May not match if governmentIds category disabled
    ['123456789']
  );

  await runTest(
    'Passport Number',
    'Passport: AA1234567',
    [], // May not match if governmentIds category disabled
    ['AA1234567']
  );

  // IP Addresses (if enabled)
  await runTest(
    'IPv4 Address',
    'Server: 192.168.1.1',
    [], // May not match if network category disabled
    ['192.168.1.1']
  );

  await runTest(
    'IPv6 Address',
    'IPv6: 2001:0db8:85a3:0000:0000:8a2e:0370:7334',
    [], // May not match if network category disabled
    ['2001:0db8:85a3:0000:0000:8a2e:0370:7334']
  );

  // MAC Addresses (if enabled)
  await runTest(
    'MAC Address',
    'MAC: 00:1B:44:11:3A:B7',
    [], // May not match if device category disabled
    ['00:1B:44:11:3A:B7']
  );

  // Hostnames (if enabled)
  await runTest(
    'Internal Hostname',
    'Host: server-prod-01.internal',
    [], // May not match if hostnames category disabled
    ['server-prod-01.internal']
  );

  // File Paths with usernames
  await runTest(
    'File Path with Username',
    'Path: /home/johnsmith/documents/secret.txt',
    [], // May not match if filePaths category disabled
    ['johnsmith']
  );

  // Student IDs (if enabled)
  await runTest(
    'Student ID',
    'Student: 12345678',
    [], // May not match if governmentIds category disabled
    ['12345678']
  );

  // Username Handles
  await runTest(
    'Username Handle',
    'User: @johnsmith',
    [], // May not match if usernames category disabled
    ['@johnsmith']
  );

  // Complex combinations
  await runTest(
    'Multiple Types',
    'Contact john.doe@example.com or call 555-123-4567. Use API key sk-1234567890abcdef1234567890abcdef12345678',
    ['[EMAIL_1]', '[PHONE_1]', '[API_KEY_1]'],
    ['john.doe@example.com', '555-123-4567', 'sk-1234567890abcdef1234567890abcdef12345678']
  );

  await runTest(
    'Names with Other Data',
    'Contact Bobby McGee at bobby@company.com. Phone: 555-987-6543',
    ['[NAME_1]', '[EMAIL_1]', '[PHONE_1]'],
    ['Bobby McGee', 'bobby@company.com', '555-987-6543']
  );

  // Edge cases
  await runTest(
    'Overlapping Patterns',
    'Email: test@example.com and name: Test Example',
    ['[EMAIL_1]'], // Should prioritize EMAIL over NAME
    ['test@example.com', 'Test Example']
  );

  await runTest(
    'No Sensitive Data',
    'This is just regular text with no sensitive information.',
    ['This is just regular text with no sensitive information.'],
    []
  );

  console.log('\n🏁 TEST COMPLETE');
  console.log('Note: Some tests may not match if their categories are disabled in settings');
}

runAllTests().catch(console.error);
