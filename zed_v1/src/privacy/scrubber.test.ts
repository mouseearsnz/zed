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

async function expectApiKeyRule(label: string, key: string, expectedRuleId: string): Promise<void> {
  const text = `Here is the key: ${key} - please keep it secret.`;
  const result = await privacyScrubber.scrub(text);
  const span = result.spans.find(s => s.type === 'API_KEY' && s.rawMatch === key);
  assert(!!span && span.ruleId === expectedRuleId, `${label}: "${key}" attributed to rule "${expectedRuleId}" (got "${span?.ruleId}")`);
}

/** Like expectApiKeyNotDetected, but for a caller-built sentence (used to test that unrelated
 * context around a value, e.g. a UUID after "random_id=", doesn't get flagged as an API key). */
async function expectValueNotDetectedInText(label: string, text: string, value: string): Promise<void> {
  const result = await privacyScrubber.scrub(text);
  const matched = result.spans.some(s => s.type === 'API_KEY' && s.rawMatch === value);
  assert(!matched, `${label}: "${value}" NOT detected as API_KEY in "${text}"`);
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
  // DeepSeek's bare sk-... fallback would otherwise also match this exact span; confirm the
  // more specific, pre-existing OpenAI rule still wins the overlap tie-break.
  await expectApiKeyRule('OpenAI key not reclassified as DeepSeek', openAiKey, 'openai-api-key');

  const anthropicKey = fixedLength(['sk-ant-api', '03-', 'A'.repeat(30)], 43);
  await expectApiKeyDetected('Anthropic key', anthropicKey);
  await expectApiKeyRule('Anthropic key not reclassified as DeepSeek', anthropicKey, 'anthropic-api-key');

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

  console.log('\n=== DeepSeek API key detection ===');

  await expectApiKeyDetected('standard key (named)', 'DEEPSEEK_API_KEY=sk-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890');
  await expectApiKeyDetected('with underscores (named)', 'DEEPSEEK_API_KEY=sk-abcDEF1234567890_qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens (named)', 'DEEPSEEK_API_KEY=sk-abcDEF1234567890-qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens and underscores (named)', 'DEEPSEEK_API_KEY=sk-abcDEF1234_567890-qwerty_UIOP-asdfgh');

  // Bare fallback (no DEEPSEEK_API_KEY= context) still catches DeepSeek-shaped keys, same as the
  // other bare-key rules in this tier.
  await expectApiKeyDetected('with hyphens and underscores (bare)', 'sk-abcDEF1234_567890-qwerty_UIOP-asdfgh');

  await expectApiKeyNotDetected('too short (sk-test)', 'sk-test');
  await expectApiKeyNotDetected('too short (sk-123)', 'sk-123');
  await expectApiKeyNotDetected('too short (sk-short_token)', 'sk-short_token');
  await expectApiKeyNotDetected('invalid character (sk-...!)', 'sk-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890!');

  console.log('\n=== OpenRouter API key detection ===');

  // OpenRouter keys have a distinctive "sk-or-" prefix, so they're detected bare (no named
  // context required), unlike DeepSeek's plain "sk-..." shape.
  await expectApiKeyDetected('standard key', 'sk-or-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890');
  await expectApiKeyDetected('with underscores', 'sk-or-abcDEF1234567890_qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens', 'sk-or-abcDEF1234567890-qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens and underscores', 'sk-or-abcDEF1234_567890-qwerty_UIOP-asdfgh');

  // A "sk-or-..." key also fits DeepSeek's bare sk-... fallback pattern for the exact same
  // span; confirm the more specific OpenRouter rule wins the overlap tie-break.
  await expectApiKeyRule(
    'OpenRouter key not reclassified as DeepSeek',
    'sk-or-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890',
    'openrouter-api-key'
  );

  await expectApiKeyNotDetected('too short (sk-or-test)', 'sk-or-test');
  await expectApiKeyNotDetected('too short (sk-or-123)', 'sk-or-123');
  await expectApiKeyNotDetected('too short (sk-or-short_token)', 'sk-or-short_token');
  await expectApiKeyNotDetected('invalid character (sk-or-...!)', 'sk-or-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890!');

  console.log('\n=== Pinecone API key detection ===');

  // Bare pcsk_... tokens have a distinctive enough prefix to detect without context.
  await expectApiKeyDetected('standard key', 'pcsk_AbCdEfGhIjKlMnOpQrStUvWxYz1234567890');
  await expectApiKeyDetected('with underscores', 'pcsk_abcDEF1234567890_qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens', 'pcsk_abcDEF1234567890-qwertyUIOPasdfgh');
  await expectApiKeyDetected('with hyphens and underscores', 'pcsk_abcDEF1234_567890-qwerty_UIOP-asdfgh');

  await expectApiKeyNotDetected('too short (pcsk_test)', 'pcsk_test');
  await expectApiKeyNotDetected('too short (pcsk_123)', 'pcsk_123');
  await expectApiKeyNotDetected('too short (pcsk_short_token)', 'pcsk_short_token');
  await expectApiKeyNotDetected('invalid character (pcsk_...!)', 'pcsk_AbCdEfGhIjKlMnOpQrStUvWxYz1234567890!');

  // UUID-style keys are only recognised next to a Pinecone env var name - a bare UUID is
  // otherwise indistinguishable from any other identifier, so it must NOT be redacted on its own.
  await expectApiKeyDetected('UUID-style key (named)', 'PINECONE_API_KEY=acf1d245-8d6d-4526-b730-2ccc8fd78819');

  await expectValueNotDetectedInText(
    'UUID without Pinecone context',
    'Here is the id: random_id=acf1d245-8d6d-4526-b730-2ccc8fd78819 - please keep it secret.',
    'acf1d245-8d6d-4526-b730-2ccc8fd78819'
  );
  await expectApiKeyNotDetected('Pinecone name with non-UUID value', 'PINECONE_API_KEY=not-a-real-key');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(err => {
  console.error('Test run crashed:', err);
  process.exit(1);
});
