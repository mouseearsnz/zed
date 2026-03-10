/**
 * TauriRAGService
 *
 * RAG service backed by Rust ONNX embeddings + SQLite vector search.
 * Used when running inside Tauri; falls back to RAGService in browser mode.
 */

import { isTauri, embedQuery, indexDocument, searchChunks, IndexResult } from './tauri-backend';
import type { ProjectDocument, ProjectSettings } from '../types';
import type { RAGResult, RAGContext } from './RAGService';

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
   * Create RAG context by embedding the query and searching the Rust DB.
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

      // 2. Search chunks in Rust SQLite with cosine similarity
      const topK = settings.top_n || 5;
      const threshold = settings.similarity_threshold || 0.2;
      const scored = await searchChunks(projectId, queryEmbedding, topK, threshold);

      // 3. Map to RAGResult[]
      const results: RAGResult[] = scored.map((sc) => ({
        content: sc.chunk.content,
        filename: sc.document_filename,
        score: sc.score,
        docId: sc.chunk.document_id,
        chunkId: sc.chunk.id,
      }));

      // 4. Build context string
      const context = this.buildContext(results);

      console.log(
        `[TauriRAG] Query "${query.substring(0, 40)}…" → ${results.length} results`,
      );

      return { query, results, context };
    } catch (error) {
      console.error('[TauriRAG] createRAGContext failed:', error);
      return { query, results: [], context: '' };
    }
  }

  /**
   * Build the context string injected into the system prompt.
   */
  static buildContext(results: RAGResult[]): string {
    if (results.length === 0) return '';

    const parts = results.map(
      (r, i) => `Document ${i + 1} (${r.filename}, relevance: ${r.score.toFixed(2)}):\n${r.content}\n`,
    );

    return `CONTEXT FROM ATTACHED DOCUMENTS:\n${parts.join('\n')}\nEND CONTEXT\n\n`;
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
