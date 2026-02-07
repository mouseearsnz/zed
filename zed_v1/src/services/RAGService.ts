import { ProjectDocument, ProjectSettings } from '../types';

export interface RAGResult {
  content: string;
  filename: string;
  score: number;
  docId: string;
}

export interface RAGContext {
  query: string;
  results: RAGResult[];
  context: string;
}

/**
 * Simple RAG service for project-based document retrieval
 * This is a basic implementation that can be extended with proper vector embeddings
 */
export class RAGService {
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

    // For now, implement a simple keyword-based search
    // In a production environment, this would use vector embeddings
    const results: RAGResult[] = [];

    for (const doc of documents) {
      // In a real implementation, you'd load the actual document content
      // For now, we'll simulate with the filename
      const content = await this.getDocumentContent(doc);
      const score = this.calculateRelevanceScore(query, content, doc);
      
      if (score > (settings.similarity_threshold || 0.1)) {
        results.push({
          content: content.substring(0, 1000) + (content.length > 1000 ? '...' : ''), // Truncate for context
          filename: doc.filename,
          score,
          docId: doc.doc_id,
        });
      }
    }

    // Sort by relevance score and limit to top_n results
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, settings.top_n || 5);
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
   * Get document content (placeholder implementation)
   * In a real implementation, this would load from storage or extract from files
   */
  private static async getDocumentContent(doc: ProjectDocument): Promise<string> {
    // For now, return a placeholder based on filename
    // In a real implementation, you would:
    // 1. Load the actual file content
    // 2. Extract text from various file types (PDF, DOCX, etc.)
    // 3. Store and retrieve from a document database
    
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
        return `Sample content from ${doc.filename}. This represents the extracted text content that would be used for RAG retrieval.`;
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
}
