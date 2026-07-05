import { PrivacyRule, RedactionSpan, ScrubberResult, PrivacySettings, PrivacyType } from './types';
import { PrivacyStorageManager } from './storage';
import { applyRampartScrub, isRampartAvailable } from './rampartAdapter';
import { buildRedactionMap } from './rehydrate';

interface Match {
  start: number;
  end: number;
  text: string;
  rule: PrivacyRule;
  type: PrivacyType;
  rawMatch: string;
  normalizedKey: string;
  customLabel?: string;
  customColor?: string;
  matchedText?: string;
  tier?: number;
  label?: string;
  source?: 'deterministic' | 'rampart';
}

export class PrivacyScrubber {
  private storage: PrivacyStorageManager;
  private DEBUG_SCRUBBER = true; // Debug mode enabled - keep console logging

  // Tier and label mappings for privacy types
  private static readonly PRIVACY_TYPE_INFO = {
    'API_KEY': { tier: 4, label: 'API Key' },
    'BEARER_TOKEN': { tier: 4, label: 'Bearer Token' },
    'PASSWORD': { tier: 4, label: 'Password' },
    'PRIVATE_KEY': { tier: 4, label: 'Private Key' },
    'SSH_PRIVATE_KEY': { tier: 4, label: 'SSH Private Key' },
    'TWO_FA_CODE': { tier: 4, label: '2FA Code' },
    'CREDIT_CARD': { tier: 4, label: 'Credit Card' },
    'BANK_ACCOUNT': { tier: 4, label: 'Bank Account' },
    'IRD_NUMBER': { tier: 4, label: 'IRD Number' },
    'PASSPORT': { tier: 4, label: 'Passport' },
    'PAYMENT_REF': { tier: 4, label: 'Payment Reference' },
    'IP_ADDRESS': { tier: 3, label: 'IP Address' },
    'MAC_ADDRESS': { tier: 3, label: 'MAC Address' },
    'HOSTNAME': { tier: 3, label: 'Hostname' },
    'FILE_PATH': { tier: 3, label: 'File Path' },
    'EMAIL': { tier: 2, label: 'Email Address' },
    'PHONE': { tier: 2, label: 'Phone Number' },
    'ID_NUMBER': { tier: 1, label: 'ID Number' },
    'USERNAME': { tier: 1, label: 'Username' },
    'ADDRESS': { tier: 1, label: 'Physical Address' },
    'NAME': { tier: 1, label: 'Personal Name' }
  } as const;

  // Below every deterministic rule's priority (lowest is personal-name at 30,
  // custom blocklist entries run at 110), so that if a Rampart candidate ever
  // survives the geometric dedup in collectRampartMatches and still overlaps a
  // deterministic match, resolveOverlaps' priority ordering prefers the
  // deterministic rule - a second line of defence for "deterministic always
  // wins on conflict".
  private static readonly RAMPART_RULE_PRIORITY = 10;

  constructor() {
    this.storage = PrivacyStorageManager.getInstance();
  }

