// Test IPv6 in full scrubber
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

async function testIPv6Scrubber() {
  console.log('=== TESTING IPV6 IN FULL SCRUBBER ===\n');
  
  // Clear cache and enable network category
  localStorage.removeItem('zed_privacy_settings');
  
  const scrubber = new PrivacyScrubber();
  const settings = scrubber.getSettings();
  
  console.log('Network category enabled:', settings.categories.network);
  console.log('IPv6 rule enabled:', settings.rules.find(r => r.id === 'ipv6-address')?.enabled);
  
  // Test the specific case mentioned by user
  const testCase = 'IPv6: 2001:db8::1 should be redacted';
  console.log(`\nTESTING: "${testCase}"`);
  const result = await scrubber.scrub(testCase);
  console.log(`RESULT: "${result.sanitised}"`);
  console.log(`SPANS: ${result.spans.length}`);
  result.spans.forEach((span, i) => {
    console.log(`  ${i}: ${span.type} "${span.rawMatch}" -> ${span.token}`);
  });
}

testIPv6Scrubber().catch(console.error);
