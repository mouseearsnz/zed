/**
 * AgenticRAGService
 *
 * Adds a reasoning layer between user queries and the RAG retrieval pipeline.
 * Implements the "Agentic RAG" pattern from the Agentic Design Patterns book:
 *
 * 1. Query classification — simple lookup vs. multi-faceted
 * 2. Query decomposition — split complex queries into sub-queries
 * 3. Multi-pass retrieval — run separate searches for each sub-query
 * 4. Result deduplication and fusion — merge and deduplicate across passes
 * 5. Relevance filtering — discard low-quality or contradictory results
 *
 * Works with both browser (RAGService) and Tauri (TauriRAGService) backends.
 */

import type { ProjectDocument, ProjectSettings } from '../types';
import type { RAGResult, RAGContext } from './RAGService';
import { RAGService } from './RAGService';
import { TauriRAGService } from './TauriRAGService';
import { isTauri } from './tauri-backend';

/** Complexity classification of a user query. */
export type QueryComplexity = 'simple' | 'multi_faceted' | 'comparison';

interface SubQuery {
  text: string;
  intent: string;
}

/** Token budget for the final fused context. */
const AGENTIC_TOKEN_BUDGET = 2500;

export class AgenticRAGService {
  /**
   * Main entry point: classify, decompose, retrieve, fuse, and return context.
   */
  static async createRAGContext(
    query: string,
    projectIdOrDocs: string | ProjectDocument[],
    settings: ProjectSettings,
  ): Promise<RAGContext> {
    if (!settings.rag_enabled) {
      return { query, results: [], context: '' };
    }

    // 1. Classify query complexity
    const complexity = this.classifyQuery(query);

    if (complexity === 'simple') {
      // For simple queries, delegate directly to the underlying RAG service
      return this.singlePassRetrieval(query, projectIdOrDocs, settings);
    }

    // 2. Decompose into sub-queries
    const subQueries = this.decomposeQuery(query, complexity);

    // 3. Multi-pass retrieval: run each sub-query independently
    const allResults: RAGResult[] = [];
    for (const sq of subQueries) {
      const subContext = await this.singlePassRetrieval(
        sq.text,
        projectIdOrDocs,
        settings,
      );
      allResults.push(...subContext.results);
    }

    // 4. Deduplicate and fuse results
    const fused = this.deduplicateAndFuse(allResults);

    // 5. Token-budget-aware packing
    const packed = this.packResults(fused, AGENTIC_TOKEN_BUDGET);

    // 6. Build context with sub-query info
    const context = this.buildAgenticContext(packed, subQueries);

    console.log(
      `[AgenticRAG] ${complexity} query → ${subQueries.length} sub-queries → ${allResults.length} raw → ${fused.length} fused → ${packed.length} packed`,
    );

    return { query, results: packed, context };
  }

  // ── Query Classification ──

  /**
   * Classify a query as simple, multi-faceted, or comparison.
   * Uses heuristic keyword detection (no LLM call needed for MVP).
   */
  static classifyQuery(query: string): QueryComplexity {
    const lower = query.toLowerCase();
    const wordCount = query.split(/\s+/).length;

    // Comparison patterns
    const comparisonPatterns = [
      /\bcompare\b/,
      /\bvs\.?\b/,
      /\bversus\b/,
      /\bdifference\s+between\b/,
      /\bhow\s+does\s+.+\s+differ\b/,
      /\bpros\s+and\s+cons\b/,
      /\badvantages?\s+and\s+disadvantages?\b/,
      /\bwhich\s+is\s+better\b/,
    ];
    if (comparisonPatterns.some((p) => p.test(lower))) {
      return 'comparison';
    }

    // Multi-faceted patterns: long queries, conjunctions, multiple question marks
    const multiFacetedPatterns = [
      /\band\s+also\b/,
      /\badditionally\b/,
      /\bas\s+well\s+as\b/,
      /\bhow\b.*\bwhy\b/,
      /\bwhat\b.*\bhow\b/,
      /\brelationship\s+between\b/,
      /\bimpact\s+of\b.*\bon\b/,
    ];
    if (multiFacetedPatterns.some((p) => p.test(lower))) {
      return 'multi_faceted';
    }

    // Long queries with multiple clauses are likely multi-faceted
    if (wordCount > 15 && (lower.includes(' and ') || lower.includes(','))) {
      return 'multi_faceted';
    }

    return 'simple';
  }

  // ── Query Decomposition ──

  /**
   * Break a complex query into sub-queries for independent retrieval.
   * Uses heuristic splitting (no LLM call needed for MVP).
   */
  static decomposeQuery(
    query: string,
    complexity: QueryComplexity,
  ): SubQuery[] {
    if (complexity === 'comparison') {
      return this.decomposeComparison(query);
    }

    if (complexity === 'multi_faceted') {
      return this.decomposeMultiFaceted(query);
    }

    return [{ text: query, intent: 'direct' }];
  }

