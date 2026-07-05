/**
 * Model Smoke Test - In-App Testing Utility
 * 
 * HOW TO RUN:
 * 1. Open devtools console (F12)
 * 2. Run: await window.zedSmokeTest.runAllModels()
 * 
 * This test runs through all available models with configured API keys
 * and reports detailed results including latency, status, and raw responses.
 */

import { ModelProvider } from '../types';
import { ModelInfo } from '../hooks/useModelSelection';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { ApiKeysManager } from '../services/api-keys-v2';
import { ModelClient } from '../services/model-clients/internal';
import { getOpenAiModelRule } from '../services/model-clients/openai-client-v2';

// ── Granular status codes ───────────────────────────────────────────────────

type SmokeTestStatus =
  | 'PASS'
  | 'FAIL_AUTH_OR_TRANSPORT'
  | 'FAIL_UNSUPPORTED_MODEL'
  | 'FAIL_PAYLOAD_INCOMPATIBLE'
  | 'FAIL_EMPTY_OR_INVALID_RESPONSE'
  | 'FAIL_OTHER';

interface SmokeTestResult {
  provider: ModelProvider;
  modelId: string;
  endpoint?: string;
  status: SmokeTestStatus;
  latency: number;
  rawResponse?: any;
  error?: string;
  httpStatus?: number;
  retryAttempted?: boolean;
  advancedOnly?: boolean;
}

interface SmokeTestSummary {
  totalModels: number;
  passed: number;
  failed: number;
  statusBreakdown: Record<SmokeTestStatus, number>;
  resultsByProvider: Record<ModelProvider, SmokeTestResult[]>;
  failedModels: Array<{ provider: ModelProvider; modelId: string; status: SmokeTestStatus; error: string }>;
}

class ModelSmokeTest {
  private readonly TEST_PROMPT = "Tell me a story.";
  private readonly MODEL_TIMEOUT = 60000; // 60 seconds
  private readonly MIN_STORY_LENGTH = 20; // Minimum characters to consider a valid story
  // Some providers (e.g. OpenRouter) report catalogues with hundreds of models. Cap how many
  // extra models beyond the default get smoke-tested per provider so a single run doesn't
  // balloon into hundreds of API calls.
  private readonly MAX_ADDITIONAL_MODELS_PER_PROVIDER = 15;

  /**
   * Normalize response to extract text and raw data across different API formats
   */
  private normalizeResponse(response: any): { text: string; raw: any; endpoint?: string } {
    // If response is a string, treat as text with no raw data
    if (typeof response === 'string') {
      return { text: response, raw: null };
    }
    
    // If response is already in { text, raw } format
    if (response && typeof response === 'object' && response.text !== undefined) {
      return { 
        text: response.text, 
        raw: response.raw,
        endpoint: response.endpoint
      };
    }
    
    // Handle raw OpenAI Responses API format
    if (response?.raw?.object === 'response') {
      const raw = response.raw;
      let text = '';
      
      // Extract assistant text from output array
      if (raw.output && Array.isArray(raw.output)) {
        for (const item of raw.output) {
          if (item.type === 'message' && item.content && Array.isArray(item.content)) {
            for (const contentItem of item.content) {
              if (contentItem.type === 'output_text' && contentItem.text) {
                text += contentItem.text;
              }
            }
          }
        }
      }
      
      return { text, raw, endpoint: response.endpoint };
    }
    
    // Handle raw Chat Completions format
    if (response?.raw?.object === 'chat.completion') {
      const raw = response.raw;
      const text = raw.choices?.[0]?.message?.content ?? '';
      return { text, raw, endpoint: response.endpoint };
    }
    
    // Fallback: try to extract text from response object
    if (response && typeof response === 'object') {
      return { text: String(response), raw: response, endpoint: response.endpoint };
    }
    
    // Ultimate fallback
    return { text: String(response), raw: null };
  }

