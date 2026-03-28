import { ProjectDocument, ProjectSettings } from '../types';
import { DocumentProcessor, DocumentChunk } from './DocumentProcessor';
import { EmbeddingService } from './EmbeddingService';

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
  /** When true, embeddings were unavailable and RAG was skipped */
  unavailable?: boolean;
  unavailableReason?: string;
}

/**
 * Browser-mode RAG service using OpenAI Embeddings API.
 * Falls back gracefully when no API key is configured.
 */
export class RAGService {
  // Store chunks and their content for retrieval
  private static readonly CHUNK_STORE: Map<string, string> = new Map();
  private static readonly VECTOR_STORE: Map<string, number[]> = new Map();

  /**
   * Check if the browser RAG pipeline can produce real embeddings.
   */
  static isAvailable(): boolean {
    return EmbeddingService.isAvailable();
  }
  
  /**
   * Initialize document processing for a document
   */
  static async processAndIndexDocument(doc: ProjectDocument): Promise<void> {
    if (!EmbeddingService.isAvailable()) {
      console.warn('[RAG] Browser RAG unavailable — no OpenAI API key configured. Skipping indexing.');
      return;
    }

    console.log(`[RAG] Processing and indexing document: ${doc.filename}`);
    
    try {
      // Get document content
      const content = await this.getDocumentContent(doc);
      console.log(`[RAG] Document content length: ${content.length} chars`);
      
      // Safety check - reject very large documents (500k chars ≈ 125k tokens)
      if (content.length > 500_000) {
        console.warn(`[RAG] Document too large (${content.length} chars), skipping indexing`);
        return;
      }
      
      // Chunk the document
      const chunks = DocumentProcessor.splitIntoChunks(content, doc.doc_id);
      
      if (chunks.length === 0) {
        console.warn('[RAG] No chunks produced from document');
        return;
      }

      // Safety check
      if (chunks.length > 500) {
        console.warn(`[RAG] Too many chunks (${chunks.length}), skipping document indexing`);
        return;
      }
      
      // Embed all chunks via OpenAI API in batches of 100
      const BATCH_SIZE = 100;
      for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        const batch = chunks.slice(i, i + BATCH_SIZE);
        const texts = batch.map(c => c.content);
        const embeddings = await EmbeddingService.embedBatch(texts);
        
        batch.forEach((chunk, idx) => {
          this.VECTOR_STORE.set(chunk.id, embeddings[idx]);
          this.CHUNK_STORE.set(chunk.id, chunk.content);
        });
      }
      
      console.log(`[RAG] Document indexed: ${chunks.length} chunks stored (vector store: ${this.VECTOR_STORE.size} total)`);
      
    } catch (error) {
      console.error(`[RAG] Failed to process document: ${error}`);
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
    if (!settings.rag_enabled || documents.length === 0) {
      return [];
    }

    if (!EmbeddingService.isAvailable()) {
      console.warn('[RAG] Browser RAG unavailable — no OpenAI API key');
      return [];
    }

    // Get all stored chunks from all documents
    const allChunks: Array<{chunk: DocumentChunk; doc: ProjectDocument}> = [];
    for (const doc of documents) {
      const chunks = await this.getDocumentChunks(doc.doc_id);
      chunks.forEach(chunk => allChunks.push({ chunk, doc }));
    }

    if (allChunks.length === 0) {
      console.log('[RAG] No indexed chunks found');
      return [];
    }

    // Generate query embedding via OpenAI API
    const queryEmbedding = await EmbeddingService.embedText(query);
    
    // Calculate similarities and get top results
    const results: RAGResult[] = [];
    for (const { chunk, doc } of allChunks) {
      const chunkEmbedding = this.VECTOR_STORE.get(chunk.id);
      if (!chunkEmbedding || chunkEmbedding.length === 0) continue;
      
      const similarity = EmbeddingService.cosineSimilarity(queryEmbedding, chunkEmbedding);
      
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
    
    console.log(`[RAG] Retrieved ${topResults.length} relevant chunks from ${allChunks.length} total`);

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
    if (!EmbeddingService.isAvailable()) {
      return {
        query,
        results: [],
        context: '',
        unavailable: true,
        unavailableReason: 'Configure an OpenAI API key to enable document search in browser mode.',
      };
    }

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
      for (const [key] of this.VECTOR_STORE.entries()) {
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

}
