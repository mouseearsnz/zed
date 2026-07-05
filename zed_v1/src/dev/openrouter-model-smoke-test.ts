/**
 * OpenRouter Smoke Test - In-App Testing Utility
 *
 * HOW TO RUN (dev mode, browser console):
 *   await window.xedSmokeTestOpenRouter()                      // tests first 10 models
 *   await window.xedSmokeTestOpenRouter({ limit: 5 })          // tests first 5 models
 *   await window.xedSmokeTestOpenRouter({ confirmAll: true })  // tests every model (asks to confirm)
 *   await window.xedSmokeTestOpenRouter({ onlyFree: true })    // only ":free" models
 *   await window.xedSmokeTestOpenRouter({ models: ['openai/gpt-4o-mini'] })
 *   await window.xedSmokeTestOpenRouter({ maxTokens: 200 })      // raise the output cap (default 20)
 *
 * Sends the literal string "hello" to each model with max_tokens: 20 (by
 * default) and temperature: 0, and reports PASS/FAIL per model. Never logs
 * the API key.
 *
 * ── KNOWN LIMITATIONS (as of 2026-07-05 full-catalogue run, 340 models) ──
 *
 * A single-turn "hello" chat completion is not a valid test shape for every
 * model OpenRouter lists. The following ~30 models are expected to FAIL for
 * structural reasons unrelated to this tool or to max_tokens — they are not
 * regressions and don't need chasing with a bigger token budget:
 *
 * Non-text-modality models (need image/audio-specific request params, e.g.
 * `modalities`/`audio`/image-gen tool calls — a plain chat completion is the
 * wrong request shape entirely):
 *   - google/lyria-3-clip-preview, google/lyria-3-pro-preview  (music/audio gen)
 *   - openai/gpt-5-image, openai/gpt-5-image-mini              (image gen)
 *   - openai/gpt-audio, openai/gpt-audio-mini                  (audio in/out)
 *   - google/gemini-3-pro-image                                (image gen; flaky — the
 *     "-preview" sibling sometimes passes)
 *
 * Agentic / tool-scaffolded models (designed for multi-step tool-use loops,
 * e.g. deep web research — a bare prompt with no tools attached is a
 * structural mismatch, not a token-budget problem):
 *   - openai/o3-deep-research, openai/o4-mini-deep-research
 *   - perplexity/sonar-deep-research
 *   - relace/relace-apply-3            (expects a structured code-diff payload)
 *
 * Free-tier rate limiting (429) — shared OpenRouter quota for `:free` models,
 * not a real model problem; can flip pass/fail run to run depending on
 * global traffic:
 *   - cognitivecomputations/dolphin-mistral-24b-venice-edition:free
 *   - google/gemma-4-26b-a4b-it:free, google/gemma-4-31b-it:free
 *   - meta-llama/llama-3.2-3b-instruct:free, meta-llama/llama-3.3-70b-instruct:free
 *   - nousresearch/hermes-3-llama-3.1-405b:free
 *   - openai/gpt-oss-120b:free
 *   - qwen/qwen3-coder:free, qwen/qwen3-next-80b-a3b-instruct:free
 *
 * Hard timeouts / unresponsive route (consistently hit the 30s cap across
 * repeated runs — looks like a dead or deprecated upstream route):
 *   - inflection/inflection-3-pi, inflection/inflection-3-productivity
 *
 * Stale catalogue entries (`/models` lists them but OpenRouter 404s the
 * actual request — deprecated/renamed IDs the catalogue hasn't pruned):
 *   - allenai/olmo-3-32b-think
 *   - openai/gpt-4-turbo-preview
 *
 * Persistent generic provider errors, independent of token budget (likely
 * gated behind provider-specific account access/BYOK on OpenRouter, or
 * reject the plain chat-completion shape outright):
 *   - aion-labs/aion-1.0, aion-labs/aion-1.0-mini
 *   - arcee-ai/coder-large, arcee-ai/virtuoso-large
 *
 * Apparent non-determinism / OpenRouter provider-routing variance (flipped
 * pass/fail between identical runs with only the token budget changed —
 * OpenRouter multi-routes a single model ID across upstream compute
 * providers, so behavior can vary run to run):
 *   - z-ai/glm-4.6
 *   - rekaai/reka-flash-3
 *
 * Everything else that failed in testing (e.g. deepseek/deepseek-r1-0528,
 * openai/gpt-5-nano, openai/o3-mini-high, qwen/qwen3.5-9b,
 * qwen/qwen3.6-35b-a3b, z-ai/glm-4.7-flash, arcee-ai/trinity-mini) returned
 * empty content even at max_tokens: 200 and may just need a larger budget
 * (worth retrying at maxTokens: 500 before writing off) — these are NOT
 * included above since they aren't confirmed structural.
 */

