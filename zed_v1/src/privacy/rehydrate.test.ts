/**
 * Regression tests for src/privacy/rehydrate.ts - the local-only rehydration utility
 * used to restore original values into redacted assistant responses for display.
 *
 * There is no test framework wired into this project (package.json's test scripts
 * point at files that no longer exist in this checkout), so this is a small
 * standalone assertion script, matching src/privacy/scrubber.test.ts.
 *
 * Run: node -r esbuild-register src/privacy/rehydrate.test.ts
 */

import { rehydrateText, hasRehydratablePlaceholders, buildRedactionMap } from './rehydrate';
import { RedactionSpan } from './types';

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

function assertEqual(actual: string, expected: string, message: string): void {
  assert(actual === expected, `${message} (expected "${expected}", got "${actual}")`);
}

function run(): void {
  console.log('=== rehydrateText: single placeholder ===');
  assertEqual(
    rehydrateText('Contact me at [EMAIL_1] please.', { '[EMAIL_1]': 'person@example.com' }),
    'Contact me at person@example.com please.',
    'restores a single email placeholder'
  );

  console.log('\n=== rehydrateText: multiple distinct placeholders ===');
  assertEqual(
    rehydrateText(
      'Key: [API_KEY_1], email: [EMAIL_1], name: [NAME_1].',
      {
        '[API_KEY_1]': 'AIzaSyD-abc123',
        '[EMAIL_1]': 'person@example.com',
        '[NAME_1]': 'Jordan Smith',
      }
    ),
    'Key: AIzaSyD-abc123, email: person@example.com, name: Jordan Smith.',
    'restores multiple distinct placeholders in one pass'
  );

  console.log('\n=== rehydrateText: repeated placeholder ===');
  assertEqual(
    rehydrateText(
      '[EMAIL_1] signed up. Please reply to [EMAIL_1] directly.',
      { '[EMAIL_1]': 'person@example.com' }
    ),
    'person@example.com signed up. Please reply to person@example.com directly.',
    'restores every occurrence of a repeated placeholder'
  );

  console.log('\n=== rehydrateText: unknown placeholder stays redacted ===');
  assertEqual(
    rehydrateText('Contact [EMAIL_1] or [EMAIL_2].', { '[EMAIL_1]': 'person@example.com' }),
    'Contact person@example.com or [EMAIL_2].',
    'leaves a placeholder with no map entry untouched'
  );

  console.log('\n=== rehydrateText: placeholder-like text not in map ===');
  assertEqual(
    rehydrateText('See section [NAME_1] of the appendix.', { '[EMAIL_1]': 'person@example.com' }),
    'See section [NAME_1] of the appendix.',
    'leaves bracketed text that looks like a placeholder but is not in the map unchanged'
  );

  console.log('\n=== rehydrateText: values with special regex characters ===');
  assertEqual(
    rehydrateText('Password: [PASSWORD_1]', { '[PASSWORD_1]': 'p@$$(w0rd)+[x]*' }),
    'Password: p@$$(w0rd)+[x]*',
    'restores a value containing regex metacharacters without corrupting the regex'
  );
  assertEqual(
    rehydrateText('Key: [API_KEY_1] and [API_KEY_1] again', { '[API_KEY_1]': 'a.b*c?d' }),
    'Key: a.b*c?d and a.b*c?d again',
    'restores a repeated placeholder whose original value itself contains regex metacharacters'
  );

  console.log('\n=== rehydrateText: no-op cases ===');
  assertEqual(rehydrateText('', { '[EMAIL_1]': 'x@y.com' }), '', 'empty text returns empty text');
  assertEqual(
    rehydrateText('Plain text with no placeholders.', {}),
    'Plain text with no placeholders.',
    'empty map leaves text unchanged'
  );
  assertEqual(
    rehydrateText('Plain text, [EMAIL_1] included.', undefined),
    'Plain text, [EMAIL_1] included.',
    'undefined map leaves text unchanged'
  );

  console.log('\n=== hasRehydratablePlaceholders ===');
  assert(
    hasRehydratablePlaceholders('Contact [EMAIL_1] now', { '[EMAIL_1]': 'a@b.com' }) === true,
    'detects a known placeholder present in text'
  );
  assert(
    hasRehydratablePlaceholders('No placeholders here', { '[EMAIL_1]': 'a@b.com' }) === false,
    'returns false when no placeholder from the map appears in the text'
  );
  assert(
    hasRehydratablePlaceholders('[NAME_1] only', { '[EMAIL_1]': 'a@b.com' }) === false,
    'returns false for placeholder-like text absent from the map'
  );
  assert(
    hasRehydratablePlaceholders('[EMAIL_1]', undefined) === false,
    'returns false when there is no map at all'
  );

  console.log('\n=== buildRedactionMap ===');
  const spans: RedactionSpan[] = [
    { start: 0, end: 5, ruleId: 'r1', type: 'EMAIL', token: '[EMAIL_1]', rawMatch: 'a@b.com', normalizedKey: 'a@b.com', tier: 2, label: 'Email Address' },
    { start: 10, end: 15, ruleId: 'r2', type: 'NAME', token: '[NAME_1]', rawMatch: 'Jordan Smith', normalizedKey: 'jordan smith', tier: 1, label: 'Personal Name' },
  ];
  const map = buildRedactionMap(spans);
  assertEqual(map['[EMAIL_1]'], 'a@b.com', 'maps EMAIL token to its raw match');
  assertEqual(map['[NAME_1]'], 'Jordan Smith', 'maps NAME token to its raw match');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run();
