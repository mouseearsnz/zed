/**
 * ConversationMemoryService
 *
 * Implements cross-session memory by summarizing conversations and indexing
 * them back into the RAG vector store. This allows past Q&A to become
 * searchable context for future conversations within the same project.
 *
 * In Tauri mode: calls index_conversation_summary Rust command.
 * In browser mode: indexes via the browser RAGService (requires OpenAI key).
 */

import { isTauri, indexConversationSummary } from './tauri-backend';
import { EmbeddingService } from './EmbeddingService';

/** Minimum number of message pairs (user+assistant) before summarizing. */
const MIN_MESSAGES_FOR_SUMMARY = 4;

/** Maximum summary length in characters. */
const MAX_SUMMARY_LENGTH = 2000;

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export class ConversationMemoryService {
  /**
   * Build a summary of a conversation's key Q&A pairs and index it
   * into the RAG pipeline for cross-session retrieval.
   *
   * Should be called after a conversation thread reaches a meaningful length.
   */
  static async indexConversationMemory(
    projectId: string,
    threadId: string,
    messages: ConversationMessage[],
  ): Promise<boolean> {
    // Filter to user/assistant messages only
    const relevantMessages = messages.filter(
      (m) => m.role === 'user' || m.role === 'assistant',
    );

    if (relevantMessages.length < MIN_MESSAGES_FOR_SUMMARY) {
      return false;
    }

    // Build a structured summary
    const summary = this.buildConversationSummary(relevantMessages);

    if (summary.length < 20) {
      return false;
    }

    try {
      if (isTauri()) {
        const result = await indexConversationSummary(
          projectId,
          threadId,
          summary,
        );
        console.log(
          `[ConversationMemory] Indexed summary for thread ${threadId}: ${result.chunks_created} chunks`,
        );
        return true;
      }

      // Browser mode: would need to store in the in-memory RAG service
      // Only works if OpenAI API key is available for embeddings
      if (!EmbeddingService.isAvailable()) {
        console.log('[ConversationMemory] Skipping browser indexing — no API key');
        return false;
      }

      // In browser mode, store the summary in the RAGService's in-memory store
      // This is ephemeral (lost on page refresh) but provides within-session memory
      const { RAGService } = await import('./RAGService');
      const { DocumentProcessor } = await import('./DocumentProcessor');

      const chunks = DocumentProcessor.splitIntoChunks(summary, `conv-summary-${threadId}`);
      const texts = chunks.map((c) => c.content);
      const embeddings = await EmbeddingService.embedBatch(texts);

      // Access the private stores via the class (they're static)
      chunks.forEach((chunk, idx) => {
        (RAGService as any).VECTOR_STORE.set(chunk.id, embeddings[idx]);
        (RAGService as any).CHUNK_STORE.set(chunk.id, chunk.content);
      });

      console.log(
        `[ConversationMemory] Indexed ${chunks.length} summary chunks in browser mode`,
      );
      return true;
    } catch (error) {
      console.error('[ConversationMemory] Failed to index summary:', error);
      return false;
    }
  }

  /**
   * Build a structured text summary from conversation messages.
   * Extracts key Q&A pairs and condenses them into a searchable format.
   */
  static buildConversationSummary(
    messages: ConversationMessage[],
  ): string {
    const parts: string[] = [];
    parts.push('CONVERSATION SUMMARY');
    parts.push('---');

    // Extract Q&A pairs
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role === 'user') {
        const question = msg.content.substring(0, 300);
        const answer = messages[i + 1];

        if (answer && answer.role === 'assistant') {
          // Take first ~500 chars of the answer as the key info
          const answerSnippet = answer.content.substring(0, 500);
          parts.push(`Q: ${question}`);
          parts.push(`A: ${answerSnippet}`);
          parts.push('');
          i++; // Skip the answer in the next iteration
        } else {
          parts.push(`Q: ${question}`);
          parts.push('');
        }
      }
    }

    const summary = parts.join('\n');

    // Truncate if too long
    if (summary.length > MAX_SUMMARY_LENGTH) {
      return summary.substring(0, MAX_SUMMARY_LENGTH) + '\n[...truncated]';
    }

    return summary;
  }

  /**
   * Determine if a conversation has enough content to warrant indexing.
   */
  static shouldIndex(messages: ConversationMessage[]): boolean {
    const relevant = messages.filter(
      (m) => m.role === 'user' || m.role === 'assistant',
    );
    return relevant.length >= MIN_MESSAGES_FOR_SUMMARY;
  }
}