import { OpenRouterClient } from '../services/model-clients/openrouter-client';
import { ApiKeysManager } from '../services/api-keys-v2';
import { TauriApiKeysManager } from '../services/TauriApiKeysManager';
import { isTauri } from '../services/tauri-backend';

const TEST_MESSAGE = 'hello';
const REQUEST_TIMEOUT_MS = 30000;
const REQUEST_DELAY_MS = 500;
const DEFAULT_LIMIT = 10;
const DEFAULT_MAX_TOKENS = 20;

type OpenRouterSmokeTestStatus = 'PASS' | 'FAIL' | 'SKIPPED';

interface OpenRouterSmokeTestOptions {
  confirmAll?: boolean;
  limit?: number;
  onlyFree?: boolean;
  models?: string[];
  maxTokens?: number;
}

interface OpenRouterModelResult {
  model: string;
  status: OpenRouterSmokeTestStatus;
  durationMs: number;
  error?: string;
}

interface OpenRouterSmokeTestReport {
  startedAt: string;
  finishedAt: string;
  totalDurationMs: number;
  totalTested: number;
  passed: number;
  failed: number;
  skipped: number;
  results: OpenRouterModelResult[];
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); }
    );
  });
}

function emptyReport(skippedModels: string[] = [], reason: string = 'Not run'): OpenRouterSmokeTestReport {
  const now = new Date().toISOString();
  return {
    startedAt: now,
    finishedAt: now,
    totalDurationMs: 0,
    totalTested: 0,
    passed: 0,
    failed: 0,
    skipped: skippedModels.length,
    results: skippedModels.map(model => ({ model, status: 'SKIPPED', durationMs: 0, error: reason })),
  };
}

