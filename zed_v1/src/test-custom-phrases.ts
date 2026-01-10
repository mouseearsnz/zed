// Test file for custom phrases functionality
import { scrubWithCustomPhrases, CustomPhraseRule } from './privacy/custom-scrubber';

// Test the custom phrase scrubbing
const testCustomPhrases = () => {
  console.log('=== Testing Custom Phrase Scrubbing ===');
  
  // Test data
  const allowRules: CustomPhraseRule[] = [
    { id: 'test-1', listType: 'allow', name: 'CUSTOM', phrase: 'secret password', matchType: 'exact', enabled: true, createdAt: '', updatedAt: '' }
  ];
  
  const blockRules: CustomPhraseRule[] = [
    { id: 'test-2', listType: 'block', name: 'CUSTOM_1', phrase: 'admin', matchType: 'ci', enabled: true, createdAt: '', updatedAt: '' }
  ];
  
  // Test 1: Allowlist should protect "secret password"
  const test1 = 'My secret password is secret password';
  const result1 = scrubWithCustomPhrases(test1, allowRules, blockRules);
  console.log('Test 1 - Allowlist protection:', result1);
  console.log('Expected: "My secret password is __ALLOW_0__"');
  
  // Test 2: Blocklist should redact "admin"
  const test2 = 'The admin user is here';
  const result2 = scrubWithCustomPhrases(test2, allowRules, blockRules);
  console.log('Test 2 - Blocklist redaction:', result2);
  console.log('Expected: "The [CUSTOM_1] user is here"');
  
  // Test 3: Both rules in same text
  const test3 = 'My secret password is secret password and the admin user is here';
  const result3 = scrubWithCustomPhrases(test3, allowRules, blockRules);
  console.log('Test 3 - Both rules:', result3);
  console.log('Expected: "My __ALLOW_0__ is [CUSTOM_1] and the [CUSTOM_1] is here"');
};

// Run test if this file is executed
if (typeof window !== 'undefined') {
  testCustomPhrases();
}