  /**
   * Evaluate test result to determine granular status
   */
  private evaluateResult(
    extractedText: string, 
    raw: any
  ): { status: SmokeTestStatus; reason?: string; httpStatus?: number } {
    // Check for provider error wrapper strings
    if (/^\s*\[(openai|anthropic|google|deepseek|openrouter)\s+error\]/i.test(extractedText)) {
      return { status: 'FAIL_OTHER', reason: 'Provider error wrapper returned as text' };
    }
    
    // Check for raw error object
    if (raw?.error) {
      return { 
        status: 'FAIL_OTHER', 
        reason: raw.error.message || raw.error.type || 'Raw error object present' 
      };
    }
    
    // Handle OpenAI Responses API specific validation
    if (raw?.object === 'response') {
      if (raw.status !== 'completed') {
        if (!extractedText || extractedText.trim().length === 0) {
          return { status: 'FAIL_EMPTY_OR_INVALID_RESPONSE', reason: `Responses API status=${raw.status} and no output text` };
        }
      }
    }
    
    // Handle Chat Completions specific validation
    if (raw?.object === 'chat.completion') {
      if (!raw.choices?.[0]?.message?.content) {
        return { status: 'FAIL_EMPTY_OR_INVALID_RESPONSE', reason: 'Chat completion had no message content' };
      }
    }
    
    // Check for empty or too short output
    if (!extractedText || extractedText.trim().length < this.MIN_STORY_LENGTH) {
      return { status: 'FAIL_EMPTY_OR_INVALID_RESPONSE', reason: 'Output too short / empty' };
    }
    
    return { status: 'PASS' };
  }

  /**
   * Classify a caught error into a granular failure status
   */
  private classifyError(errorMessage: string, httpStatus?: number): SmokeTestStatus {
    // Auth / transport
    if (httpStatus === 401 || httpStatus === 403 || errorMessage.includes('Invalid API key')) {
      return 'FAIL_AUTH_OR_TRANSPORT';
    }
    if (errorMessage.includes('Network error') || errorMessage.includes('Failed to fetch') || errorMessage.includes('timeout')) {
      return 'FAIL_AUTH_OR_TRANSPORT';
    }
    // Model doesn't exist
    if (httpStatus === 404 || errorMessage.includes('not available') || errorMessage.includes('does not exist') || errorMessage.includes('model_not_found')) {
      return 'FAIL_UNSUPPORTED_MODEL';
    }
    // Payload issues that survived after retry
    if (httpStatus === 400 && (
      errorMessage.includes('Unsupported parameter') ||
      errorMessage.includes('Unsupported value') ||
      errorMessage.includes('does not support') ||
      errorMessage.includes('Only the default')
    )) {
      return 'FAIL_PAYLOAD_INCOMPATIBLE';
    }
    // Timeout
    if (errorMessage.includes('Model test timeout')) {
      return 'FAIL_AUTH_OR_TRANSPORT';
    }
    // Incomplete response
    if (errorMessage.includes('incomplete') || errorMessage.includes('max_output_tokens')) {
      return 'FAIL_EMPTY_OR_INVALID_RESPONSE';
    }
    return 'FAIL_OTHER';
  }

  /**
   * Run smoke test on all available models
   */
  async runAllModels(downloadResults: boolean = false): Promise<SmokeTestSummary> {
    console.log('🚀 Starting Model Smoke Test...');
    console.log('========================================');

    const startTime = Date.now();
    const results: SmokeTestResult[] = [];
    
    // Get all configured providers and their models
    const availableModels = await this.getAllAvailableModels();
    
    if (availableModels.length === 0) {
      console.warn('⚠️ No configured API keys found. Please configure at least one provider.');
      return this.createEmptySummary();
    }

    console.log(`📋 Found ${availableModels.length} models to test across ${this.getConfiguredProviders().length} providers`);
    console.log('');

    // Test models sequentially to avoid rate limits
    for (let i = 0; i < availableModels.length; i++) {
      const model = availableModels[i];
      
      const result = await this.testModel(model);
      results.push(result);
      
      this.logModelResult(result);
    }

    const summary = this.createSummary(results);
    const totalTime = Date.now() - startTime;
    
    console.log('');
    console.log('========================================');
    console.log('🏁 SMOKE TEST COMPLETE');
    console.log(`⏱️ Total time: ${totalTime}ms`);
    console.log('');
    this.logSummary(summary);

    // Download results if requested
    if (downloadResults) {
      await this.downloadResults(summary);
    }

    return summary;
  }