  /**
   * Main scrubbing method - implements collect -> resolve -> tokenise -> apply flow
   */
  async scrub(text: string): Promise<ScrubberResult> {
    // Skip heading lines (e.g., === TIER 4: Contact & Identity ===)
    if (/^===.*===$/.test(text.trim())) {
      return {
        original: text,
        sanitised: text,
        spans: [],
        redactionMap: {}
      };
    }

    const settings = this.storage.getSettings();
    
    if (this.DEBUG_SCRUBBER) {
      console.log('\n=== SCRUBBER DEBUG START ===');
      console.log('Original text:', `"${text}"`);
      console.log('Settings:', { 
        enabledGlobally: settings.enabledGlobally, 
        rulesCount: settings.rules.length,
        enabledRules: settings.rules.filter(r => r.enabled).map(r => `${r.id}(${r.type})`)
      });
    }
    
    if (!settings.enabledGlobally) {
      if (this.DEBUG_SCRUBBER) console.log('Scrubbing disabled globally');
      return {
        original: text,
        sanitised: text,
        spans: [],
        redactionMap: {}
      };
    }

    // Phase 1: Collect matches for all enabled rules
    const matches = this.collectMatches(text, settings);

    // Phase 1.5: Optional Smart Scrub second pass (Rampart contextual detector).
    // Off unless the user explicitly enables it. Never blocks sending on failure -
    // any error here just means Xed falls back to the deterministic-only result,
    // which is why Rampart is defence-in-depth, not a replacement for phases 1-4.
    if (settings.smartScrubEnabled) {
      await this.collectRampartMatches(text, matches, settings);
    }

    // Phase 2: Resolve overlaps deterministically
    const resolvedSpans = this.resolveOverlaps(matches, settings);
    
    // Phase 3: Assign tokens with per-type numbering
    const tokenisedSpans = this.assignTokens(resolvedSpans);
    
    // Phase 4: Apply replacements from end to start
    const { sanitised, spans } = this.applyReplacements(text, tokenisedSpans, settings);

    if (this.DEBUG_SCRUBBER) {
      console.log('\n=== ALLOWLIST DEBUG ===');
      console.log('Original allowlist:', settings.allowlist);
      console.log('Custom phrases allowlist:', settings.customPhrases?.filter(p => p.listType === 'allow' && p.enabled));
      console.log('Custom phrases blocklist:', settings.customPhrases?.filter(p => p.listType === 'block' && p.enabled));
      console.log('Original text:', `"${text}"`);
      console.log('Sanitised text:', `"${sanitised}"`);
      console.log('=== END ALLOWLIST DEBUG ===\n');
    }

    if (this.DEBUG_SCRUBBER) {
      console.log('\n=== FINAL RESULT ===');
      console.log('Sanitised text:', `"${sanitised}"`);
      console.log('Spans:', spans.map(s => ({
        type: s.type,
        token: s.token,
        start: s.start,
        end: s.end,
        rawMatch: s.rawMatch,
        normalizedKey: s.normalizedKey
      })));
      console.log('=== SCRUBBER DEBUG END ===\n');
    }

    return {
      original: text,
      sanitised,
      spans,
      redactionMap: buildRedactionMap(spans)
    };
  }

