import { ProjectDocument, ProjectSettings } from '../types';
import { DocumentProcessor, DocumentChunk } from './DocumentProcessor';

export interface RAGResult {
  content: string;
  filename: string;
  score: number;
  docId: string;
  chunkId?: string;
}

export interface RAGContext {
  query: string;
  results: RAGResult[];
  context: string;
}

/**
 * Enhanced RAG service with proper document processing
 */
export class RAGService {
  // Store chunks and their content for retrieval
  private static readonly CHUNK_STORE: Map<string, string> = new Map();
  private static readonly VECTOR_STORE: Map<string, number[]> = new Map();
  
  /**
   * Initialize document processing for a document
   */
  static async processAndIndexDocument(doc: ProjectDocument): Promise<void> {
    console.log(`🚀 [RAG] Processing and indexing document: ${doc.filename}`);
    console.log(`📊 [RAG] Current vector store size: ${this.VECTOR_STORE.size} chunks`);
    
    try {
      // Get document content
      const content = await this.getDocumentContent(doc);
      console.log(`📄 [RAG] Document content length: ${content.length} chars`);
      console.log(`📄 [RAG] Document content preview: "${content.substring(0, 100)}..."`);
      
      // Safety check - reject very large documents
      if (content.length > 10000) {
        console.warn(`⚠️ [RAG] Document too large (${content.length} chars), skipping indexing`);
        return;
      }
      
      // Process document (chunk, embed, store)
      const result = await DocumentProcessor.processDocument(
        doc.doc_id,
        doc.filename,
        content
      );
      
      // Safety check to prevent infinite loops
      if (result.chunks.length > 100) {
        console.warn(`⚠️ [RAG] Too many chunks (${result.chunks.length}), skipping document indexing`);
        return;
      }
      
      // Store embeddings and content in memory
      result.chunks.forEach(chunk => {
        this.VECTOR_STORE.set(chunk.id, chunk.embedding || []);
        this.CHUNK_STORE.set(chunk.id, chunk.content);
        console.log(`💾 [RAG] Stored chunk ${chunk.id} with embedding ${chunk.embedding?.length || 0} dimensions`);
      });
      
      console.log(`✅ [RAG] Document indexed: ${result.stats.totalChunks} chunks stored`);
      console.log(`📊 [RAG] Vector store size after indexing: ${this.VECTOR_STORE.size} chunks`);
      
    } catch (error) {
      console.error(`❌ [RAG] Failed to process document: ${error}`);
    }
  }
  /**
   * Retrieve relevant documents for a given query within a project
   */
  static async retrieveDocuments(
    query: string,
    documents: ProjectDocument[],
    settings: ProjectSettings
  ): Promise<RAGResult[]> {
    console.log(`🔍 [RAG] Retrieving documents for query: "${query}"`);
    console.log(`📚 [RAG] Available documents: ${documents.length}`);
    console.log(`⚙️ [RAG] RAG enabled: ${settings.rag_enabled}`);
    console.log(`� [RAG] Vector store size: ${this.VECTOR_STORE.size} chunks`);
    
    if (!settings.rag_enabled || documents.length === 0) {
      console.log('⏭️ [RAG] RAG disabled or no documents - returning empty results');
      return [];
    }

    // Get all stored chunks from all documents
    const allChunks: Array<{chunk: DocumentChunk; doc: ProjectDocument}> = [];
    for (const doc of documents) {
      const chunks = await this.getDocumentChunks(doc.doc_id);
      chunks.forEach(chunk => allChunks.push({ chunk, doc }));
      console.log(`📚 [RAG] Document ${doc.filename}: ${chunks.length} chunks available`);
    }

    if (allChunks.length === 0) {
      console.log('⚠️ [RAG] No indexed chunks found');
      return [];
    }

    console.log(`🔍 [RAG] Total chunks to search: ${allChunks.length}`);

    // Generate query embedding
    const queryEmbedding = this.generateQueryEmbedding(query);
    
    // Calculate similarities and get top results
    const results: RAGResult[] = [];
    for (const { chunk, doc } of allChunks) {
      const chunkEmbedding = this.VECTOR_STORE.get(chunk.id);
      if (!chunkEmbedding) {
        console.warn(`⚠️ [RAG] No embedding found for chunk ${chunk.id}`);
        continue;
      }
      
      const similarity = this.calculateSimilarity(queryEmbedding, chunkEmbedding);
      
      if (similarity >= (settings.similarity_threshold || 0.1)) {
        results.push({
          content: chunk.content,
          filename: doc.filename,
          score: similarity,
          docId: doc.doc_id,
          chunkId: chunk.id
        });
      }
    }

    // Sort by relevance score and limit to top_n results
    results.sort((a, b) => b.score - a.score);
    const topResults = results.slice(0, settings.top_n || 5);
    
    console.log(`📊 [RAG] Retrieved ${topResults.length} relevant chunks from ${allChunks.length} total`);
    topResults.forEach((result, index) => {
      console.log(`   🎯 [RAG] Result ${index + 1}: score=${result.score.toFixed(3)}, doc="${result.filename}", chunk="${result.chunkId}"`);
      console.log(`   📄 [RAG] Content preview: "${result.content.substring(0, 100)}..."`);
    });

    return topResults;
  }