  /**
   * Get all available models from configured providers
   */
  private async getAllAvailableModels(): Promise<ModelInfo[]> {
    const models: ModelInfo[] = [];
    const configuredProviders = this.getConfiguredProviders();
    
    for (const provider of configuredProviders) {
      const apiKey = (ApiKeysManager.getApiKeys() as any)[provider].key;
      if (!apiKey) continue;

      try {
        const client = ModelFactoryV2.createClient(provider, apiKey);
        const defaultModel = ModelFactoryV2.getProviderDefaultModel(provider);
        
        // Add default model (always available)
        models.push({
          id: defaultModel,
          name: defaultModel,
          provider,
          isDefault: true
        });

        // Try to get additional models (may fail, that's ok)
        try {
          const additionalModels = (await client.getAvailableModels(apiKey))
            .slice(0, this.MAX_ADDITIONAL_MODELS_PER_PROVIDER);
          for (const modelId of additionalModels) {
            if (
              modelId !== defaultModel &&
              modelId !== 'o4-mini-deep-research-2025-06-26'
            ) {
              models.push({
                id: modelId,
                name: modelId,
                provider,
                isDefault: false
              });
            }
          }
        } catch (error) {
          void error; // Explicitly ignore error
          console.debug(`Could not fetch additional models for ${provider}:`, error);
        }
      } catch (error) {
        console.error(`Error creating client for ${provider}:`, error);
      }
    }

    return models;
  }

  /**
   * Get list of configured providers
   */
  private getConfiguredProviders(): ModelProvider[] {
    const apiKeys = ApiKeysManager.getApiKeys();
    return (Object.keys(apiKeys) as ModelProvider[]).filter(
      provider => apiKeys[provider].isConfigured && apiKeys[provider].key.length > 0
    );
  }

  /**
   * Test a single model
   */
  private async testModel(model: ModelInfo): Promise<SmokeTestResult> {
    const startTime = Date.now();
    const isAdvancedOnly = model.provider === 'openai'
      ? getOpenAiModelRule(model.id).advancedOnly === true
      : false;
    
    try {
      const apiKey = (ApiKeysManager.getApiKeys() as any)[model.provider].key;
      const client = ModelFactoryV2.createClient(model.provider, apiKey);
      
      const messages = [
        { role: 'user' as const, content: this.TEST_PROMPT }
      ];

      const options = {
        model: model.id,
        debugReturnRaw: true,
        temperature: 0.7
      };

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Model test timeout')), this.MODEL_TIMEOUT);
      });

      const response = await Promise.race([
        this.sendMessageWithRawResponse(client, messages, apiKey, options),
        timeoutPromise
      ]);

      const latency = Date.now() - startTime;
      const { text, raw, endpoint } = this.normalizeResponse(response);
      const evaluation = this.evaluateResult(text, raw);
      const retryAttempted = typeof response === 'object' && response?.retryAttempted === true;

