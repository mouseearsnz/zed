/**
 * Adapter for Rampart (https://github.com/nationaldesignstudio/rampart), an optional
 * local, contextual PII detector used as a "Smart Scrub" second pass after Xed's
 * deterministic scrubber (see scrubber.ts). Rampart combines a small ONNX
 * token-classification model with its own deterministic layer, running entirely
 * on-device (no network calls with user text - the classifier weights are the only
 * thing ever fetched, and only from Hugging Face's CDN, never with prompt content).
 *
 * IMPORTANT - Rampart is defence-in-depth, not a perfect privacy guarantee. It is a
 * probabilistic model: it can miss PII (false negatives) or over-redact (false
 * positives), and its authors document known gaps (e.g. non-Latin-script names).
 * It never overrides Xed's deterministic tier/regex rules - on any conflict or
 * overlap, the deterministic result always wins (see scrubber.ts).
 *
 * Rampart is released under CC BY 4.0 by National Design Studio. See
 * THIRD_PARTY_NOTICES.md for the required attribution.
 */

import type { PrivacyType } from './types';

// Mirrors PrivacyScrubber.DEBUG_SCRUBBER - flip both together when debugging locally.
// Intentionally not read from settings so Smart Scrub never logs raw PII in prod.
const DEBUG_RAMPART = false;

/** A Rampart detection, already normalised to Xed's own privacy categories. */
export interface RampartCandidateSpan {
  start: number;
  end: number;
  rawMatch: string;
  type: PrivacyType;
  /** Original Rampart label(s), kept for debugging/audit (e.g. "GIVEN_NAME+SURNAME"). */
  rampartLabel: string;
  score: number;
}

/** Minimal shape scrubber.ts needs to dedupe candidates against - avoids coupling
 *  the adapter to Xed's internal Match/RedactionSpan types. */
export interface ExistingSpanRange {
  start: number;
  end: number;
}

// Rampart's PiiLabel vocabulary, duplicated here (rather than imported) so this file
// still type-checks even when the optional package isn't installed yet.
type RampartPiiLabel =
  | 'SSN' | 'CREDIT_CARD' | 'IP_ADDRESS'
  | 'GIVEN_NAME' | 'SURNAME' | 'EMAIL' | 'PHONE' | 'URL'
  | 'TAX_ID' | 'BANK_ACCOUNT' | 'ROUTING_NUMBER' | 'GOVERNMENT_ID' | 'PASSPORT' | 'DRIVERS_LICENSE'
  | 'BUILDING_NUMBER' | 'STREET_NAME' | 'SECONDARY_ADDRESS' | 'CITY' | 'STATE' | 'ZIP_CODE';

interface RampartSpan {
  readonly start: number;
  readonly end: number;
  readonly label: RampartPiiLabel;
  readonly score: number;
  readonly source: 'heuristic' | 'ner';
  readonly text: string;
}

/**
 * Maps Rampart's entity vocabulary onto Xed's existing PrivacyType categories.
 * `null` means either there's no equivalent Xed category (URL - Xed doesn't treat
 * bare URLs as PII today) or Rampart's own default policy already keeps it as
 * coarse, non-redacted geography (CITY/STATE/ZIP_CODE) - both are intentionally
 * left untouched rather than forced into a category that doesn't fit.
 */
const LABEL_MAP: Record<RampartPiiLabel, PrivacyType | null> = {
  SSN: 'ID_NUMBER',
  CREDIT_CARD: 'CREDIT_CARD',
  IP_ADDRESS: 'IP_ADDRESS',
  GIVEN_NAME: 'NAME',
  SURNAME: 'NAME',
  EMAIL: 'EMAIL',
  PHONE: 'PHONE',
  URL: null,
  TAX_ID: 'ID_NUMBER',
  BANK_ACCOUNT: 'BANK_ACCOUNT',
  ROUTING_NUMBER: 'BANK_ACCOUNT',
  GOVERNMENT_ID: 'ID_NUMBER',
  PASSPORT: 'PASSPORT',
  DRIVERS_LICENSE: 'ID_NUMBER',
  BUILDING_NUMBER: 'ADDRESS',
  STREET_NAME: 'ADDRESS',
  SECONDARY_ADDRESS: 'ADDRESS',
  CITY: null,
  STATE: null,
  ZIP_CODE: null
};