  /**
   * Build context string from retrieved documents
   */
  static buildContext(results: RAGResult[]): string {
    if (results.length === 0) {
      return '';
    }

    const contextParts = results.map((result, index) => 
      `Document ${index + 1} (${result.filename}):\n${result.content}\n`
    );

    return `CONTEXT FROM ATTACHED DOCUMENTS:\n${contextParts.join('\n')}\nEND CONTEXT\n\n`;
  }

  /**
   * Create RAG context for chat completion
   */
  static async createRAGContext(
    query: string,
    documents: ProjectDocument[],
    settings: ProjectSettings
  ): Promise<RAGContext> {
    const results = await this.retrieveDocuments(query, documents, settings);
    const context = this.buildContext(results);
    
    return {
      query,
      results,
      context,
    };
  }

  /**
   * Get document content from blob URL or storage
   * In a real implementation, this would load from storage or extract from files
   */
  private static async getDocumentContent(doc: ProjectDocument): Promise<string> {
    try {
      // If doc_path is a blob URL, fetch the content
      if (doc.doc_path && doc.doc_path.startsWith('blob:')) {
        console.log('📄 [RAG] Reading blob content for:', doc.filename);
        const response = await fetch(doc.doc_path);
        if (!response.ok) {
          console.warn('⚠️ [RAG] Failed to fetch blob:', response.statusText);
          return `Content from ${doc.filename} (unable to load)`;
        }
        const content = await response.text();
        console.log('📄 [RAG] Successfully read blob content, length:', content.length);
        return content;
      }
      
      // For other file types, return placeholder based on filename
      const extension = doc.filename.split('.').pop()?.toLowerCase();
      
      // Simulate different content based on file type
      switch (extension) {
        case 'txt':
        case 'md':
          return `This is sample text content from ${doc.filename}. In a real implementation, this would be the actual extracted text from the file.`;
        case 'pdf':
          return `Sample PDF content from ${doc.filename}. PDF documents would be parsed and their text content extracted here.`;
        case 'doc':
        case 'docx':
          return `Sample Word document content from ${doc.filename}. Word documents would be processed to extract their text content.`;
        case 'js':
        case 'ts':
        case 'jsx':
        case 'tsx':
          return `// Sample code from ${doc.filename}\nfunction example() {\n  console.log('This is sample code content');\n}`;
        case 'py':
          return `# Sample Python code from ${doc.filename}\ndef example():\n    print("This is sample Python code")`;
        case 'json':
          return `{\n  "filename": "${doc.filename}",\n  "type": "sample",\n  "content": "Sample JSON content"\n}`;
        default:
          return `Sample content from ${doc.filename}. This represents extracted text content that would be used for RAG retrieval.`;
      }
    } catch (error) {
      console.error(' [RAG] Error reading document content:', error);
      return `Content from ${doc.filename} (error: ${error})`;
    }
  }

