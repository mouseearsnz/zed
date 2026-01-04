// Test the email case to ensure it still works
import { PrivacyScrubber } from './scrubber';

// Mock window and localStorage for Node.js
(global as any).window = {};
(global as any).localStorage = {
  length: 0,
  clear: () => {},
  getItem: (key: string) => null,
  key: (index: number) => null,
  removeItem: (key: string) => {},
  setItem: (key: string, value: string) => {}
};

async function testEmail() {
  const scrubber = new PrivacyScrubber();
  const result = await scrubber.scrub("Contact me at test@example.com");
  console.log('Email test result:', result.sanitised);
  console.log('Spans:', result.spans);
}

testEmail().catch(console.error);
