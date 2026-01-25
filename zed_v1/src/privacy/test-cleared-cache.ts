// Test scrubber with cleared localStorage to force loading new defaults
import { PrivacyScrubber } from './scrubber';

// Mock window and localStorage for Node.js environment
global.window = global.window || {};

const store: Record<string, string> = {};
global.localStorage = {
  getItem: (key: string) => store[key] || null,
  setItem: (key: string, value: string) => { store[key] = value; },
  removeItem: (key: string) => { delete store[key]; },
  clear: () => { 
    Object.keys(store).forEach(key => delete store[key]); 
  },
  get length() { return Object.keys(store).length; },
  key: (index: number) => Object.keys(store)[index] || null
};

Object.defineProperty(global, 'window', {
  value: global.window
});

Object.defineProperty(global, 'localStorage', {
  value: global.localStorage
});

async function testWithClearedCache() {
  console.log('=== TESTING WITH CACHED SETTINGS ===\n');
  
  // Clear any existing cached settings
  localStorage.removeItem('zed_privacy_settings');
  console.log('Cleared cached privacy settings');
  
  const scrubber = new PrivacyScrubber();
  const settings = scrubber.getSettings();
  
  console.log('Current usernames category setting:', settings.categories.usernames);
  console.log('Username rule enabled:', settings.rules.find(r => r.id === 'username-handle')?.enabled);
  console.log('Username rule pattern:', settings.rules.find(r => r.id === 'username-handle')?.pattern);
  
  // Test the specific case
  const testCase = 'Contact @bobby_dev for help';
  console.log(`\nTESTING: "${testCase}"`);
  const result = await scrubber.scrub(testCase);
  console.log(`RESULT: "${result.sanitised}"`);
  console.log(`SPANS: ${result.spans.length}`);
  result.spans.forEach((span, i) => {
    console.log(`  ${i}: ${span.type} "${span.rawMatch}" -> ${span.token}`);
  });
}

testWithClearedCache().catch(console.error);
