/**
 * Document Processing Service for RAG
 * Handles text chunking, embedding generation, and document indexing
 */

export interface DocumentChunk {
  id: string;
  document_id: string;
  content: string;
  start_index: number;
  end_index: number;
  embedding?: number[];
  created_at: number;
}

export interface ProcessingStats {
  totalDocuments: number;
  totalChunks: number;
  averageChunkSize: number;
  lastProcessed: string;
}

/**
 * Simple document processor for RAG pipeline
 * In production, this would integrate with proper embedding models
 */
export class DocumentProcessor {
  private static readonly CHUNK_SIZE = 200; // chars per chunk
  private static readonly CHUNK_OVERLAP = 50; // overlap between chunks
  
  /**
   * Split document into chunks for processing
   */
  static splitIntoChunks(text: string, documentId: string): DocumentChunk[] {
    console.log(`🔪 [RAG] Splitting document into chunks (size: ${this.CHUNK_SIZE}, overlap: ${this.CHUNK_OVERLAP})`);
    
    const chunks: DocumentChunk[] = [];
    let start = 0;
    let chunkCount = 0;
    const maxChunks = 50; // Hard maximum to prevent infinite loops
    
    while (start < text.length && chunkCount < maxChunks) {
      const end = Math.min(start + this.CHUNK_SIZE, text.length);
      const chunkContent = text.substring(start, end);
      
      const chunk: DocumentChunk = {
        id: `chunk_${documentId}_${start}`,
        document_id: documentId,
        content: chunkContent,
        start_index: start,
        end_index: end,
        created_at: Date.now()
      };
      
      chunks.push(chunk);
      console.log(`📝 [RAG] Created chunk ${chunks.length}: ${chunkContent.substring(0, 50)}... (${chunkContent.length} chars)`);
      
      // Move to next chunk with overlap
      start = end - this.CHUNK_OVERLAP;
      chunkCount++;
      
      // Additional safety check - if we're not making progress, stop
      if (end <= start) {
        console.warn(`⚠️ [RAG] No progress in chunking, stopping to prevent infinite loop`);
        break;
      }
    }
    
    console.log(`✅ [RAG] Document split into ${chunks.length} chunks`);
    return chunks;
  }
  
  /**
   * Generate simple mock embeddings (in production, use real embedding model)
   */
  static generateEmbeddings(chunks: DocumentChunk[]): number[][] {
    console.log(`🧠 [RAG] Generating embeddings for ${chunks.length} chunks`);
    
    return chunks.map(chunk => {
      // Simple hash-based embedding for demo
      // In production, this would call a real embedding API
      const embedding = new Array(128).fill(0).map((_, i) => {
        const charCode = chunk.content.charCodeAt(i % chunk.content.length) || 0;
        return (charCode / 255) * Math.sin(i * 0.1) + Math.cos(i * 0.1);
      });
      
      console.log(`🔢 [RAG] Generated embedding for chunk ${chunk.id}: ${embedding.length} dimensions`);
      return embedding;
    });
  }
  
  /**
   * Calculate similarity between query and chunks
   */
  static calculateSimilarity(queryEmbedding: number[], chunkEmbedding: number[]): number {
    if (queryEmbedding.length !== chunkEmbedding.length) {
      return 0;
    }
    
    // Simple cosine similarity
    let dotProduct = 0;
    for (let i = 0; i < queryEmbedding.length; i++) {
      dotProduct += queryEmbedding[i] * chunkEmbedding[i];
    }
    
    let queryMagnitude = 0;
    let chunkMagnitude = 0;
    for (let i = 0; i < queryEmbedding.length; i++) {
      queryMagnitude += queryEmbedding[i] * queryEmbedding[i];
      chunkMagnitude += chunkEmbedding[i] * chunkEmbedding[i];
    }
    
    queryMagnitude = Math.sqrt(queryMagnitude);
    chunkMagnitude = Math.sqrt(chunkMagnitude);
    
    if (queryMagnitude === 0 || chunkMagnitude === 0) {
      return 0;
    }
    
    return dotProduct / (queryMagnitude * chunkMagnitude);
  }
  
  /**
   * Retrieve relevant chunks for a query
   */
  static retrieveRelevantChunks(
    query: string, 
    chunks: DocumentChunk[], 
    topK: number = 5,
    threshold: number = 0.1
  ): { chunk: DocumentChunk; score: number }[] {
    console.log(`🔍 [RAG] Retrieving chunks for query: "${query}" (topK: ${topK}, threshold: ${threshold})`);
    
    // Generate query embedding (simplified)
    const queryEmbedding = this.generateEmbeddings([{
      id: 'query',
      document_id: 'query',
      content: query,
      start_index: 0,
      end_index: query.length,
      created_at: Date.now()
    }])[0];
    
    // Calculate similarities
    const similarities = chunks.map(chunk => ({
      chunk,
      score: this.calculateSimilarity(queryEmbedding, this.generateEmbeddings([chunk])[0])
    }));
    
    // Filter by threshold and sort by score
    const filtered = similarities
      .filter(sim => sim.score >= threshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
    
    console.log(`📊 [RAG] Retrieved ${filtered.length} relevant chunks (filtered from ${chunks.length} total)`);
    
    filtered.forEach((sim, index) => {
      console.log(`   🎯 [RAG] Chunk ${index + 1}: score=${sim.score.toFixed(3)}, preview="${sim.chunk.content.substring(0, 100)}..."`);
    });
    
    return filtered;
  }
  
  /**
   * Process document for RAG ingestion
   */
  static async processDocument(
    documentId: string,
    filename: string,
    content: string
  ): Promise<{ chunks: DocumentChunk[]; stats: ProcessingStats }> {
    console.log(`📄 [RAG] Processing document: ${filename} (${content.length} chars)`);
    
    // Step 1: Split into chunks
    const chunks = this.splitIntoChunks(content, documentId);
    
    // Step 2: Generate embeddings
    const embeddings = this.generateEmbeddings(chunks);
    
    // Step 3: Store in memory (in production, use vector DB)
    const processedChunks = chunks.map((chunk, index) => ({
      ...chunk,
      embedding: embeddings[index]
    }));
    
    const stats: ProcessingStats = {
      totalDocuments: 1,
      totalChunks: chunks.length,
      averageChunkSize: content.length / chunks.length,
      lastProcessed: filename
    };
    
    console.log(`✅ [RAG] Document processing complete:`, stats);
    
    return {
      chunks: processedChunks,
      stats
    };
  }
}
