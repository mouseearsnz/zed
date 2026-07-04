/**
 * Regression tests for the deterministic privacy scrubber rules (src/privacy/defaults.ts,
 * applied via src/privacy/scrubber.ts). There is no test framework wired into this project
 * (package.json's test scripts point at files that no longer exist in this checkout), so this
 * is a small standalone assertion script.
 *
 * Run: node -r esbuild-register src/privacy/scrubber.test.ts
 */

// Minimal browser-API shims so PrivacyStorageManager (which is written for the renderer
// process) can initialise under plain Node.
(globalThis as any).localStorage = {
  store: new Map<string, string>(),
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  },
  setItem(key: string, value: string) {
    this.store.set(key, value);
  },
  removeItem(key: string) {
    this.store.delete(key);
  },
};
(globalThis as any).window = { dispatchEvent: () => {} };

import { privacyScrubber } from './scrubber';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    passed++;
    console.log(`  PASS: ${message}`);
  } else {
    failed++;
    console.error(`  FAIL: ${message}`);
  }
}

/** Builds a string of exactly `len` characters and blows up loudly if the maths is wrong. */
function fixedLength(parts: string[], len: number): string {
  const joined = parts.join('');
  if (joined.length !== len) {
    throw new Error(`Test fixture error: expected length ${len}, got ${joined.length} ("${joined}")`);
  }
  return joined;
}

async function expectApiKeyDetected(label: string, key: string): Promise<void> {
  const text = `Here is the key: ${key} - please keep it secret.`;
  const result = await privacyScrubber.scrub(text);
  const matched = result.spans.some(s => s.type === 'API_KEY' && s.rawMatch === key);
  assert(matched, `${label}: "${key}" detected as API_KEY`);
}

async function expectApiKeyNotDetected(label: string, key: string): Promise<void> {
  const text = `Here is the key: ${key} - please keep it secret.`;
  const result = await privacyScrubber.scrub(text);
  const matched = result.spans.some(s => s.type === 'API_KEY' && s.rawMatch === key);
  assert(!matched, `${label}: "${key}" NOT detected as API_KEY`);
}

async function run(): Promise<void> {
  console.log('=== Google/Gemini API key detection ===');

  // Standard 39-char Google API key: "AIzaSy" + 33 alphanumeric characters.
  const standardKey = fixedLength(['AIzaSy', 'D4kZq8mQwYvNcRt2Xs9eHjLpAoBiFgCdE'], 39);
  await expectApiKeyDetected('standard key', standardKey);

  // Key with multiple hyphens in the body.
  const hyphenKey = fixedLength(['AIzaSy', '1234567890', '-', 'abcdefghij', '-', 'ABCDEFGHIJK'], 39);
  await expectApiKeyDetected('multiple hyphens', hyphenKey);

  // Key with multiple underscores in the body.
  const underscoreKey = fixedLength(['AIzaSy', '1234567890', '_', 'abcdefghij', '_', 'ABCDEFGHIJK'], 39);
  await expectApiKeyDetected('multiple underscores', underscoreKey);

  // Key with both hyphens and underscores in the body.
  const mixedKey = fixedLength(['AIzaSy', 'abcdefg', '-', '1234567h', '_', 'ijklmnop', '-', '2345678'], 39);
  await expectApiKeyDetected('hyphens and underscores', mixedKey);

  // Real-world keys reported as missed: Google/Gemini keys aren't always the
  // full 39 chars, so the rule allows a length range (25-40 after the prefix)
  // rather than an exact 33-char count.
  await expectApiKeyDetected('real-world key (31-char suffix, hyphen+underscore)', 'AIzaSyBpWxfN4_4kP_r2-_abwkAR36EH68VxQ');
  await expectApiKeyDetected('real-world key (31-char suffix, hyphen+underscore) 2', 'AIzaSyXm7-Qr2_pL9UvN5kTa8WcYeFgHjKmPq');
  await expectApiKeyDetected('real-world key (33-char suffix, alnum only)', 'AIzaSyA7mKpQ2XvR9nLd8HtYcW4eFgJbN6uP3sT');

  // Malformed: too short to satisfy the minimum 25-character requirement after the prefix.
  const malformedKey = 'AIzaSy' + 'A'.repeat(10);
  await expectApiKeyNotDetected('malformed (too short)', malformedKey);

  console.log('\n=== Existing secret detection (regression) ===');

  const openAiKey = fixedLength(['sk-', 'A'.repeat(48)], 51);
  await expectApiKeyDetected('OpenAI key', openAiKey);

  const anthropicKey = fixedLength(['sk-ant-api', '03-', 'A'.repeat(30)], 43);
  await expectApiKeyDetected('Anthropic key', anthropicKey);

  const highEntropyToken = 'A'.repeat(40);
  await expectApiKeyDetected('generic high-entropy token', highEntropyToken);

  console.log('\n=== Hugging Face API token detection ===');

  await expectApiKeyDetected('standard token', 'hf_A7kLmN9pQrStUvWxYz1234567890AbCdEfGhIjKlMnOp');
  await expectApiKeyDetected('standard token 2', 'hf_Bx9QwErTyUiOpAsDfGhJkLzXcVbNm1234567890QwErTy');
  await expectApiKeyDetected('with underscores', 'hf_AbCdEf_1234567890_QwErTyUiOpAsDfGhJkLmNo');
  await expectApiKeyDetected('with hyphens', 'hf_AbCdEf-1234567890-QwErTyUiOpAsDfGhJkLmNo');
  await expectApiKeyDetected('with hyphens and underscores', 'hf_AbCdEf-1234_567890-QwEr_TyUiOpAsDfGhJkLmNo');

  await expectApiKeyNotDetected('too short (hf_test)', 'hf_test');
  await expectApiKeyNotDetected('too short (hf_123)', 'hf_123');
  await expectApiKeyNotDetected('too short (hf_short_token)', 'hf_short_token');
  await expectApiKeyNotDetected('invalid character (hf_ABC!)', 'hf_ABC!');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(err => {
  console.error('Test run crashed:', err);
  process.exit(1);
});
