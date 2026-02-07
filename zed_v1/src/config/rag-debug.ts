/**
 * RAG Debug Configuration
 * Controls detailed logging for RAG pipeline debugging
 */

export const RAG_DEBUG = {
  // Enable debug mode via environment variable
  enabled: process.env.NODE_ENV === 'development' || process.env.RAG_DEBUG === 'true',
  
  // Debug levels
  levels: {
    ingestion: true,    // Document processing and indexing
    retrieval: true,    // Query processing and chunk retrieval  
    embedding: true,    // Embedding generation and similarity
    context: true,      // Context assembly and prompt building
    performance: true   // Timing and performance metrics
  },
  
  // Log prefixes for easy filtering
  prefixes: {
    ingestion: '📥 [RAG-INGEST]',
    retrieval: '🔍 [RAG-RETRIEVE]', 
    embedding: '🧠 [RAG-EMBED]',
    context: '📝 [RAG-CONTEXT]',
    performance: '⏱️ [RAG-PERF]',
    error: '❌ [RAG-ERROR]',
    success: '✅ [RAG-SUCCESS]',
    warning: '⚠️ [RAG-WARN]'
  }
};

/**
 * Debug logging helper
 */
export function ragLog(level: keyof typeof RAG_DEBUG.levels, message: string, data?: any) {
  if (!RAG_DEBUG.enabled || !RAG_DEBUG.levels[level]) return;
  
  const prefix = RAG_DEBUG.prefixes[level] || '🔧 [RAG]';
  const timestamp = new Date().toISOString();
  
  if (data) {
    console.log(`${prefix} ${timestamp} - ${message}`, data);
  } else {
    console.log(`${prefix} ${timestamp} - ${message}`);
  }
}

/**
 * Performance timing helper
 */
export function ragTimer(label: string) {
  const start = performance.now();
  
  return {
    end: (additionalInfo?: string) => {
      const duration = performance.now() - start;
      ragLog('performance', `${label} completed in ${duration.toFixed(2)}ms${additionalInfo ? ` - ${additionalInfo}` : ''}`);
      return duration;
    }
  };
}