async function xedSmokeTestOpenRouter(options: OpenRouterSmokeTestOptions = {}): Promise<OpenRouterSmokeTestReport> {
  const startedAt = new Date();
  console.log('🚀 Starting OpenRouter Smoke Test...');
  console.log('========================================');

  // 1. Load the saved OpenRouter API key (OS keychain in Tauri, localStorage in browser)
  const apiKey = isTauri()
    ? await TauriApiKeysManager.getApiKey('openrouter')
    : ApiKeysManager.getApiKeys().openrouter?.key;
  if (!apiKey) {
    console.error('❌ No OpenRouter API key configured. Add one in Settings first.');
    return emptyReport();
  }

  const client = new OpenRouterClient(apiKey);
  const maxTokens = typeof options.maxTokens === 'number' && options.maxTokens > 0
    ? options.maxTokens
    : DEFAULT_MAX_TOKENS;

  // 2. Load the available OpenRouter model list (unless an explicit list was given)
  let candidates: string[];
  if (options.models && options.models.length > 0) {
    candidates = [...options.models];
  } else {
    console.log('📋 Fetching OpenRouter model catalogue...');
    candidates = await client.getAvailableModels(apiKey);
    if (options.onlyFree) {
      candidates = candidates.filter(id => id.endsWith(':free'));
    }
  }

  if (candidates.length === 0) {
    console.warn('⚠️ No OpenRouter models found to test.');
    return emptyReport();
  }

  // 3. Safety/cost controls: cap to a small default unless the caller opts in to more.
  let toRun = candidates;
  let skippedModels: string[] = [];

  if (typeof options.limit === 'number') {
    toRun = candidates.slice(0, Math.max(0, options.limit));
    skippedModels = candidates.slice(toRun.length);
  } else if (!options.confirmAll) {
    toRun = candidates.slice(0, DEFAULT_LIMIT);
    skippedModels = candidates.slice(DEFAULT_LIMIT);
    if (skippedModels.length > 0) {
      console.warn(
        `⚠️ Defaulting to the first ${DEFAULT_LIMIT} of ${candidates.length} models to limit cost. ` +
        `Pass { confirmAll: true } to test all, or { limit: N } to choose how many.`
      );
    }
  } else {
    // confirmAll is true with no explicit limit — confirm before burning through the whole catalogue.
    const proceed = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm(`This will send test requests to all ${candidates.length} OpenRouter models. This may incur API costs. Continue?`)
      : true;
    if (!proceed) {
      console.warn('❌ Smoke test cancelled by user.');
      return emptyReport(candidates, 'User declined confirmation');
    }
  }

  console.log(
    `📋 Testing ${toRun.length} of ${candidates.length} available models` +
    (skippedModels.length ? ` (${skippedModels.length} skipped)` : '')
  );
  console.log('');

  const results: OpenRouterModelResult[] = [];

  for (let i = 0; i < toRun.length; i++) {
    const model = toRun[i];
    console.log(`[${i + 1}/${toRun.length}] Testing ${model}...`);

    const modelStart = Date.now();
    try {
      const response: any = await withTimeout(
        client.sendMessage(
          [{ role: 'user', content: TEST_MESSAGE }],
          apiKey,
          { model, max_tokens: maxTokens, temperature: 0 }
        ),
        REQUEST_TIMEOUT_MS
      );

      const text = typeof response === 'string' ? response : response?.text;
      const durationMs = Date.now() - modelStart;

      if (text && text.trim().length > 0) {
        results.push({ model, status: 'PASS', durationMs });
        console.log(`  ✅ PASS (${durationMs}ms)`);
      } else {
        results.push({ model, status: 'FAIL', durationMs, error: 'Empty response' });
        console.log(`  ❌ FAIL (${durationMs}ms) — empty response`);
      }
    } catch (error) {
      const durationMs = Date.now() - modelStart;
      const message = error instanceof Error ? error.message : String(error);
      results.push({ model, status: 'FAIL', durationMs, error: message });
      console.log(`  ❌ FAIL (${durationMs}ms) — ${message}`);
    }

    if (i < toRun.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  for (const model of skippedModels) {
    results.push({ model, status: 'SKIPPED', durationMs: 0, error: 'Not run (cost/limit control)' });
  }

  const finishedAt = new Date();
  const passed = results.filter(r => r.status === 'PASS').length;
  const failed = results.filter(r => r.status === 'FAIL').length;
  const skipped = results.filter(r => r.status === 'SKIPPED').length;

  const report: OpenRouterSmokeTestReport = {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    totalDurationMs: finishedAt.getTime() - startedAt.getTime(),
    totalTested: toRun.length,
    passed,
    failed,
    skipped,
    results,
  };

  console.log('');
  console.log('========================================');
  console.log('🏁 OPENROUTER SMOKE TEST COMPLETE');
  console.table(results);
  console.log(
    `Summary: ${report.totalTested} tested, ${passed} passed, ${failed} failed, ${skipped} skipped. ` +
    `Total duration: ${report.totalDurationMs}ms`
  );

  return report;
}

// Expose on window in development only
if (process.env.NODE_ENV === 'development' || window.location.hostname === 'localhost') {
  (window as any).xedSmokeTestOpenRouter = xedSmokeTestOpenRouter;
  console.log('🔧 OpenRouter Smoke Test loaded. Run: await window.xedSmokeTestOpenRouter({ limit: 5 })');
  console.log('   To raise the output cap for reasoning models: { maxTokens: 200 }');
}

export type {
  OpenRouterSmokeTestOptions,
  OpenRouterModelResult,
  OpenRouterSmokeTestReport,
  OpenRouterSmokeTestStatus,
};
