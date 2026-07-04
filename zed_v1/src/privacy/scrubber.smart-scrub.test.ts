// Smart Scrub (Rampart) integration tests for PrivacyScrubber.
//
// This repo's test setup has no mocking framework (no jest/vitest), so these tests
// exercise PrivacyScrubber against the real, installed @nationaldesignstudio/rampart
// package rather than a mock. The "off" tests are fully deterministic and fast (the
// adapter is never invoked). The "on" tests only assert non-throwing / shape
// invariants that hold regardless of whether the model successfully loads in the
// environment running the tests (offline CI, no cached weights, etc.) - they must
// not flake based on network access to Hugging Face.
//
// The dedup/merge/allowlist-wins-over-Rampart/deterministic-wins-on-conflict logic
// itself is covered without any network dependency in two places:
//   - rampartAdapter.test.ts (pure span-merging and overlap-filtering unit tests)
//   - a manual harness run against fake Rampart modules during development, proving
//     the full PrivacyScrubber.scrub() pipeline end-to-end (see PR description).

import { PrivacyScrubber } from './scrubber';
import { PrivacySettings } from './types';
import { DEFAULT_PRIVACY_SETTINGS } from './defaults';

// Mock localStorage for testing
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; }
  };
})();

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock
});

describe('PrivacyScrubber: Smart Scrub toggle', () => {
  let scrubber: PrivacyScrubber;

  beforeEach(() => {
    localStorageMock.clear();
    scrubber = new PrivacyScrubber();
  });

  it('defaults smartScrubEnabled to false', () => {
    expect(DEFAULT_PRIVACY_SETTINGS.smartScrubEnabled).toBe(false);
  });

  it('with Smart Scrub OFF, never tags any span as source=rampart and never touches text a deterministic rule would not have caught', async () => {
    await scrubber.updateSettings({ smartScrubEnabled: false } as Partial<PrivacySettings>);

    // "Aria" alone is a single capitalised token - the deterministic NAME rule
    // requires two - so only Smart Scrub could ever redact it.
    const text = 'Please tell Aria the plan is confirmed.';
    const result = await scrubber.scrub(text);

    expect(result.sanitised).toBe(text);
    expect(result.spans.some(s => s.source === 'rampart')).toBe(false);
  });

  it('with Smart Scrub OFF, deterministic redactions are unaffected', async () => {
    await scrubber.updateSettings({
      smartScrubEnabled: false,
      categories: { ...DEFAULT_PRIVACY_SETTINGS.categories, email: true }
    } as Partial<PrivacySettings>);

    const result = await scrubber.scrub('Contact me at person@example.com please.');

    expect(result.sanitised).toContain('[EMAIL_1]');
    expect(result.sanitised).not.toContain('person@example.com');
  });

  it('with Smart Scrub ON, scrub() resolves without throwing even if the model cannot load in this environment', async () => {
    await scrubber.updateSettings({ smartScrubEnabled: true } as Partial<PrivacySettings>);

    await expect(scrubber.scrub('Contact me at person@example.com please.')).resolves.toBeDefined();
  });

  it('isSmartScrubAvailable() never throws, regardless of model/network availability', async () => {
    await expect(scrubber.isSmartScrubAvailable()).resolves.toEqual(expect.any(Boolean));
  });
});