// Types whose adjacent Rampart spans should collapse into a single Xed span/token,
// e.g. GIVEN_NAME + SURNAME -> one [NAME_1] rather than [NAME_1] [NAME_2], matching
// how Xed's own regex rules already emit one NAME/ADDRESS span per full match.
const MERGE_ADJACENT_TYPES = new Set<PrivacyType>(['NAME', 'ADDRESS']);
// Spans of a mergeable type are joined only if separated by nothing more than a
// couple of whitespace/comma characters, so unrelated names/addresses in the same
// message never get fused into one span.
const MERGEABLE_GAP = /^[\s,]{0,2}$/;

type RampartModule = typeof import('@nationaldesignstudio/rampart');

let modulePromise: Promise<RampartModule> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let classifierPromise: Promise<any> | null = null;
// Tracked separately from DEBUG_RAMPART: this is a one-time, PII-free heads-up
// that Smart Scrub silently fell back to deterministic-only scrubbing, shown
// regardless of debug mode so the failure is never completely invisible.
let hasWarnedUnavailable = false;

function log(...args: unknown[]): void {
  if (DEBUG_RAMPART) console.log('[Rampart]', ...args);
}

function warnUnavailableOnce(error: unknown): void {
  if (hasWarnedUnavailable) return;
  hasWarnedUnavailable = true;
  console.warn(
    '[Rampart] Smart Scrub could not load the local enhanced-detection model. ' +
      'Falling back to Xed\'s deterministic scrubber only - your message is still scrubbed, ' +
      'just without the enhanced pass.',
    error
  );
}

/** Dynamic import so the optional (and large) dependency never lands in the main
 *  bundle unless Smart Scrub is actually enabled and used. */
function loadModule(): Promise<RampartModule> {
  if (!modulePromise) {
    modulePromise = import('@nationaldesignstudio/rampart');
  }
  return modulePromise;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadClassifier(): Promise<any> {
  if (!classifierPromise) {
    const start = performance.now();
    // Non-PII diagnostics only (model id / device / timing) - safe to log
    // unconditionally so a failed load is never silent in a packaged build
    // where DEBUG_RAMPART/devtools aren't available.
    console.info(
      '[Rampart] loading classifier: model=nationaldesignstudio/rampart (remote, huggingface.co) ' +
        'runtime=onnxruntime-web wasm (bundled + https://cdn.jsdelivr.net) device=wasm'
    );
    classifierPromise = loadModule()
      // Xed's privacy scrubber runs in the Tauri webview (a browser context, not
      // Node), so the ONNX runtime backend must be "wasm" (universally supported)
      // or "webgpu" - "cpu" is a Node-only device and fails immediately here.
      .then((rampart) => rampart.loadNerClassifier({ device: 'wasm' }))
      .then((classifier) => {
        console.info(`[Rampart] classifier ready in ${(performance.now() - start).toFixed(0)}ms`);
        return classifier;
      })
      .catch((error) => {
        // Let the next call retry (e.g. user toggled the setting off/on again,
        // or connectivity to fetch the model weights recovered).
        classifierPromise = null;
        console.error(
          `[Rampart] classifier init failed after ${(performance.now() - start).toFixed(0)}ms`,
          error
        );
        warnUnavailableOnce(error);
        throw error;
      });
  }
  return classifierPromise;
}

/**
 * Best-effort availability check. Never throws - callers (e.g. the Smart Scrub
 * settings toggle) use this to show a non-fatal warning when the model can't be
 * loaded, without blocking anything.
 */
export async function isRampartAvailable(): Promise<boolean> {
  try {
    await loadClassifier();
    return true;
  } catch (error) {
    log('unavailable:', error);
    return false;
  }
}

function textBetween(text: string, prevEnd: number, nextStart: number): string {
  return text.slice(prevEnd, nextStart);
}

/**
 * Merge adjacent same-type spans (e.g. GIVEN_NAME + SURNAME) into one, so the
 * eventual Xed token matches the single-span style of the deterministic rules.
 * Exported (pure, no model/network dependency) so it can be unit tested directly -
 * see rampartAdapter.test.ts.
 */
export function mergeAdjacent(spans: RampartCandidateSpan[], text: string): RampartCandidateSpan[] {
  const merged: RampartCandidateSpan[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.type === span.type &&
      MERGE_ADJACENT_TYPES.has(span.type) &&
      MERGEABLE_GAP.test(textBetween(text, prev.end, span.start))
    ) {
      merged[merged.length - 1] = {
        ...prev,
        end: span.end,
        rawMatch: text.slice(prev.start, span.end),
        rampartLabel: `${prev.rampartLabel}+${span.rampartLabel}`,
        score: Math.min(prev.score, span.score)
      };
      continue;
    }
    merged.push(span);
  }
  return merged;
}

