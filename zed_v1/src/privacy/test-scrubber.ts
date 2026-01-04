// Quick test script to verify scrubber behavior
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

async function testScrubber() {
  console.log('=== TESTING PRIVACY SCRUBBER ===\n');
  
  const scrubber = new PrivacyScrubber();
  
  // Test the 4 mandatory cases
  const testCases = [
    'Contact me at test@example.com',
    'Call me at 555-123-4567',
    'Bobby McGee lives here. Bobby McGee works there',
    'Bobby McGee and Milly Blue'
  ];
  
  for (const testCase of testCases) {
    console.log(`\nTESTING: "${testCase}"`);
    const result = await scrubber.scrub(testCase);
    console.log(`RESULT: "${result.sanitised}"`);
    console.log(`SPANS: ${result.spans.length}`);
    result.spans.forEach((span, i) => {
      console.log(`  ${i}: ${span.type} "${span.rawMatch}" -> ${span.token}`);
    });
  }
}

testScrubber().catch(console.error);