  /**
   * Collect all regex matches with their rules
   */
  private collectMatches(text: string, settings: PrivacySettings): Match[] {
    const matches: Match[] = [];

    if (this.DEBUG_SCRUBBER) {
      console.log('\n--- PHASE 1: COLLECTING MATCHES ---');
      console.log('Custom blocklist phrases:', settings.customPhrases?.filter(p => p.listType === 'block' && p.enabled));
    }

    // Check custom blocklist phrases (always runs, not gated on DEBUG)
    if (settings.customPhrases) {
      const nonEmptyBlocklistPhrases = settings.customPhrases.filter(p =>
        p.listType === 'block' && p.enabled && p.phrase.trim() !== ''
      );

      if (this.DEBUG_SCRUBBER) {
        console.log('All blocklist phrases:', settings.customPhrases.filter(p => p.listType === 'block'));
        console.log('Non-empty enabled blocklist phrases:', nonEmptyBlocklistPhrases);
      }

      for (const phrase of nonEmptyBlocklistPhrases) {
        const regex = this.createCustomPhraseRegex(phrase.phrase, phrase.matchType);
        let match;
        while ((match = regex.exec(text)) !== null) {
          if (this.DEBUG_SCRUBBER) {
            console.log(`CUSTOM BLOCKLIST MATCH: phrase="${phrase.phrase}" name="${phrase.name}" matchType="${phrase.matchType}" start=${match.index} end=${match.index + match[0].length} text="${match[0]}"`);
          }

          matches.push({
            start: match.index,
            end: match.index + match[0].length,
            text: match[0],
            rule: {
              id: phrase.id,
              type: 'CUSTOM_BLOCKLIST' as PrivacyType,
              pattern: phrase.phrase,
              caseInsensitive: phrase.matchType === 'ci',
              priority: 110, // higher than standard rules so custom blocklist wins overlaps
              category: undefined,
              name: phrase.name,
              description: phrase.phrase,
              enabled: phrase.enabled
            },
            type: 'CUSTOM_BLOCKLIST' as PrivacyType,
            rawMatch: match[0],
            normalizedKey: phrase.phrase.toLowerCase(),
            matchedText: match[0],
            customLabel: phrase.name,
            customColor: phrase.color,
          });
        }
      }
    }

    for (const rule of settings.rules.filter(r => r.enabled)) {
      // Skip rule if its category is disabled
      if (rule.category && !settings.categories[rule.category]) {
        if (this.DEBUG_SCRUBBER) console.log(`Skipping rule ${rule.id} - category ${rule.category} disabled`);
        continue;
      }

      try {
        const regex = new RegExp(rule.pattern, rule.caseInsensitive ? 'gi' : 'g');
        let match;

        while ((match = regex.exec(text)) !== null) {
          const matchedText = match[0];
          
          if (this.DEBUG_SCRUBBER) {
            console.log(`CANDIDATE MATCH: rule=${rule.id}(${rule.type}) priority=${rule.priority} start=${match.index} end=${match.index + matchedText.length} text="${matchedText}"`);
          }
          
          // Additional filtering for NAME type
          if (rule.type === 'NAME') {
            if (!this.isValidName(matchedText)) {
              if (this.DEBUG_SCRUBBER) console.log(`  -> REJECTED: invalid name pattern`);
              continue;
            }
          }
          
          // Check allowlist (case-insensitive)
          if (this.isAllowlisted(matchedText, settings.allowlist, settings.customPhrases)) {
            if (this.DEBUG_SCRUBBER) console.log(`  -> REJECTED: allowlisted`);
            continue;
          }

          // Ensure boundary safety - don't match substrings inside larger words
          if (!this.isBoundarySafe(match.index, matchedText, text)) {
            if (this.DEBUG_SCRUBBER) console.log(`  -> REJECTED: boundary check failed`);
            continue;
          }

          if (this.DEBUG_SCRUBBER) console.log(`  -> ACCEPTED`);

          matches.push({
            start: match.index,
            end: match.index + matchedText.length,
            text: matchedText,
            rule,
            type: rule.type,
            rawMatch: matchedText,
            normalizedKey: this.normalizeValue(matchedText, rule.type),
            tier: PrivacyScrubber.PRIVACY_TYPE_INFO[rule.type]?.tier || 1,
            label: PrivacyScrubber.PRIVACY_TYPE_INFO[rule.type]?.label || rule.type
          });
        }
      } catch (error) {
        console.error(`Error processing rule ${rule.id}:`, error);
      }
    }

    if (this.DEBUG_SCRUBBER) {
      console.log(`Total matches collected: ${matches.length}`);
    }

    return matches;
  }

  /**
   * Smart Scrub second pass: augments deterministic matches with Rampart's
   * contextual detections (see rampartAdapter.ts). Deterministic rules always win
   * on conflict - candidates overlapping an existing match are dropped before this
   * ever reaches resolveOverlaps (geometric dedup), and any surviving candidate is
   * still assigned the lowest possible priority so resolveOverlaps prefers
   * deterministic spans as a second line of defence.
   *
   * Rampart is a probabilistic local model: defence-in-depth, not a perfect privacy
   * guarantee. Failures here (package/model unavailable, fetch blocked, etc.) are
   * swallowed so Smart Scrub degrades to the deterministic-only result rather than
   * blocking the user from sending.
   */
  private async collectRampartMatches(text: string, matches: Match[], settings: PrivacySettings): Promise<void> {
    try {
      const existingRanges = matches.map(m => ({ start: m.start, end: m.end }));
      const candidates = await applyRampartScrub(text, existingRanges);

      for (const candidate of candidates) {
        if (this.isAllowlisted(candidate.rawMatch, settings.allowlist, settings.customPhrases)) {
          if (this.DEBUG_SCRUBBER) console.log(`[Rampart] REJECTED (allowlisted): "${candidate.rawMatch}"`);
          continue;
        }

        if (!this.isBoundarySafe(candidate.start, candidate.rawMatch, text)) {
          if (this.DEBUG_SCRUBBER) console.log(`[Rampart] REJECTED (boundary check failed): "${candidate.rawMatch}"`);
          continue;
        }

        const info = PrivacyScrubber.PRIVACY_TYPE_INFO[candidate.type];

        matches.push({
          start: candidate.start,
          end: candidate.end,
          text: candidate.rawMatch,
          rule: {
            id: `rampart:${candidate.rampartLabel}`,
            name: `Smart Scrub (${candidate.rampartLabel})`,
            description: 'Contextual PII detected by the optional Rampart enhanced detector',
            pattern: '',
            type: candidate.type,
            priority: PrivacyScrubber.RAMPART_RULE_PRIORITY,
            enabled: true,
            caseInsensitive: false
          },
          type: candidate.type,
          rawMatch: candidate.rawMatch,
          normalizedKey: this.normalizeValue(candidate.rawMatch, candidate.type),
          tier: info?.tier || 1,
          label: info?.label || candidate.type,
          source: 'rampart'
        });

        if (this.DEBUG_SCRUBBER) {
          console.log(`[Rampart] ACCEPTED: "${candidate.rawMatch}" -> ${candidate.type} (${candidate.rampartLabel})`);
        }
      }
    } catch (error) {
      console.warn('[PrivacyScrubber] Smart Scrub (Rampart) failed - continuing with deterministic-only results.', error);
    }
  }