  /**
   * Calculate relevance score (simple implementation)
   * In a real implementation, this would use vector similarity
   */
  private static calculateRelevanceScore(
    query: string,
    content: string,
    doc: ProjectDocument
  ): number {
    const queryTerms = query.toLowerCase().split(/\s+/).filter(term => term.length > 2);
    const contentLower = content.toLowerCase();
    
    let score = 0;
    let totalTerms = queryTerms.length;

    if (totalTerms === 0) return 0;

    // Basic keyword matching
    for (const term of queryTerms) {
      if (contentLower.includes(term)) {
        score += 1;
        
        // Boost score for exact phrase matches
        if (contentLower.includes(query.toLowerCase())) {
          score += 2;
        }
      }
    }

    // Boost score for pinned documents
    if (doc.pinned) {
      score *= 1.5;
    }

    // Normalize score
    const normalizedScore = score / (totalTerms * 3); // Max possible score is 3 per term
    
    return Math.min(normalizedScore, 1.0);
  }

  /**
   * Enhance user message with RAG context
   */
  static enhanceMessageWithRAG(
    userMessage: string,
    ragContext: RAGContext,
    systemPrompt?: string
  ): { enhancedPrompt: string; hasContext: boolean } {
    if (!ragContext.context) {
      return { enhancedPrompt: userMessage, hasContext: false };
    }

    let enhancedPrompt = '';

    // Add system prompt if provided
    if (systemPrompt) {
      enhancedPrompt += `System: ${systemPrompt}\n\n`;
    }

    // Add RAG context
    enhancedPrompt += ragContext.context;

    // Add user message
    enhancedPrompt += `User: ${userMessage}`;

    return { enhancedPrompt, hasContext: true };
  }

  /**
   * Check if RAG should be used for this message
   */
  static shouldUseRAG(
    query: string,
    documents: ProjectDocument[],
    settings: ProjectSettings
  ): boolean {
    if (!settings.rag_enabled) {
      return false;
    }

    if (documents.length === 0) {
      return false;
    }

    // Don't use RAG for very short queries
    if (query.trim().length < 3) {
      return false;
    }

    return true;
  }

  /**
   * Get stored chunks for a document
   */
  private static async getDocumentChunks(documentId: string): Promise<DocumentChunk[]> {
      const chunks: DocumentChunk[] = [];
      
      console.log(`📚 [RAG] Looking for chunks with documentId: ${documentId}`);
      console.log(`📚 [RAG] Available chunk IDs in vector store:`, Array.from(this.VECTOR_STORE.keys()));
      
      // Simple linear search through VECTOR_STORE
      for (const [key, embedding] of this.VECTOR_STORE.entries()) {
        if (key.includes(documentId)) {
          console.log(`📚 [RAG] Found matching chunk: ${key}`);
          
          // Get actual chunk content from CHUNK_STORE
          const chunkContent = this.CHUNK_STORE.get(key) || `Content not found for ${key}`;
          
          const chunk: DocumentChunk = {
            id: key,
            document_id: documentId,
            content: chunkContent,
            start_index: 0,
            end_index: chunkContent.length,
            created_at: Date.now()
          };
          chunks.push(chunk);
        }
      }
      
      console.log(`📚 [RAG] Retrieved ${chunks.length} chunks for document ${documentId}`);
      return chunks.sort((a, b) => a.start_index - b.start_index);
    }

  /**
   * Generate simple mock embeddings for query
   */
  private static generateQueryEmbedding(query: string): number[] {
    console.log(`🔢 [RAG] Generating query embedding for: "${query}"`);
    
    // Simple hash-based embedding for demo
    const embedding = new Array(128).fill(0).map((_, i) => {
      const charCode = query.charCodeAt(i % query.length) || 0;
      return (charCode / 255) * Math.sin(i * 0.1) + Math.cos(i * 0.1);
    });
    
    console.log(`🔢 [RAG] Generated query embedding: ${embedding.length} dimensions`);
    return embedding;
  }
  
  /**
   * Calculate similarity between query and chunks
   */
  private static calculateSimilarity(queryEmbedding: number[], chunkEmbedding: number[]): number {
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
}
