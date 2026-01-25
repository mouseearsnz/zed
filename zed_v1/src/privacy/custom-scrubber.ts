import { CustomPhraseRule, ScrubResult, MatchType } from "./types";

// Re-export CustomPhraseRule for other modules
export type { CustomPhraseRule };

// Helper: apply allowlist protection
export function applyAllowlistProtection(input: string, allowRules: CustomPhraseRule[]): {
  protectedText: string;
  restoreMap: Record<string, string>;
} {
  if (!allowRules || allowRules.length === 0) {
    return { protectedText: input, restoreMap: {} };
  }
  
  let protectedText = input;
  const restoreMap: Record<string, string> = {};
  
  // Replace allowlist matches with placeholders
  for (let i = 0; i < allowRules.length; i++) {
    const rule = allowRules[i];
    if (!rule.enabled) continue;
    
    let match: RegExp;
    switch (rule.matchType) {
      case "ci":
        match = new RegExp(rule.phrase, "gi");
        break;
      case "exact":
        match = new RegExp("\\\\b" + rule.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
        break;
      case "whole_word":
        match = new RegExp("\\\\b" + rule.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
        break;
      case "regex":
        try {
          match = new RegExp(rule.phrase, "gi");
        } catch {
          console.error("Invalid regex in custom rule:", rule.phrase);
          continue;
        }
        break;
      default:
        match = new RegExp(rule.phrase, "gi");
        break;
    }
    
    const placeholder = "__ALLOW_" + i + "__";
    protectedText = protectedText.replace(match, placeholder);
    restoreMap[placeholder] = rule.phrase;
  }
  
  return { protectedText, restoreMap };
}

// Helper: restore allowlisted phrases
export function restoreAllowlist(text: string, restoreMap: Record<string, string>): string {
  let restoredText = text;
  for (const [placeholder, original] of Object.entries(restoreMap)) {
    const pattern = placeholder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b";
    restoredText = restoredText.replace(new RegExp(pattern, "g"), original);
  }
  return restoredText;
}

// Helper: apply blocklist redaction
export function applyBlocklistRedaction(input: string, blockRules: CustomPhraseRule[]): ScrubResult {
  if (!blockRules || blockRules.length === 0) {
    return { text: input, redactionsApplied: 0 };
  }
  
  let redactionsApplied = 0;
  let processedText = input;
  const breakdown: Record<string, number> = {};
  
  // Replace blocklist matches with tokens
  for (let i = 0; i < blockRules.length; i++) {
    const rule = blockRules[i];
    if (!rule.enabled) continue;
    
    let match: RegExp;
    switch (rule.matchType) {
      case "ci":
        match = new RegExp(rule.phrase, "gi");
        break;
      case "exact":
        match = new RegExp("\\\\b" + rule.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
        break;
      case "whole_word":
        match = new RegExp("\\\\b" + rule.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g");
        break;
      case "regex":
        try {
          match = new RegExp(rule.phrase, "gi");
        } catch {
          console.error("Invalid regex in custom rule:", rule.phrase);
          continue;
        }
        break;
      default:
        match = new RegExp(rule.phrase, "gi");
        break;
    }
    
    const replacement = "[" + rule.name + "]";
    processedText = processedText.replace(match, replacement);
    redactionsApplied++;
    
    // Track breakdown by token name
    breakdown[rule.name] = (breakdown[rule.name] || 0) + 1;
  }
  
  return { text: processedText, redactionsApplied, breakdown };
}

// Main scrubbing pipeline for custom phrases
export function scrubWithCustomPhrases(
  input: string, 
  allowRules: CustomPhraseRule[], 
  blockRules: CustomPhraseRule[]
): ScrubResult {
  // Step 1: Apply allowlist protection first
  const { protectedText, restoreMap } = applyAllowlistProtection(input, allowRules);
  
  // Step 2: Apply blocklist redaction last
  const finalResult = applyBlocklistRedaction(protectedText, blockRules);
  
  // Safe logging (dev only)
  const allowProtected = allowRules.filter(r => r.enabled).length;
  const blockApplied = blockRules.filter(r => r.enabled).length;
  
  if (process.env.NODE_ENV === "development") {
    console.log("[SCRUB_CUSTOM]", {
      allowProtected,
      blockApplied,
      breakdown: finalResult.breakdown
    });
  }
  
  return finalResult;
}