  /**
   * Resolve overlaps deterministically
   */
  private resolveOverlaps(matches: Match[], settings: PrivacySettings): RedactionSpan[] {
    if (this.DEBUG_SCRUBBER) {
      console.log('\n--- PHASE 2: RESOLVING OVERLAPS ---');
    }

    // Sort by priority (highest first), then by start position, then by length (longest first)
    matches.sort((a, b) => {
      if (a.rule.priority !== b.rule.priority) {
        return b.rule.priority - a.rule.priority; // Higher priority first
      }
      if (a.start !== b.start) {
        return a.start - b.start; // Earlier start first
      }
      return b.end - a.end; // Longer span first (covers more)
    });

    if (this.DEBUG_SCRUBBER) {
      console.log('Matches sorted by priority:');
      matches.forEach((m, i) => {
        console.log(`  ${i}: ${m.rule.id}(${m.rule.type}) priority=${m.rule.priority} start=${m.start} end=${m.end} text="${m.text}"`);
      });
    }

    const resolved: RedactionSpan[] = [];

    for (const match of matches) {
      // Check if this match overlaps with any already resolved span
      const hasOverlap = resolved.some(span => 
        !(match.end <= span.start || match.start >= span.end)
      );

      if (this.DEBUG_SCRUBBER) {
        const overlapReason = hasOverlap ? 'OVERLAPS with existing span' : 'NO overlap - keeping';
        console.log(`Processing: ${match.rule.id}(${match.rule.type}) "${match.text}" -> ${overlapReason}`);
      }

      if (!hasOverlap) {
        const normalizedKey = this.normalizeValue(match.text, match.rule.type);
        const typeInfo = PrivacyScrubber.PRIVACY_TYPE_INFO[match.rule.type as keyof typeof PrivacyScrubber.PRIVACY_TYPE_INFO];

        resolved.push({
          start: match.start,
          end: match.end,
          ruleId: match.rule.id,
          type: match.rule.type,
          token: '', // Will be filled in by assignTokens
          rawMatch: match.text,
          normalizedKey,
          matchedText: settings.includeMatchedTextInAudit ? match.text : undefined,
          tier: (match.tier ?? typeInfo?.tier ?? 1) as 1 | 2 | 3 | 4,
          label: match.customLabel ?? match.label ?? typeInfo?.label ?? match.rule.type,
          customColor: match.customColor,
          source: match.source,
        });
      }
    }

    // Sort spans by start position for consistent token assignment
    const sortedResolved = resolved.sort((a, b) => a.start - b.start);
    
    if (this.DEBUG_SCRUBBER) {
      console.log(`Spans after overlap resolution: ${sortedResolved.length}`);
      sortedResolved.forEach((s, i) => {
        console.log(`  ${i}: ${s.ruleId}(${s.type}) start=${s.start} end=${s.end} text="${s.rawMatch}"`);
      });
    }

    return sortedResolved;
  }

