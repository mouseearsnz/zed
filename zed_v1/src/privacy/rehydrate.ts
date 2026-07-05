// Local-only rehydration utilities.
//
// Rehydration restores original sensitive values into already-redacted text for
// on-screen display ONLY. It must never run before a prompt is sent to an AI
// provider, must never be triggered automatically, and must never be logged.
// The redaction map that powers it lives in local component state and is never
// transmitted anywhere - see ProjectChatArea.tsx for where it's attached to
// messages after a scrub.

import { RedactionSpan } from './types';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds a placeholder -> original-value map (e.g. "[EMAIL_1]" -> "person@example.com") from scrubber spans. */
export function buildRedactionMap(spans: RedactionSpan[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const span of spans) {
    map[span.token] = span.rawMatch;
  }
  return map;
}

/**
 * Replaces known placeholder tokens in `redactedText` with their original values
 * from `redactionMap`. Only exact keys from the map are replaced - unmatched or
 * unrecognised placeholder-like text is left untouched. Safe against special
 * regex characters in the placeholders/values and against repeated placeholders.
 */
export function rehydrateText(redactedText: string, redactionMap: Record<string, string> | undefined): string {
  if (!redactedText || !redactionMap) return redactedText;

  const placeholders = Object.keys(redactionMap);
  if (placeholders.length === 0) return redactedText;

  // Longest-first so a placeholder that's a prefix of another (unlikely, but
  // cheap to guard against) can't shadow the more specific match.
  const sortedPlaceholders = [...placeholders].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(sortedPlaceholders.map(escapeRegExp).join('|'), 'g');

  return redactedText.replace(pattern, (match) =>
    Object.prototype.hasOwnProperty.call(redactionMap, match) ? redactionMap[match] : match
  );
}

/** True if any known placeholder from the map actually appears in the text - used to decide whether to show the Rehydrate control at all. */
export function hasRehydratablePlaceholders(text: string, redactionMap: Record<string, string> | undefined): boolean {
  if (!text || !redactionMap) return false;
  return Object.keys(redactionMap).some((placeholder) => text.includes(placeholder));
}