/**
 * Run Rampart's full detection pipeline (heuristics + contextual NER) over `text`
 * and return candidates already normalised into Xed's PrivacyType vocabulary.
 * Returns an empty array - never throws - if the model/package is unavailable, so
 * callers can always fall back to deterministic-only scrubbing.
 */
export async function detectWithRampart(text: string): Promise<RampartCandidateSpan[]> {
  if (!text || !text.trim()) return [];

  let rampart: RampartModule;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let classifier: any;
  try {
    rampart = await loadModule();
    classifier = await loadClassifier();
  } catch (error) {
    log('detection skipped - failed to load model/package:', error);
    return [];
  }

  try {
    const heuristicSpans: RampartSpan[] = rampart.detectHeuristics(text) as RampartSpan[];
    const premasked = rampart.premask(text, heuristicSpans);
    const maskedSpans = (await rampart.detectNer(premasked.masked, classifier)) as RampartSpan[];

    const contextualSpans: RampartSpan[] = [];
    for (const span of maskedSpans) {
      const projected = rampart.projectMaskedSpan(span, text, premasked) as RampartSpan | null;
      if (projected !== null) contextualSpans.push(projected);
    }

    const disjoint = rampart.mergeSpans([...heuristicSpans, ...contextualSpans]) as RampartSpan[];

    const normalised: RampartCandidateSpan[] = [];
    for (const span of disjoint) {
      const type = LABEL_MAP[span.label];
      if (!type) continue; // unmapped, or intentionally kept (URL / CITY / STATE / ZIP_CODE)
      normalised.push({
        start: span.start,
        end: span.end,
        rawMatch: span.text,
        type,
        rampartLabel: span.label,
        score: span.score
      });
    }
    normalised.sort((a, b) => a.start - b.start);

    return mergeAdjacent(normalised, text);
  } catch (error) {
    log('detection failed for this message, falling back to deterministic scrub only:', error);
    return [];
  }
}

/**
 * Drop any candidate that overlaps a span the deterministic scrubber already
 * produced, so nothing is ever redacted twice. Pure geometry, no model/network
 * dependency - exported so it can be unit tested directly (see rampartAdapter.test.ts).
 */
export function filterOverlapping(
  candidates: readonly RampartCandidateSpan[],
  existingSpans: readonly ExistingSpanRange[]
): RampartCandidateSpan[] {
  if (existingSpans.length === 0) return [...candidates];
  return candidates.filter(
    (candidate) => !existingSpans.some((existing) => candidate.start < existing.end && candidate.end > existing.start)
  );
}

/**
 * The adapter's main entry point for the scrub pipeline: detect with Rampart, then
 * drop any candidate that overlaps a span the deterministic scrubber already
 * produced (`existingSpans`) so nothing is redacted twice. It does not know about
 * allowlist/blocklist or settings; scrubber.ts applies those (and always has final
 * say) on the candidates this returns.
 */
export async function applyRampartScrub(
  text: string,
  existingSpans: readonly ExistingSpanRange[] = []
): Promise<RampartCandidateSpan[]> {
  const candidates = await detectWithRampart(text);
  if (candidates.length === 0) return [];

  return filterOverlapping(candidates, existingSpans);
}