  /**
   * Assign tokens with per-type numbering for distinct values
   */
  private assignTokens(spans: RedactionSpan[]): RedactionSpan[] {
    if (this.DEBUG_SCRUBBER) {
      console.log('\n--- PHASE 3: ASSIGNING TOKENS ---');
    }

    // Per-type maps to track distinct values and their assigned numbers
    const typeCounters = new Map<PrivacyType, number>();
    const typeValueMaps = new Map<PrivacyType, Map<string, number>>();

    const result: RedactionSpan[] = [];

    // Process spans in left-to-right order for deterministic numbering
    const sortedSpans = [...spans].sort((a, b) => a.start - b.start);

    for (const span of sortedSpans) {
      const type = span.type;
      
      // Initialize counter and map for this type if needed
      if (!typeCounters.has(type)) {
        typeCounters.set(type, 0);
        typeValueMaps.set(type, new Map());
      }

      const valueMap = typeValueMaps.get(type)!;
      let counter = typeCounters.get(type)!;

      // Check if we've seen this normalized value before
      let tokenNumber: number;
      if (valueMap.has(span.normalizedKey)) {
        tokenNumber = valueMap.get(span.normalizedKey)!;
        if (this.DEBUG_SCRUBBER) {
          console.log(`${type}: "${span.rawMatch}" -> reusing token ${tokenNumber} (normalized: "${span.normalizedKey}")`);
        }
      } else {
        // Assign new number for this distinct value
        tokenNumber = ++counter;
        valueMap.set(span.normalizedKey, tokenNumber);
        typeCounters.set(type, counter);
        if (this.DEBUG_SCRUBBER) {
          console.log(`${type}: "${span.rawMatch}" -> new token ${tokenNumber} (normalized: "${span.normalizedKey}")`);
        }
      }

      // Create token string — custom blocklist uses its label directly, no type-counter suffix
      const isCustom = (type as string) === 'CUSTOM_BLOCKLIST';
      const token = isCustom
        ? `[${span.label}]`
        : `[${type}_${tokenNumber}]`;

      result.push({
        ...span,
        token
      });
    }

    if (this.DEBUG_SCRUBBER) {
      console.log(`Tokens assigned: ${result.length}`);
      result.forEach((s, i) => {
        console.log(`  ${i}: ${s.type} "${s.rawMatch}" -> ${s.token}`);
      });
    }

    return result;
  }

  /**
   * Apply replacements from end to start to preserve indices
   */
  private applyReplacements(
    text: string,
    spans: RedactionSpan[],
    _settings: PrivacySettings
  ): { sanitised: string; spans: RedactionSpan[] } {
    if (this.DEBUG_SCRUBBER) {
      console.log('\n--- PHASE 4: APPLYING REPLACEMENTS ---');
    }

    if (spans.length === 0) {
      if (this.DEBUG_SCRUBBER) console.log('No spans to replace');
      return { sanitised: text, spans: [] };
    }

    let result = text;
    
    // Apply replacements from end to start to preserve indices
    const sortedSpans = [...spans].sort((a, b) => b.start - a.start);
    
    if (this.DEBUG_SCRUBBER) {
      console.log('Applying replacements from end to start:');
    }

    for (const span of sortedSpans) {
      const before = result.substring(0, span.start);
      const after = result.substring(span.end);
      const originalText = result.substring(span.start, span.end);
      
      if (this.DEBUG_SCRUBBER) {
        console.log(`  Replacing "${originalText}" at ${span.start}-${span.end} with "${span.token}"`);
      }
      
      result = before + span.token + after;
    }

    if (this.DEBUG_SCRUBBER) {
      console.log(`Final result: "${result}"`);
    }

    return { sanitised: result, spans };
  }

