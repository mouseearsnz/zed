/**
 * EmbeddingService
 *
 * Provides real embeddings in browser mode by calling the OpenAI Embeddings API.
 * Falls back gracefully when no API key is available.
 *
 * In Tauri mode the Rust ONNX backend is used instead (see TauriRAGService).
 */

import { ApiKeysManager } from './api-keys-v2';

/** Embedding dimension for text-embedding-3-small */
export const OPENAI_EMBEDDING_DIM = 1536;

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  tokensUsed: number;
}

export class EmbeddingService {
  private static readonly MODEL = 'text-embedding-3-small';
  private static readonly ENDPOINT = 'https://api.openai.com/v1/embeddings';

  /**
   * Check whether we can produce real embeddings in the browser.
   * Returns true if an OpenAI API key is configured.
   */
  static isAvailable(): boolean {
    return ApiKeysManager.isConfigured('openai');
  }

  /**
   * Embed a single text string via OpenAI API.
   */
  static async embedText(text: string): Promise<number[]> {
    const apiKey = ApiKeysManager.getApiKey('openai');
    if (!apiKey) {
      throw new Error('OpenAI API key not configured — cannot generate embeddings in browser mode');
    }

    const response = await fetch(this.ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        input: text,
        model: this.MODEL,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI Embedding API error (${response.status}): ${errText.substring(0, 200)}`);
    }

    const data = await response.json();
    return data.data[0].embedding as number[];
  }

  /**
   * Embed a batch of texts via OpenAI API (single request, up to 2048 inputs).
   */
  static async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const apiKey = ApiKeysManager.getApiKey('openai');
    if (!apiKey) {
      throw new Error('OpenAI API key not configured — cannot generate embeddings in browser mode');
    }

    const response = await fetch(this.ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        input: texts,
        model: this.MODEL,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI Embedding API error (${response.status}): ${errText.substring(0, 200)}`);
    }

    const data = await response.json();
    // OpenAI returns embeddings sorted by index
    const sorted = (data.data as Array<{ index: number; embedding: number[] }>)
      .sort((a, b) => a.index - b.index);
    return sorted.map(d => d.embedding);
  }

  /**
   * Cosine similarity between two vectors.
   */
  static cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;

    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
  }
}
