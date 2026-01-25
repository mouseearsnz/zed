// Privacy Scrubber Acceptance Tests
// These are the mandatory acceptance tests from the requirements

import { PrivacyScrubber } from './scrubber';
import { PrivacySettings, PrivacyRule } from './types';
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

describe('PrivacyScrubber Acceptance Tests', () => {
  let scrubber: PrivacyScrubber;
  let testSettings: PrivacySettings;

  beforeEach(() => {
    scrubber = new PrivacyScrubber();
    localStorageMock.clear();
    
    // Use default settings but ensure only essential rules are enabled for predictable testing
    testSettings = {
      ...DEFAULT_PRIVACY_SETTINGS,
      rules: DEFAULT_PRIVACY_SETTINGS.rules.filter(rule => 
        ['email-address', 'nz-phone-number', 'us-phone-number', 'personal-name'].includes(rule.id)
      ),
      categories: {
        ...DEFAULT_PRIVACY_SETTINGS.categories,
        name: true,
        email: true,
        phone: true
      }
    };
    
    // Update storage with test settings
    scrubber.updateSettings(testSettings);
  });

  describe('MANDATORY ACCEPTANCE TEST 1: Email detection', () => {
    it('should produce EXACT output: "Contact me at test@example.com" -> "Contact me at [EMAIL_1]"', async () => {
      const input = 'Contact me at test@example.com';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('Contact me at [EMAIL_1]');
      expect(result.spans).toHaveLength(1);
      expect(result.spans[0].type).toBe('EMAIL');
      expect(result.spans[0].token).toBe('[EMAIL_1]');
      expect(result.spans[0].rawMatch).toBe('test@example.com');
    });

    it('should NOT redact "Contact me" as a name', async () => {
      const input = 'Contact me at test@example.com';
      const result = await scrubber.scrub(input);
      
      // Should only have EMAIL span, no NAME spans
      expect(result.spans).toHaveLength(1);
      expect(result.spans[0].type).toBe('EMAIL');
      
      // "Contact me" should remain unchanged
      expect(result.sanitised).toContain('Contact me');
    });
  });

  describe('MANDATORY ACCEPTANCE TEST 2: Phone detection', () => {
    it('should produce EXACT output: "Call me at 555-123-4567" -> "Call me at [PHONE_1]"', async () => {
      const input = 'Call me at 555-123-4567';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('Call me at [PHONE_1]');
      expect(result.spans).toHaveLength(1);
      expect(result.spans[0].type).toBe('PHONE');
      expect(result.spans[0].token).toBe('[PHONE_1]');
      expect(result.spans[0].rawMatch).toBe('555-123-4567');
    });

    it('should NOT redact "Call me" as a name', async () => {
      const input = 'Call me at 555-123-4567';
      const result = await scrubber.scrub(input);
      
      // Should only have PHONE span, no NAME spans
      expect(result.spans).toHaveLength(1);
      expect(result.spans[0].type).toBe('PHONE');
      
      // "Call me" should remain unchanged
      expect(result.sanitised).toContain('Call me');
    });
  });

  describe('MANDATORY ACCEPTANCE TEST 3: Repeated name reuse', () => {
    it('should produce EXACT output: "Bobby McGee lives here. Bobby McGee works there" -> "[NAME_1] lives here. [NAME_1] works there"', async () => {
      const input = 'Bobby McGee lives here. Bobby McGee works there';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('[NAME_1] lives here. [NAME_1] works there');
      expect(result.spans).toHaveLength(2);
      
      // Both spans should be NAME type with same token
      expect(result.spans[0].type).toBe('NAME');
      expect(result.spans[0].token).toBe('[NAME_1]');
      expect(result.spans[0].rawMatch).toBe('Bobby McGee');
      
      expect(result.spans[1].type).toBe('NAME');
      expect(result.spans[1].token).toBe('[NAME_1]');
      expect(result.spans[1].rawMatch).toBe('Bobby McGee');
    });

    it('should reuse the same index for identical names', async () => {
      const input = 'Bobby McGee and Bobby McGee';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('[NAME_1] and [NAME_1]');
      expect(result.spans).toHaveLength(2);
      
      // Both should use NAME_1 (same normalized value)
      expect(result.spans[0].token).toBe('[NAME_1]');
      expect(result.spans[1].token).toBe('[NAME_1]');
      expect(result.spans[0].normalizedKey).toBe(result.spans[1].normalizedKey);
    });
  });

  describe('MANDATORY ACCEPTANCE TEST 4: Different names get different indices', () => {
    it('should produce EXACT output: "Bobby McGee and Milly Blue" -> "[NAME_1] and [NAME_2]"', async () => {
      const input = 'Bobby McGee and Milly Blue';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('[NAME_1] and [NAME_2]');
      expect(result.spans).toHaveLength(2);
      
      // First name should be NAME_1
      expect(result.spans[0].type).toBe('NAME');
      expect(result.spans[0].token).toBe('[NAME_1]');
      expect(result.spans[0].rawMatch).toBe('Bobby McGee');
      
      // Second name should be NAME_2
      expect(result.spans[1].type).toBe('NAME');
      expect(result.spans[1].token).toBe('[NAME_2]');
      expect(result.spans[1].rawMatch).toBe('Milly Blue');
    });

    it('should assign different indices to different names', async () => {
      const input = 'Bobby McGee and Milly Blue';
      const result = await scrubber.scrub(input);
      
      // Should have different tokens
      expect(result.spans[0].token).toBe('[NAME_1]');
      expect(result.spans[1].token).toBe('[NAME_2]');
      expect(result.spans[0].token).not.toBe(result.spans[1].token);
      
      // Should have different normalized keys
      expect(result.spans[0].normalizedKey).not.toBe(result.spans[1].normalizedKey);
    });
  });

  describe('NAME rule conservative behavior', () => {
    it('should NEVER match single common words like "Contact"', async () => {
      const singleWords = ['Contact', 'Call', 'Email', 'Phone', 'Text', 'Message', 'Reach', 'Meet', 'Hi', 'Hello'];
      
      for (const word of singleWords) {
        const input = `${word} someone`;
        const result = await scrubber.scrub(input);
        
        // Should not redact the single word
        expect(result.sanitised).toContain(word);
        expect(result.spans.filter(s => s.type === 'NAME')).toHaveLength(0);
      }
    });

    it('should NEVER match single tokens', async () => {
      const singleTokens = ['John', 'Mary', 'David', 'Sarah'];
      
      for (const token of singleTokens) {
        const input = `Say hello to ${token}`;
        const result = await scrubber.scrub(input);
        
        // Should not redact single token names
        expect(result.sanitised).toContain(token);
        expect(result.spans.filter(s => s.type === 'NAME')).toHaveLength(0);
      }
    });

    it('should only match proper title-case multi-token names', async () => {
      const validNames = [
        'Bobby McGee',
        'Milly Blue', 
        'John Smith',
        'Mary Johnson',
        'David Wilson',
        'Sarah Brown'
      ];
      
      for (const name of validNames) {
        const input = `Meet ${name} tomorrow`;
        const result = await scrubber.scrub(input);
        
        // Should redact valid names
        expect(result.sanitised).not.toContain(name);
        expect(result.sanitised).toContain('[NAME_');
        expect(result.spans.filter(s => s.type === 'NAME')).toHaveLength(1);
      }
    });

    it('should reject names that are not title-case', async () => {
      const invalidNames = [
        'john smith',  // all lowercase
        'JOHN SMITH',  // all uppercase
        'john Smith',  // mixed case
        'John smith'   // mixed case
      ];
      
      for (const name of invalidNames) {
        const input = `Meet ${name} tomorrow`;
        const result = await scrubber.scrub(input);
        
        // Should not redact invalid case names
        expect(result.sanitised).toContain(name);
        expect(result.spans.filter(s => s.type === 'NAME')).toHaveLength(0);
      }
    });

    it('should reject names starting with stopwords', async () => {
      const stopwordNames = [
        'Contact Smith',
        'Call Johnson', 
        'Email Brown',
        'Phone Wilson'
      ];
      
      for (const name of stopwordNames) {
        const input = `Please meet ${name} soon`;
        const result = await scrubber.scrub(input);
        
        // Should not redact names starting with stopwords
        expect(result.sanitised).toContain(name);
        expect(result.spans.filter(s => s.type === 'NAME')).toHaveLength(0);
      }
    });
  });

  describe('Token format compliance', () => {
    it('should produce tokens in exact format [TYPE_INDEX]', async () => {
      const testCases = [
        { input: 'Contact test@example.com', expectedToken: '[EMAIL_1]' },
        { input: 'Call 555-123-4567', expectedToken: '[PHONE_1]' },
        { input: 'Meet Bobby McGee', expectedToken: '[NAME_1]' }
      ];
      
      for (const testCase of testCases) {
        const result = await scrubber.scrub(testCase.input);
        
        if (result.spans.length > 0) {
          // Token should match exact format
          expect(result.spans[0].token).toMatch(/^\[[A-Z_]+_\d+\]$/);
          expect(result.sanitised).toContain(testCase.expectedToken);
        }
      }
    });

    it('should use square brackets and underscore exactly as specified', async () => {
      const input = 'Bobby McGee and Milly Blue';
      const result = await scrubber.scrub(input);
      
      expect(result.sanitised).toBe('[NAME_1] and [NAME_2]');
      
      // Verify exact format: [TYPE_INDEX]
      expect(result.spans[0].token).toBe('[NAME_1]');
      expect(result.spans[1].token).toBe('[NAME_2]');
    });
  });

  describe('Priority ordering verification', () => {
    it('should prioritize EMAIL/PHONE over NAME in overlaps', async () => {
      // Create a custom rule that could overlap
      const overlappingSettings: PrivacySettings = {
        ...testSettings,
        rules: [
          {
            id: 'test-email',
            name: 'Test Email',
            description: 'Email pattern',
            pattern: '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b',
            type: 'EMAIL',
            priority: 40,  // Higher than NAME
            enabled: true,
            caseInsensitive: true,
            category: 'email'
          },
          {
            id: 'test-name',
            name: 'Test Name',
            description: 'Very broad name pattern',
            pattern: '\\b[A-Za-z]+\\s+[A-Za-z]+\\b',
            type: 'NAME',
            priority: 30,  // Lower than EMAIL
            enabled: true,
            caseInsensitive: true,
            category: 'name'
          }
        ]
      };
      
      await scrubber.updateSettings(overlappingSettings);
      
      const input = 'Contact test@example.com';
      const result = await scrubber.scrub(input);
      
      // Should be redacted as EMAIL, not NAME
      expect(result.sanitised).toContain('[EMAIL_1]');
      expect(result.spans[0].type).toBe('EMAIL');
    });
  });
});
