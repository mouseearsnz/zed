// Test specific cases mentioned by user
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

async function testSpecificCases() {
  console.log('=== TESTING SPECIFIC CASES ===\n');
  
  const scrubber = new PrivacyScrubber();
  
  // Test the specific cases mentioned by user
  const testCases = [
    '@bobby_dev should be scrubbed',
    'Here is my Anthropic key: sk-ant-api1234567890abcdef.',
    'Contact @bobby_dev for help',
    'sk-ant-api1234567890abcdef is the key'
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

testSpecificCases().catch(console.error);
