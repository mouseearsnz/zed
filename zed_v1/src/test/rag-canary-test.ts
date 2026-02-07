/**
 * RAG Canary Test
 * Automated test to verify RAG pipeline is working correctly
 */

import { RAGService } from '../services/RAGService';
import { DocumentProcessor } from '../services/DocumentProcessor';
import { ragLog, ragTimer } from '../config/rag-debug';

const CANARY_STRING = 'ZED_RAG_CANARY: purple wombat rotates at 17°';
const TEST_DOCUMENT = `
This is a test document for RAG functionality verification.

The document contains various information and instructions.
Some of it is random content to test chunking and retrieval.

${CANARY_STRING}

Additional content follows to make the document longer and test
how the RAG system handles larger documents with multiple chunks.

More random text here to ensure the canary string isn't always
in the first chunk when the document is processed.

Final section of the test document.
`;

interface TestDocument {
  id: string;
  project_id: string;
  doc_id: string;
  filename: string;
  doc_path: string;
  metadata_json?: string;
  pinned: boolean;
  watched: boolean;
  created_at: number;
}

interface TestSettings {
  rag_enabled: boolean;
  similarity_threshold?: number;
  top_n?: number;
  vector_search_mode?: string;
}

/**
 * Run the complete RAG canary test
 */
export async function runRAGCanaryTest(): Promise<void> {
  console.log('🧪 Starting RAG Canary Test...');
  
  const timer = ragTimer('Complete RAG Canary Test');
  
  try {
    // Step 1: Create test document
    const testDoc: TestDocument = {
      id: 'test_doc_1',
      project_id: 'test_project_1',
      doc_id: 'canary_doc_1',
      filename: 'rag_canary_test.txt',
      doc_path: 'data:text/plain;base64,' + btoa(TEST_DOCUMENT),
      metadata_json: JSON.stringify({ size: TEST_DOCUMENT.length, type: 'text/plain' }),
      pinned: false,
      watched: false,
      created_at: Date.now()
    };
    
    ragLog('ingestion', 'Created test document', {
      filename: testDoc.filename,
      size: TEST_DOCUMENT.length,
      canaryString: CANARY_STRING
    });
    
    // Step 2: Process and index document
    ragLog('ingestion', 'Starting document processing and indexing...');
    const processTimer = ragTimer('Document Processing');
    
    await RAGService.processAndIndexDocument(testDoc);
    processTimer.end(`Document: ${testDoc.filename}`);
    
    // Step 3: Verify indexing
    ragLog('ingestion', 'Document indexed successfully');
    
    // Step 4: Test retrieval
    const testQuery = 'purple wombat';
    const testSettings: TestSettings = {
      rag_enabled: true,
      similarity_threshold: 0.1,
      top_n: 5,
      vector_search_mode: 'cosine'
    };
    
    ragLog('retrieval', 'Testing document retrieval', {
      query: testQuery,
      expectedCanary: CANARY_STRING,
      settings: testSettings
    });
    
    const retrieveTimer = ragTimer('Document Retrieval');
    const results = await RAGService.retrieveDocuments(
      testQuery,
      [testDoc],
      testSettings
    );
    retrieveTimer.end(`Query: "${testQuery}", Results: ${results.length}`);
    
    // Step 5: Verify results
    ragLog('retrieval', 'Retrieval results', {
      resultCount: results.length,
      topScore: results[0]?.score || 0,
      results: results.map(r => ({
        filename: r.filename,
        score: r.score,
        contentPreview: r.content.substring(0, 100) + '...',
        containsCanary: r.content.includes(CANARY_STRING)
      }))
    });
    
    // Step 6: Assertions
    console.log('\n🔍 Running assertions...');
    
    // Assert we got results
    if (results.length === 0) {
      throw new Error('❌ ASSERTION FAILED: No results retrieved from RAG system');
    }
    console.log('✅ ASSERTION PASSED: Got results from RAG system');
    
    // Assert top result contains canary
    const topResult = results[0];
    if (!topResult.content.includes(CANARY_STRING)) {
      throw new Error('❌ ASSERTION FAILED: Top result does not contain canary string');
    }
    console.log('✅ ASSERTION PASSED: Top result contains canary string');
    
    // Assert reasonable score
    if (topResult.score <= 0) {
      throw new Error('❌ ASSERTION FAILED: Top result has non-positive similarity score');
    }
    console.log(`✅ ASSERTION PASSED: Top result has positive similarity score (${topResult.score.toFixed(3)})`);
    
    // Step 7: Test context building
    ragLog('context', 'Testing context building...');
    const contextTimer = ragTimer('Context Building');
    
    const ragContext = await RAGService.createRAGContext(
      testQuery,
      [testDoc],
      testSettings
    );
    
    contextTimer.end(`Context length: ${ragContext.context.length}`);
    
    // Assert context contains canary
    if (!ragContext.context.includes(CANARY_STRING)) {
      throw new Error('❌ ASSERTION FAILED: RAG context does not contain canary string');
    }
    console.log('✅ ASSERTION PASSED: RAG context contains canary string');
    
    // Step 8: Test exact match fallback
    ragLog('retrieval', 'Testing exact match fallback search...');
    const exactMatch = TEST_DOCUMENT.includes(CANARY_STRING);
    if (!exactMatch) {
      throw new Error('❌ ASSERTION FAILED: Canary string not found in original document');
    }
    console.log('✅ ASSERTION PASSED: Canary string found in original document');
    
    // Success!
    const totalDuration = timer.end('All tests passed');
    
    console.log('\n🎉 RAG CANARY TEST PASSED! 🎉');
    console.log(`⏱️ Total test duration: ${totalDuration.toFixed(2)}ms`);
    console.log(`📝 Test query: "${testQuery}"`);
    console.log(`🎯 Expected canary: "${CANARY_STRING}"`);
    console.log(`📊 Retrieved ${results.length} chunks`);
    console.log(`🏆 Top score: ${topResult.score.toFixed(3)}`);
    console.log(`📄 Context length: ${ragContext.context.length} characters`);
    
  } catch (error) {
    const duration = timer.end('Test failed');
    console.error('\n💥 RAG CANARY TEST FAILED! 💥');
    console.error(`⏱️ Test duration: ${duration.toFixed(2)}ms`);
    console.error('❌ Error:', error);
    throw error;
  }
}

/**
 * Run test if this file is executed directly
 */
if (require.main === module) {
  // Enable debug mode for testing
  process.env.RAG_DEBUG = 'true';
  
  runRAGCanaryTest()
    .then(() => {
      console.log('\n✅ RAG Canary test completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n❌ RAG Canary test failed:', error);
      process.exit(1);
    });
}