  /**
   * Normalize matched text for grouping distinct values
   */
  private normalizeValue(text: string, type: PrivacyType): string {
    let normalized = text.trim();
    
    // Collapse internal whitespace to single space
    normalized = normalized.replace(/\s+/g, ' ');

    // Type-specific normalization
    switch (type) {
      case 'EMAIL':
      case 'USERNAME':
      case 'HOSTNAME':
        normalized = normalized.toLowerCase();
        break;
      
      case 'PHONE':
        // Remove spaces, dashes, parentheses but preserve leading +
        normalized = normalized.replace(/[\s\-\(\)]/g, '');
        // Keep leading + if present, remove any other +
        if (normalized.startsWith('+')) {
          normalized = '+' + normalized.substring(1).replace(/\+/g, '');
        } else {
          normalized = normalized.replace(/\+/g, '');
        }
        break;
      
      case 'NAME':
      case 'ADDRESS':
        // Case-insensitive grouping for names/addresses
        normalized = normalized.toLowerCase();
        break;
      
      default:
        // For API keys, tokens, etc. - keep as-is for exact matching
        break;
    }

    return normalized;
  }

  /**
   * Conservative name validation to prevent false positives
   */
  private isValidName(text: string): boolean {
    // Must match at least 2 tokens (first name + last name)
    const tokens = text.trim().split(/\s+/);
    if (tokens.length < 2) {
      if (this.DEBUG_SCRUBBER) console.log(`    Name validation failed: only ${tokens.length} token(s)`);
      return false;
    }

    // Check if first token is a stopword
    const stopwords = [
      "Contact","Call","Email","Phone","Text","Message","Reach","Meet","Hi","Hello","My","I","Me","At","On","In","Is","Am",
      "Dear","From","To","Subject","Regarding","About","Please","Thank","Thanks","Regards","Best","Sincerely","Yours"
    ];
    
    const firstToken = tokens[0].toLowerCase();
    if (stopwords.includes(firstToken)) {
      if (this.DEBUG_SCRUBBER) console.log(`    Name validation failed: first token "${firstToken}" is a stopword`);
      return false;
    }

    // All tokens must be title-case (not all-caps, not lowercase)
    for (const token of tokens) {
      const cleanToken = token.replace(/[\'\-]/g, ''); // Remove apostrophes and hyphens for checking
      if (cleanToken.length === 0) continue;
      
      // Must start with uppercase and have at least one lowercase letter
      if (!/^[A-Z][a-z]/.test(cleanToken)) {
        if (this.DEBUG_SCRUBBER) console.log(`    Name validation failed: token "${token}" is not title-case`);
        return false;
      }
    }

    // Must not contain digits
    if (/\d/.test(text)) {
      if (this.DEBUG_SCRUBBER) console.log(`    Name validation failed: contains digits`);
      return false;
    }

    // Must not be too short (each token at least 2 chars after cleaning)
    for (const token of tokens) {
      const cleanToken = token.replace(/[\'\-]/g, '');
      if (cleanToken.length < 2) {
        if (this.DEBUG_SCRUBBER) console.log(`    Name validation failed: token "${token}" too short`);
        return false;
      }
    }

    if (this.DEBUG_SCRUBBER) console.log(`    Name validation passed: ${tokens.length} tokens, title-case, no stopwords`);
    return true;
  }

  /**
   * Create regex for custom phrase based on match type
   */
  private createCustomPhraseRegex(phrase: string, matchType: string): RegExp {
    switch (matchType) {
      case 'ci':
        return new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      case 'exact':
        return new RegExp('^' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'gi');
      case 'whole_word':
        return new RegExp('\\b' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
      case 'regex':
        return new RegExp(phrase, 'gi');
      default:
        return new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    }
  }

  /**
   * Check if text matches a custom phrase based on match type
   */
  private matchesCustomPhrase(text: string, phrase: string, matchType: string): boolean {
    switch (matchType) {
      case 'ci':
        return text.toLowerCase() === phrase.toLowerCase();
      case 'exact':
        const exactRegex = new RegExp('^' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
        return exactRegex.test(text);
      case 'whole_word':
        const wordRegex = new RegExp('\\b' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
        return wordRegex.test(text);
      case 'regex':
        try {
          const regex = new RegExp(phrase, 'i');
          return regex.test(text);
        } catch {
          return false;
        }
      default:
        return text.toLowerCase() === phrase.toLowerCase();
    }
  }

  /**
   * Check if text is allowlisted
   */
  private isAllowlisted(text: string, allowlist: string[], customPhrases?: any[]): boolean {
    const normalized = text.toLowerCase().trim();
    
    if (this.DEBUG_SCRUBBER) {
      console.log(`[ALLOWLIST_CHECK] Checking: "${normalized}"`);
      console.log(`[ALLOWLIST_CHECK] Old allowlist:`, allowlist);
      console.log(`[ALLOWLIST_CHECK] Custom phrases:`, customPhrases?.filter(p => p.listType === 'allow' && p.enabled));
    }
    
    // Check old allowlist
    if (allowlist.some(entry => entry === normalized)) {
      if (this.DEBUG_SCRUBBER) console.log(`[ALLOWLIST_CHECK] ✓ MATCHED in old allowlist`);
      return true;
    }
    
    // Check custom phrases allowlist
    if (customPhrases) {
      const allowlistPhrases = customPhrases.filter(phrase => phrase.listType === 'allow' && phrase.enabled);
      if (this.DEBUG_SCRUBBER) console.log(`[ALLOWLIST_CHECK] Checking ${allowlistPhrases.length} custom allowlist phrases`);
      
      const match = allowlistPhrases.some(phrase => {
        const phraseText = phrase.phrase.toLowerCase().trim();
        const matches = this.matchesCustomPhrase(normalized, phraseText, phrase.matchType);
        if (this.DEBUG_SCRUBBER) console.log(`[ALLOWLIST_CHECK] Checking against "${phraseText}" (${phrase.matchType}): ${matches}`);
        return matches;
      });
      
      if (this.DEBUG_SCRUBBER) console.log(`[ALLOWLIST_CHECK] ${match ? '✓ MATCHED' : '✗ NO MATCH'} in custom allowlist`);
      return match;
    }
    
    if (this.DEBUG_SCRUBBER) console.log(`[ALLOWLIST_CHECK] ✗ NOT ALLOWLISTED`);
    return false;
  }

  /**
   * Check if match is at word boundaries
   */
  private isBoundarySafe(start: number, matchedText: string, fullText: string): boolean {
    const before = start > 0 ? fullText[start - 1] : '';
    const after = start + matchedText.length < fullText.length ? fullText[start + matchedText.length] : '';
    
    const wordChars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';
    
    // Safe if both sides are not word characters (we're at boundaries)
    return (!wordChars.includes(before) || before === '') && 
           (!wordChars.includes(after) || after === '');
  }

  /**
   * Whether the optional Rampart Smart Scrub model loaded successfully. Used by
   * settings UI to show a non-fatal warning when Smart Scrub is enabled but the
   * model/package could not be loaded (offline, blocked fetch, not installed).
   */
  async isSmartScrubAvailable(): Promise<boolean> {
    return isRampartAvailable();
  }

  /**
   * Check if scrubbing is enabled globally
   */
  isEnabled(): boolean {
    return this.storage.getSettings().enabledGlobally;
  }

  /**
   * Get current privacy settings
   */
  getSettings(): PrivacySettings {
    return this.storage.getSettings();
  }

  /**
   * Update privacy settings
   */
  async updateSettings(updates: Partial<PrivacySettings>): Promise<void> {
    await this.storage.updateSettings(updates);
  }

  /**
   * Add entry to allowlist
   */
  async addToAllowlist(entry: string): Promise<void> {
    await this.storage.addToAllowlist(entry);
  }

  /**
   * Remove entry from allowlist
   */
  async removeFromAllowlist(entry: string): Promise<void> {
    await this.storage.removeFromAllowlist(entry);
  }

  /**
   * Test a specific rule against text
   */
  testRule(rule: PrivacyRule, text: string): Match[] {
    try {
      const regex = new RegExp(rule.pattern, rule.caseInsensitive ? 'gi' : 'g');
      const matches: Match[] = [];
      let match;

      while ((match = regex.exec(text)) !== null) {
        const matchedText = match[0];
        matches.push({
          start: match.index,
          end: match.index + matchedText.length,
          text: matchedText,
          rule,
          type: rule.type,
          rawMatch: matchedText,
          normalizedKey: this.normalizeValue(matchedText, rule.type),
        });
      }

      return matches;
    } catch (error) {
      console.error(`Error testing rule ${rule.id}:`, error);
      return [];
    }
  }
}

// Export singleton instance
export const privacyScrubber = new PrivacyScrubber();
