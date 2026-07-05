/**
 * Regression tests for the Auto-scrub setting: default value, persistence, and
 * schema evolution (pre-existing users upgrading from before this setting existed)
 * via PrivacyStorageManager.
 *
 * Run: node -r esbuild-register src/privacy/auto-scrub.test.ts
 */

// Minimal browser-API shims so PrivacyStorageManager (which is written for the renderer
// process) can initialise under plain Node.
class FakeLocalStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
}
(globalThis as any).localStorage = new FakeLocalStorage();
(globalThis as any).window = { dispatchEvent: () => {} };

import { DEFAULT_PRIVACY_SETTINGS, PRIVACY_STORAGE_KEY } from './defaults';
import { PrivacyStorageManager } from './storage';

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

// Force PrivacyStorageManager to construct a fresh instance against whatever
// localStorage currently holds, mirroring what happens on real app startup.
function freshStorage(): PrivacyStorageManager {
  (PrivacyStorageManager as any).instance = undefined;
  return PrivacyStorageManager.getInstance();
}

console.log('\n=== autoScrubEnabled: default value ===');
assert(
  DEFAULT_PRIVACY_SETTINGS.autoScrubEnabled === true,
  'defaults to true so Send scrubs automatically unless the user opts out'
);

console.log('\n=== PrivacyStorageManager: fresh install ===');
{
  (globalThis as any).localStorage = new FakeLocalStorage();
  const storage = freshStorage();
  assert(
    storage.getSettings().autoScrubEnabled === true,
    'a new install has autoScrubEnabled true by default'
  );
}

console.log('\n=== PrivacyStorageManager: persists updates ===');
{
  (globalThis as any).localStorage = new FakeLocalStorage();
  const storage = freshStorage();

  storage.updateSettings({ autoScrubEnabled: false });
  assert(
    storage.getSettings().autoScrubEnabled === false,
    'updateSettings persists autoScrubEnabled=false in-memory'
  );

  const raw = JSON.parse((globalThis as any).localStorage.getItem(PRIVACY_STORAGE_KEY));
  assert(
    raw.settings.autoScrubEnabled === false,
    'updateSettings writes autoScrubEnabled=false to localStorage'
  );

  // Reloading (e.g. app restart) should pick the persisted value back up.
  const reloaded = freshStorage();
  assert(
    reloaded.getSettings().autoScrubEnabled === false,
    'reloading from localStorage restores the persisted autoScrubEnabled value'
  );
}

console.log('\n=== PrivacyStorageManager: schema evolution (pre-existing users) ===');
{
  const fakeStorage = new FakeLocalStorage();
  // Simulate settings saved by an older app version, before autoScrubEnabled existed.
  const legacySettings = { ...DEFAULT_PRIVACY_SETTINGS } as any;
  delete legacySettings.autoScrubEnabled;
  fakeStorage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify({ settings: legacySettings, lastUpdated: new Date() }));
  (globalThis as any).localStorage = fakeStorage;

  const storage = freshStorage();
  assert(
    storage.getSettings().autoScrubEnabled === true,
    'loading pre-existing settings without autoScrubEnabled backfills the default (true)'
  );
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
