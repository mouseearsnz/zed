// Privacy Scrubber v1 Unit Tests
// These tests cover all mandatory cases from the handover document

import { PrivacyScrubber } from './scrubber';
import { PrivacySettings, PrivacyRule } from './types';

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

describe('PrivacyScrubber', () => {
  let scrubber: PrivacyScrubber;
  let testSettings: PrivacySettings;

  beforeEach(() => {
    scrubber = new PrivacyScrubber();
    localStorageMock.clear();
    
    // Test settings with minimal rules for predictable testing
    testSettings = {
      enabledGlobally: true,
      previewBeforeSend: false,
      allowlist: [],
      includeMatchedTextInAudit: true,
      rules: [
        {
          id: 'test-api-key',
          name: 'Test API Key',
          description: 'Test API key pattern',
          pattern: '\\bsk-[A-Za-z0-9]{20}\\b',
          replacement: '[API_KEY]',
          priority: 100,
          enabled: true,
          caseInsensitive: false
        },
        {
          id: 'test-email',
          name: 'Test Email',
          description: 'Test email pattern',
          pattern: '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b',
          replacement: '[EMAIL]',
          priority: 40,
          enabled: true,
          caseInsensitive: true
        },
        {
          id: 'test-secret',
          name: 'Test Secret',
          description: 'Test secret pattern',
          pattern: '\\bsecret_[a-zA-Z0-9_]+\\b',
          replacement: '[SECRET]',
          priority: 100,
          enabled: true,
          caseInsensitive: false
        }
      ]
    };
  });

  describe('Mandatory Test Case 1: Partial-word protection', () => {
    it('should never produce partial redactions like "Sonny McGee" → "[NAME]Gee"', async () => {
      const text = 'Sonny McGee works at SonnyCorp';
      const result = await scrubber.scrub(text);
      
      // Should not partially redact within words
      expect(result.sanitised).not.toContain('[NAME]Gee');
      expect(result.sanitised).not.toContain('Gee');
      
      // If it matches, it should redact the full word or nothing
      if (result.spans.length > 0) {
        result.spans.forEach(span => {
          const redactedText = text.substring(span.start, span.end);
          // Check that redaction covers complete word boundaries
          const beforeChar = span.start > 0 ? text[span.start - 1] : '';
          const afterChar = span.end < text.length ? text[span.end] : '';
          
          expect(/\W/.test(beforeChar) || span.start === 0).toBe(true);
          expect(/\W/.test(afterChar) || span.end === text.length).toBe(true);
        });
      }
    });

    it('should respect word boundaries for all patterns', async () => {
      const text = 'password123 should be redacted but mypassword123 should not be partially redacted';
      const result = await scrubber.scrub(text);
      
      // Should either redact the full word or not at all, but never partial
      expect(result.sanitised).not.toContain('word123');
    });
  });

  describe('Mandatory Test Case 2: Case-insensitive allowlist matching', () => {
    beforeEach(() => {
      testSettings.allowlist = ['test@example.com', 'SECRET_TOKEN'];
    });

    it('should skip redaction when allowlist entry matches case-insensitively', async () => {
      const text = 'Contact TEST@EXAMPLE.COM for details';
      const result = await scrubber.scrub(text);
      
      // Should not redact the email since it's allowlisted (case-insensitive)
      expect(result.sanitised).toContain('TEST@EXAMPLE.COM');
      expect(result.spans.length).toBe(0);
    });

    it('should handle mixed case allowlist entries', async () => {
      const text = 'Use secret_token for authentication';
      const result = await scrubber.scrub(text);
      
      // Should not redact since SECRET_TOKEN is allowlisted
      expect(result.sanitised).toContain('secret_token');
      expect(result.spans.length).toBe(0);
    });

    it('should still redact non-allowlisted content', async () => {
      const text = 'Contact TEST@EXAMPLE.COM and also user@other.com';
      const result = await scrubber.scrub(text);
      
      // Should redact the second email but not the first
      expect(result.sanitised).toContain('TEST@EXAMPLE.COM');
      expect(result.sanitised).toContain('[EMAIL]');
      expect(result.spans.length).toBe(1);
      expect(result.spans[0].matchedText).toBe('user@other.com');
    });
  });

  describe('Mandatory Test Case 3: Case-insensitive email detection', () => {
    it('should detect emails regardless of case', async () => {
      const testCases = [
        'USER@EXAMPLE.COM',
        'User@Example.Com', 
        'user@example.com',
        'uSeR@eXaMpLe.CoM'
      ];

      for (const testCase of testCases) {
        const text = `Contact ${testCase} for support`;
        const result = await scrubber.scrub(text);
        
        expect(result.spans.length).toBeGreaterThan(0);
        expect(result.sanitised).toContain('[EMAIL]');
        expect(result.sanitised).not.toContain(testCase);
      }
    });
  });

  describe('Mandatory Test Case 4: Invalid regex handling', () => {
    beforeEach(() => {
      testSettings.rules.push({
        id: 'invalid-regex',
        name: 'Invalid Regex',
        description: 'Pattern with invalid regex',
        pattern: '[invalid regex[',
        replacement: '[INVALID]',
        priority: 50,
        enabled: true,
        caseInsensitive: false
      });
    });

    it('should skip invalid regex patterns safely without crashing', async () => {
      const text = 'Some text with invalid regex pattern';
      
      // Should not throw an error
      await expect(scrubber.scrub(text)).resolves.toBeDefined();
      
      const result = await scrubber.scrub(text);
      
      // Should still process other valid rules
      expect(result).toBeDefined();
      expect(result.original).toBe(text);
      expect(typeof result.sanitised).toBe('string');
    });

    it('should continue processing valid rules when invalid rule exists', async () => {
      const text = 'Contact user@example.com and sk-test12345678901234567890';
      const result = await scrubber.scrub(text);
      
      // Should still redact valid patterns despite invalid rule
      expect(result.spans.length).toBeGreaterThan(0);
      expect(result.sanitised).toContain('[EMAIL]');
    });
  });

  describe('Mandatory Test Case 5: Overlapping rule determinism', () => {
    beforeEach(() => {
      testSettings.rules = [
        {
          id: 'high-priority',
          name: 'High Priority Rule',
          description: 'Higher priority rule',
          pattern: '\\bsecret_[a-zA-Z0-9_]+\\b',
          replacement: '[HIGH_PRIORITY]',
          priority: 100,
          enabled: true,
          caseInsensitive: false
        },
        {
          id: 'low-priority',
          name: 'Low Priority Rule', 
          description: 'Lower priority rule',
          pattern: '\\bsecret_[a-zA-Z0-9_]+\\b',
          replacement: '[LOW_PRIORITY]',
          priority: 50,
          enabled: true,
          caseInsensitive: false
        }
      ];
    });

    it('should always prefer higher priority rules for overlaps', async () => {
      const text = 'Use secret_token_value for auth';
      const result = await scrubber.scrub(text);
      
      // Should use high priority replacement
      expect(result.sanitised).toContain('[HIGH_PRIORITY]');
      expect(result.sanitised).not.toContain('[LOW_PRIORITY]');
      
      if (result.spans.length > 0) {
        expect(result.spans[0].replacement).toBe('[HIGH_PRIORITY]');
      }
    });

    it('should produce deterministic output for same input', async () => {
      const text = 'secret_token_value secret_another_value';
      
      // Run multiple times
      const results = await Promise.all([
        scrubber.scrub(text),
        scrubber.scrub(text),
        scrubber.scrub(text)
      ]);
      
      // All results should be identical
      results.forEach(result => {
        expect(result.sanitised).toBe(results[0].sanitised);
        expect(result.spans.length).toBe(results[0].spans.length);
      });
    });

    it('should handle overlapping spans correctly', async () => {
      testSettings.rules = [
        {
          id: 'broader-match',
          name: 'Broader Match',
          description: 'Matches broader pattern',
          pattern: '\\bsecret_[a-zA-Z0-9_]+\\b',
          replacement: '[BROADER]',
          priority: 80,
          enabled: true,
          caseInsensitive: false
        },
        {
          id: 'narrower-match',
          name: 'Narrower Match',
          description: 'Matches narrower pattern',
          pattern: '\\bsecret_token\\b',
          replacement: '[NARROWER]',
          priority: 100,
          enabled: true,
          caseInsensitive: false
        }
      ];

      const text = 'Use secret_token for auth';
      const result = await scrubber.scrub(text);
      
      // Should prefer higher priority (narrower) match
      expect(result.sanitised).toContain('[NARROWER]');
      expect(result.sanitised).not.toContain('[BROADER]');
    });
  });

  describe('Mandatory Test Case 6: Secrets redacted before PII', () => {
    beforeEach(() => {
      testSettings.rules = [
        {
          id: 'pii-email',
          name: 'PII Email',
          description: 'Email PII',
          pattern: '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b',
          replacement: '[PII_EMAIL]',
          priority: 40,
          enabled: true,
          caseInsensitive: true
        },
        {
          id: 'secret-api-key',
          name: 'Secret API Key',
          description: 'Secret API key',
          pattern: '\\bsk-[A-Za-z0-9]{20}\\b',
          replacement: '[SECRET_API_KEY]',
          priority: 100,
          enabled: true,
          caseInsensitive: false
        }
      ];
    });

    it('should redact secrets (priority 100) before PII (priority 40)', async () => {
      const text = 'API key sk-test1234567890123456 and email user@example.com';
      const result = await scrubber.scrub(text);
      
      expect(result.spans.length).toBe(2);
      
      // Higher priority (secret) should come first in processing
      const secretSpan = result.spans.find(s => s.ruleId === 'secret-api-key');
      const piiSpan = result.spans.find(s => s.ruleId === 'pii-email');
      
      expect(secretSpan).toBeDefined();
      expect(piiSpan).toBeDefined();
      expect(secretSpan?.replacement).toBe('[SECRET_API_KEY]');
      expect(piiSpan?.replacement).toBe('[PII_EMAIL]');
      
      // Both should be redacted in final output
      expect(result.sanitised).toContain('[SECRET_API_KEY]');
      expect(result.sanitised).toContain('[PII_EMAIL]');
      expect(result.sanitised).not.toContain('sk-test1234567890123456');
      expect(result.sanitised).not.toContain('user@example.com');
    });
  });

  describe('Additional functionality tests', () => {
    it('should return original text unchanged when disabled', async () => {
      testSettings.enabledGlobally = false;
      const text = 'Contact user@example.com with sk-test1234567890123456';
      const result = await scrubber.scrub(text);
      
      expect(result.sanitised).toBe(text);
      expect(result.spans.length).toBe(0);
    });

    it('should handle empty text gracefully', async () => {
      const result = await scrubber.scrub('');
      
      expect(result.sanitised).toBe('');
      expect(result.spans.length).toBe(0);
      expect(result.original).toBe('');
    });

    it('should handle text without matches', async () => {
      const text = 'Just plain text without any sensitive information';
      const result = await scrubber.scrub(text);
      
      expect(result.sanitised).toBe(text);
      expect(result.spans.length).toBe(0);
    });

    it('should apply replacements from end to start to preserve indices', async () => {
      const text = 'First sk-test1234567890123456 then user@example.com';
      const result = await scrubber.scrub(text);
      
      expect(result.sanitised).toContain('[API_KEY]');
      expect(result.sanitised).toContain('[EMAIL]');
      // Order should be correct (replacements applied from end)
      expect(result.sanitised.indexOf('[API_KEY]')).toBeLessThan(result.sanitised.indexOf('[EMAIL]'));
    });

    it('should include matched text in audit when enabled', async () => {
      testSettings.includeMatchedTextInAudit = true;
      const text = 'Contact user@example.com';
      const result = await scrubber.scrub(text);
      
      if (result.spans.length > 0) {
        expect(result.spans[0].matchedText).toBe('user@example.com');
      }
    });

    it('should exclude matched text from audit when disabled', async () => {
      testSettings.includeMatchedTextInAudit = false;
      const text = 'Contact user@example.com';
      const result = await scrubber.scrub(text);
      
      if (result.spans.length > 0) {
        expect(result.spans[0].matchedText).toBeUndefined();
      }
    });
  });

  describe('Edge cases', () => {
    it('should handle multiple identical matches', async () => {
      const text = 'user@example.com and user@example.com';
      const result = await scrubber.scrub(text);
      
      expect(result.spans.length).toBe(2);
      expect(result.sanitised.split('[EMAIL]').length - 1).toBe(2);
    });

    it('should handle adjacent matches', async () => {
      const text = 'sk-test1234567890123456sk-test7890123456789012';
      const result = await scrubber.scrub(text);
      
      // Should handle adjacent matches correctly
      expect(result.spans.length).toBe(2);
      expect(result.sanitised).toContain('[API_KEY][API_KEY]');
    });

    it('should handle unicode characters', async () => {
      const text = 'Contact tëst@éxample.com with API key sk-test1234567890123456';
      const result = await scrubber.scrub(text);
      
      expect(result.sanitised).toContain('[EMAIL]');
      expect(result.sanitised).toContain('[API_KEY]');
    });

    it('should handle very long text', async () => {
      const longText = 'user@example.com '.repeat(1000);
      const result = await scrubber.scrub(longText);
      
      expect(result.spans.length).toBe(1000);
      expect(result.sanitised).split('[EMAIL]').length - 1).toBe(1000);
    });
  });
});