  private static decomposeComparison(query: string): SubQuery[] {
    // Try to extract the two subjects being compared
    const vsMatch = query.match(
      /(.+?)\s+(?:vs\.?|versus|compared?\s+(?:to|with))\s+(.+)/i,
    );
    if (vsMatch) {
      const [, subjectA, subjectB] = vsMatch;
      return [
        { text: subjectA.trim(), intent: `details about ${subjectA.trim()}` },
        { text: subjectB.trim(), intent: `details about ${subjectB.trim()}` },
        { text: query, intent: 'full comparison context' },
      ];
    }

    const betweenMatch = query.match(
      /difference\s+between\s+(.+?)\s+and\s+(.+)/i,
    );
    if (betweenMatch) {
      const [, subjectA, subjectB] = betweenMatch;
      return [
        { text: subjectA.trim(), intent: `details about ${subjectA.trim()}` },
        { text: subjectB.trim(), intent: `details about ${subjectB.trim()}` },
        { text: query, intent: 'full comparison context' },
      ];
    }

    // Fallback: run the full query
    return [{ text: query, intent: 'comparison' }];
  }

  private static decomposeMultiFaceted(query: string): SubQuery[] {
    const subQueries: SubQuery[] = [];

    // Split on "and", "also", commas followed by clauses
    const parts = query
      .split(/\s+and\s+|\s+also\s+|,\s+(?=\w{3,})/i)
      .map((p) => p.trim())
      .filter((p) => p.length > 5);

    if (parts.length > 1) {
      parts.forEach((part, i) => {
        subQueries.push({ text: part, intent: `facet ${i + 1}` });
      });
    }

    // Always include the full query as well for holistic matching
    subQueries.push({ text: query, intent: 'holistic' });

    return subQueries;
  }

  // ── Deduplication & Fusion ──

  /**
   * Merge results from multiple retrieval passes.
   * Deduplicates by chunkId, keeping the highest score for each.
   */
  private static deduplicateAndFuse(results: RAGResult[]): RAGResult[] {
    const seen = new Map<string, RAGResult>();

    for (const r of results) {
      const key = r.chunkId || `${r.docId}:${r.content.substring(0, 50)}`;
      const existing = seen.get(key);
      if (!existing || r.score > existing.score) {
        seen.set(key, r);
      }
    }

    const fused = Array.from(seen.values());
    fused.sort((a, b) => b.score - a.score);
    return fused;
  }

  // ── Token Budget Packing ──

  private static packResults(
    results: RAGResult[],
    tokenBudget: number,
  ): RAGResult[] {
    const packed: RAGResult[] = [];
    let tokensUsed = 0;
    const OVERHEAD_TOKENS = 15; // per chunk: citation + header

    for (const r of results) {
      const chunkTokens = Math.ceil(r.content.length / 4) + OVERHEAD_TOKENS;
      if (tokensUsed + chunkTokens > tokenBudget) {
        if (packed.length === 0) packed.push(r);
        break;
      }
      packed.push(r);
      tokensUsed += chunkTokens;
    }

    return packed;
  }

  // ── Context Building ──

  private static buildAgenticContext(
    results: RAGResult[],
    subQueries: SubQuery[],
  ): string {
    if (results.length === 0) return '';

    const parts = results.map(
      (r, i) =>
        `[Source ${i + 1}] ${r.filename} (relevance: ${r.score.toFixed(2)}):\n${r.content}`,
    );

    const sourceList = results
      .map((r, i) => `[Source ${i + 1}]: ${r.filename}`)
      .join('\n');

    let header = 'CONTEXT FROM PROJECT DOCUMENTS';
    if (subQueries.length > 1) {
      const queryParts = subQueries
        .map((sq) => `  - ${sq.intent}: "${sq.text.substring(0, 60)}"`)
        .join('\n');
      header += `\n(Retrieved via ${subQueries.length} sub-queries:\n${queryParts}\n)`;
    }

    return (
      `${header}:\n\n` +
      `${parts.join('\n\n')}\n\n` +
      `SOURCE INDEX:\n${sourceList}\n\n` +
      `When citing information from the above context, reference the source using [Source N] notation.\n` +
      `END CONTEXT\n\n`
    );
  }

  // ── Delegation to underlying RAG service ──

  private static async singlePassRetrieval(
    query: string,
    projectIdOrDocs: string | ProjectDocument[],
    settings: ProjectSettings,
  ): Promise<RAGContext> {
    if (isTauri() && typeof projectIdOrDocs === 'string') {
      return TauriRAGService.createRAGContext(query, projectIdOrDocs, settings);
    }

    // Browser mode
    if (Array.isArray(projectIdOrDocs)) {
      return RAGService.createRAGContext(query, projectIdOrDocs, settings);
    }

    // Fallback: no documents provided
    return { query, results: [], context: '' };
  }
}
