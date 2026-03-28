/**
 * TauriRAGService
 *
 * RAG service backed by Rust ONNX embeddings + SQLite hybrid search.
 * Features:
 * - Hybrid search: FTS5 BM25 keyword + cosine semantic similarity
 * - Token-budget-aware context packing
 * - Metadata re-ranking: pinned doc boost, recency weighting
 * - Citation markers for LLM attribution
 *
 * Used when running inside Tauri; falls back to RAGService in browser mode.
 */

import {
  isTauri,
  embedQuery,
  indexDocument,
  hybridSearchChunks,
  IndexResult,
  ScoredChunk,
} from './tauri-backend';
import type { ProjectDocument, ProjectSettings } from '../types';
import type { RAGResult, RAGContext } from './RAGService';

/** Default token budget for RAG context (prevents context window overflow). */
const DEFAULT_RAG_TOKEN_BUDGET = 2000;

/** Boost multiplier applied to pinned documents during re-ranking. */
const PINNED_BOOST = 1.25;

/** Maximum recency boost (applied to documents created within last 7 days). */
const RECENCY_BOOST_MAX = 1.1;
const RECENCY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export class TauriRAGService {
  /**
   * Index a document: extract text → chunk → embed → store in Rust DB.
   */
  static async processAndIndexDocument(
    projectId: string,
    doc: ProjectDocument,
  ): Promise<IndexResult | null> {
    if (!isTauri()) return null;

    try {
      const content = await this.getDocumentContent(doc);
      if (!content || content.length < 10) {
        console.log(`[TauriRAG] Skipping empty/tiny document: ${doc.filename}`);
        return null;
      }

      const result = await indexDocument(
        projectId,
        doc.filename,
        content,
        doc.filename.split('.').pop() || 'text',
      );

      console.log(
        `[TauriRAG] Indexed "${doc.filename}": ${result.chunks_created} chunks, ${result.chunks_embedded} embedded`,
      );
      return result;
    } catch (error) {
      console.error(`[TauriRAG] Failed to index "${doc.filename}":`, error);
      return null;
    }
  }

  /**
   * Create RAG context using hybrid search + metadata re-ranking + token budget.
   */
  static async createRAGContext(
    query: string,
    projectId: string,
    settings: ProjectSettings,
  ): Promise<RAGContext> {
    if (!isTauri() || !settings.rag_enabled) {
      return { query, results: [], context: '' };
    }

    try {
      // 1. Embed the query via Rust ONNX model
      const queryEmbedding = await embedQuery(query);

      // 2. Hybrid search: FTS5 BM25 keyword + cosine semantic (0.6 semantic weight)
      const topK = (settings.top_n || 5) * 2; // Fetch extra for re-ranking headroom
      const threshold = settings.similarity_threshold || 0.15;
      const scored = await hybridSearchChunks(
        projectId,
        query,
        queryEmbedding,
        topK,
        threshold,
        0.6, // semantic_weight: 60% semantic, 40% keyword
      );

      // 3. Apply metadata re-ranking (pinned boost, recency)
      const reranked = this.applyMetadataReranking(scored);

      // 4. Token-budget-aware packing
      const tokenBudget = DEFAULT_RAG_TOKEN_BUDGET;
      const packed = this.packWithTokenBudget(reranked, tokenBudget);

      // 5. Map to RAGResult[] with citation info
      const results: RAGResult[] = packed.map((sc) => ({
        content: sc.chunk.content,
        filename: sc.document_filename,
        score: sc.score,
        docId: sc.chunk.document_id,
        chunkId: sc.chunk.id,
      }));

      // 6. Build context string with citation markers
      const context = this.buildContextWithCitations(results);

      console.log(
        `[TauriRAG] Query "${query.substring(0, 40)}…" → ${scored.length} raw → ${packed.length} packed (budget: ${tokenBudget} tokens)`,
      );

      return { query, results, context };
    } catch (error) {
      console.error('[TauriRAG] createRAGContext failed:', error);
      return { query, results: [], context: '' };
    }
  }

  // ── P2: Metadata Re-ranking ──

  /**
   * Apply pinned-doc boost and recency weighting to scored chunks.
   * Re-sorts by adjusted score descending.
   */
  private static applyMetadataReranking(scored: ScoredChunk[]): ScoredChunk[] {
    const now = Date.now();

    const adjusted = scored.map((sc) => {
      let adjustedScore = sc.score;

      // Boost pinned documents
      if (sc.document_pinned) {
        adjustedScore *= PINNED_BOOST;
      }

      // Recency boost: linear decay from RECENCY_BOOST_MAX to 1.0 over RECENCY_WINDOW_MS
      const age = now - sc.document_created_at;
      if (age < RECENCY_WINDOW_MS && age >= 0) {
        const recencyFactor = 1.0 + (RECENCY_BOOST_MAX - 1.0) * (1.0 - age / RECENCY_WINDOW_MS);
        adjustedScore *= recencyFactor;
      }

      return { ...sc, score: adjustedScore };
    });

    adjusted.sort((a, b) => b.score - a.score);
    return adjusted;
  }

  // ── P1: Token-budget-aware context packing ──

  /**
   * Pack the highest-scoring chunks that fit within the token budget.
   * Uses a rough heuristic: 1 token ≈ 4 characters.
   */
  private static packWithTokenBudget(
    scored: ScoredChunk[],
    tokenBudget: number,
  ): ScoredChunk[] {
    const packed: ScoredChunk[] = [];
    let tokensUsed = 0;
    // Overhead per chunk: citation header + newlines ≈ 50 chars ≈ 12 tokens
    const OVERHEAD_TOKENS = 12;

    for (const sc of scored) {
      const chunkTokens = Math.ceil(sc.chunk.content.length / 4) + OVERHEAD_TOKENS;
      if (tokensUsed + chunkTokens > tokenBudget) {
        // If we haven't packed anything yet, include at least one chunk (truncated)
        if (packed.length === 0) {
          packed.push(sc);
        }
        break;
      }
      packed.push(sc);
      tokensUsed += chunkTokens;
    }

    return packed;
  }

  // ── P3: Citation markers ──

  /**
   * Build context string with [Source N] citation markers for LLM attribution.
   */
  static buildContextWithCitations(results: RAGResult[]): string {
    if (results.length === 0) return '';

    const parts = results.map(
      (r, i) =>
        `[Source ${i + 1}] ${r.filename} (relevance: ${r.score.toFixed(2)}):\n${r.content}`,
    );

    const sourceList = results
      .map((r, i) => `[Source ${i + 1}]: ${r.filename}`)
      .join('\n');

    return (
      `CONTEXT FROM PROJECT DOCUMENTS:\n\n` +
      `${parts.join('\n\n')}\n\n` +
      `SOURCE INDEX:\n${sourceList}\n\n` +
      `When citing information from the above context, reference the source using [Source N] notation.\n` +
      `END CONTEXT\n\n`
    );
  }

  /**
   * Backward-compatible buildContext (no citations).
   */
  static buildContext(results: RAGResult[]): string {
    return this.buildContextWithCitations(results);
  }

  /**
   * Extract text content from a ProjectDocument.
   */
  private static async getDocumentContent(doc: ProjectDocument): Promise<string> {
    try {
      if (doc.doc_path && doc.doc_path.startsWith('blob:')) {
        const response = await fetch(doc.doc_path);
        if (!response.ok) return '';
        return await response.text();
      }
      // For non-blob documents, return extracted_text if available
      if ((doc as any).extracted_text) {
        return (doc as any).extracted_text;
      }
      return '';
    } catch (error) {
      console.error(`[TauriRAG] Error reading document content:`, error);
      return '';
    }
  }
}