      return {
        provider: model.provider,
        modelId: model.id,
        status: evaluation.status,
        latency,
        rawResponse: raw || { text },
        endpoint,
        error: evaluation.reason,
        httpStatus: evaluation.httpStatus,
        retryAttempted,
        advancedOnly: isAdvancedOnly || undefined,
      };

    } catch (error) {
      const latency = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : String(error);
      const httpStatus = this.extractHttpStatus(error);
      
      return {
        provider: model.provider,
        modelId: model.id,
        status: this.classifyError(errorMessage, httpStatus),
        latency,
        error: errorMessage,
        httpStatus,
        advancedOnly: isAdvancedOnly || undefined,
      };
    }
  }

  /**
   * Send message and attempt to get raw response
   * This tries to get raw data if the client supports it
   */
  private async sendMessageWithRawResponse(
    client: ModelClient, 
    messages: any[], 
    apiKey: string, 
    options: any
  ): Promise<any> {
    try {
      // First try standard call
      const response = await client.sendMessage(messages, apiKey, options);
      
      // If response is already an object with raw data, return it
      if (typeof response === 'object' && response && ((response as any).raw || (response as any).text)) {
        return response;
      }
      
      // If it's a string, wrap it
      if (typeof response === 'string') {
        return { text: response, raw: null };
      }
      
      return response;
    } catch (error) {
      // Re-throw with additional context
      throw error;
    }
  }

  /**
   * Extract HTTP status from error if available
   */
  private extractHttpStatus(error: any): number | undefined {
    if (error?.status) return error.status;
    if (error?.response?.status) return error.response.status;
    if (error?.statusCode) return error.statusCode;
    return undefined;
  }

  /**
   * Log result for a single model
   */
  private logModelResult(result: SmokeTestResult): void {
    const icon = result.status === 'PASS' ? '✅' : '❌';
    console.log('----------------------------------------');
    console.log(`${icon} MODEL SMOKE TEST`);
    console.log(`Provider: ${result.provider}`);
    console.log(`Model: ${result.modelId}${result.advancedOnly ? ' [advancedOnly]' : ''}`);
    if (result.endpoint) {
      console.log(`Endpoint: ${result.endpoint}`);
    }
    console.log(`Status: ${result.status}${result.httpStatus ? ` (HTTP ${result.httpStatus})` : ''}`);
    console.log(`Latency: ${result.latency}ms`);
    if (result.retryAttempted) {
      console.log('🔄 Retry was attempted (payload sanitization)');
    }
    
    if (result.error) {
      console.log(`Error: ${result.error}`);
    }
    
    console.log('----------------------------------------');
    console.log('RAW RESPONSE:');
    if (result.rawResponse) {
      console.dir(result.rawResponse, { depth: null });
    } else {
      console.log('No raw response data available');
    }
    console.log('----------------------------------------');
    console.log('');
  }

  /**
   * Download test results as a text file
   */
  private async downloadResults(summary: SmokeTestSummary): Promise<void> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `model-smoke-test-${timestamp}.txt`;
    
    let content = `MODEL SMOKE TEST RESULTS\n`;
    content += `Generated: ${new Date().toLocaleString()}\n`;
    content += `========================================\n\n`;
    
    // Add summary
    content += `SUMMARY:\n`;
    content += `Total Models: ${summary.totalModels}\n`;
    content += `Passed: ${summary.passed}\n`;
    content += `Failed: ${summary.failed}\n`;
    content += `Success Rate: ${summary.totalModels > 0 ? ((summary.passed / summary.totalModels) * 100).toFixed(1) : '0'}%\n\n`;
    
    // Add results by provider
    for (const [provider, providerResults] of Object.entries(summary.resultsByProvider)) {
      if (providerResults.length === 0) continue;
      
      content += `${provider.toUpperCase()} RESULTS:\n`;
      content += `${'='.repeat(provider.length + 9)}\n`;
      
      for (const result of providerResults) {
        content += `\n`;
        content += `Model: ${result.modelId}\n`;
        content += `Status: ${result.status}\n`;
        content += `Latency: ${result.latency}ms\n`;
        
        if (result.endpoint) {
          content += `Endpoint: ${result.endpoint}\n`;
        }
        
        if (result.httpStatus) {
          content += `HTTP Status: ${result.httpStatus}\n`;
        }
        
        if (result.error) {
          content += `Error: ${result.error}\n`;
        }
        
        content += `\n`;
        content += `RAW RESPONSE:\n`;
        content += `${'-'.repeat(20)}\n`;
        if (result.rawResponse) {
          content += JSON.stringify(result.rawResponse, null, 2);
        } else {
          content += 'No raw response data available';
        }
        content += `\n${'-'.repeat(20)}\n\n`;
      }
      
      content += `\n`;
    }
    
    // Add failed models summary if any
    if (summary.failedModels.length > 0) {
      content += `FAILED MODELS SUMMARY:\n`;
      content += `${'='.repeat(22)}\n`;
      summary.failedModels.forEach(({ provider, modelId, error }) => {
        content += `${provider}/${modelId}: ${error}\n`;
      });
      content += `\n`;
    }
    
    // Create and download file
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    console.log(`📁 Results downloaded to: ${filename}`);
  }

  /**
   * Create summary object from results
   */
  private createSummary(results: SmokeTestResult[]): SmokeTestSummary {
    const resultsByProvider: Record<ModelProvider, SmokeTestResult[]> = {
      openai: [],
      anthropic: [],
      google: [],
      deepseek: [],
      openrouter: []
    };

    const failedModels: Array<{ provider: ModelProvider; modelId: string; status: SmokeTestStatus; error: string }> = [];

    const statusBreakdown: Record<SmokeTestStatus, number> = {
      'PASS': 0,
      'FAIL_AUTH_OR_TRANSPORT': 0,
      'FAIL_UNSUPPORTED_MODEL': 0,
      'FAIL_PAYLOAD_INCOMPATIBLE': 0,
      'FAIL_EMPTY_OR_INVALID_RESPONSE': 0,
      'FAIL_OTHER': 0,
    };

    for (const result of results) {
      resultsByProvider[result.provider].push(result);
      statusBreakdown[result.status]++;
      
      if (result.status !== 'PASS') {
        failedModels.push({
          provider: result.provider,
          modelId: result.modelId,
          status: result.status,
          error: result.error || 'Unknown error'
        });
      }
    }

    const passed = statusBreakdown['PASS'];
    const failed = results.length - passed;

    return {
      totalModels: results.length,
      passed,
      failed,
      statusBreakdown,
      resultsByProvider,
      failedModels
    };
  }

  /**
   * Log final summary
   */
  private logSummary(summary: SmokeTestSummary): void {
    console.log('📊 SUMMARY TABLE:');
    console.table({
      'Total Models': summary.totalModels,
      'Passed': summary.passed,
      'Failed': summary.failed,
      'Success Rate': `${summary.totalModels > 0 ? ((summary.passed / summary.totalModels) * 100).toFixed(1) : '0'}%`
    });

    console.log('');
    console.log('📊 STATUS BREAKDOWN:');
    console.table(summary.statusBreakdown);

    console.log('');
    console.log('📈 RESULTS BY PROVIDER:');
    
    for (const [provider, results] of Object.entries(summary.resultsByProvider)) {
      if (results.length === 0) continue;
      
      const passed = results.filter(r => r.status === 'PASS').length;
      const failed = results.length - passed;
      const avgLatency = results.reduce((sum, r) => sum + r.latency, 0) / results.length;
      
      console.log(`\n${provider.toUpperCase()}:`);
      console.log(`  Models tested: ${results.length}`);
      console.log(`  Passed: ${passed}`);
      console.log(`  Failed: ${failed}`);
      console.log(`  Average latency: ${Math.round(avgLatency)}ms`);
    }

    if (summary.failedModels.length > 0) {
      console.log('');
      console.log('❌ FAILED MODELS:');
      summary.failedModels.forEach(({ provider, modelId, status, error }) => {
        console.log(`  ${provider}/${modelId} [${status}]: ${error}`);
      });
    }

    console.log('');
    if (summary.failed === 0) {
      console.log('🎉 All models passed!');
    } else {
      console.log(`⚠️ ${summary.failed} model(s) failed. Check individual results above.`);
    }
  }

  /**
   * Create empty summary for when no models are configured
   */
  private createEmptySummary(): SmokeTestSummary {
    return {
      totalModels: 0,
      passed: 0,
      failed: 0,
      statusBreakdown: {
        'PASS': 0,
        'FAIL_AUTH_OR_TRANSPORT': 0,
        'FAIL_UNSUPPORTED_MODEL': 0,
        'FAIL_PAYLOAD_INCOMPATIBLE': 0,
        'FAIL_EMPTY_OR_INVALID_RESPONSE': 0,
        'FAIL_OTHER': 0,
      },
      resultsByProvider: { openai: [], anthropic: [], google: [], deepseek: [], openrouter: [] },
      failedModels: []
    };
  }
}

// Create singleton instance
const smokeTest = new ModelSmokeTest();

// Expose on window in development only
if (process.env.NODE_ENV === 'development' || window.location.hostname === 'localhost') {
  (window as any).zedSmokeTest = {
    runAllModels: (downloadResults?: boolean) => smokeTest.runAllModels(downloadResults)
  };
  
  console.log('🔧 Model Smoke Test loaded. Run: await window.zedSmokeTest.runAllModels()');
  console.log('💾 To download results: await window.zedSmokeTest.runAllModels(true)');
}

export type { SmokeTestResult, SmokeTestSummary, SmokeTestStatus };
