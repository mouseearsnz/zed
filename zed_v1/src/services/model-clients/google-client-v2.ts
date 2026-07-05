import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

/**
 * Google Model Client Implementation
 * Implements the ModelClient interface for Google Gemini API
 */
export class GoogleClient extends BaseModelClient {
  constructor(apiKey: string) {
    super('google', apiKey);
  }

  validateApiKey(apiKey: string): boolean {
    // Google API keys have various formats but are typically long
    // For now, be more lenient and just check for basic requirements
    return apiKey.trim().length > 0;
  }

  getDisplayName(): string {
    return 'Google';
  }

 getDefaultModel(): string {
    return 'gemini-2.5-flash';
  }


getApiVersionForModel(model: string): 'v1' | 'v1beta' {
  // Gemini 2.x models use v1
  if (model.startsWith('gemini-2.')) return 'v1';
  
  // Gemini 1.5 models use v1
  if (model.startsWith('gemini-1.5-')) return 'v1';

  // Legacy fallbacks (only if you still use them)
  // If you *don't* need these, you can just return 'v1' always.
  if (model === 'gemini-pro' || model === 'gemini-pro-vision') return 'v1beta';

  // Default to v1 going forward
  return 'v1';
}

 buildGenerateContentUrl(model: string): string {
  const version = this.getApiVersionForModel(model);
  return `https://generativelanguage.googleapis.com/${version}/models/${model}:generateContent`;
}

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }
    
    try {
      // Determine model to use
      const model = options?.model || this.getDefaultModel();
      const apiVersion = this.getApiVersionForModel(model);
      const endpoint = this.buildGenerateContentUrl(model);

      // The account/endpoint combo this app talks to rejects the dedicated
      // system_instruction / systemInstruction field ("Unknown name" from
      // the API), so fold system-role messages (system prompt, RAG context,
      // attachment context) into the first user turn instead of dropping
      // them. This avoids depending on endpoint/version-specific field support.
      const systemText = messages
        .filter(m => m.role === 'system')
        .map(m => m.content)
        .join('\n\n');

      const contents = messages
        .filter(m => m.role !== 'system')
        .map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        }));

      if (systemText) {
        if (contents.length > 0 && contents[0].role === 'user') {
          contents[0] = {
            ...contents[0],
            parts: [{ text: `${systemText}\n\n${contents[0].parts[0].text}` }]
          };
        } else {
          contents.unshift({ role: 'user', parts: [{ text: systemText }] });
        }
      }

      // Log the full request for debugging
      logger.debug('api:google', 'Sending request to Google', {
        model,
        apiVersion,
        endpoint: endpoint,
        systemPromptLength: systemText.length,
        turnCount: contents.length,
      });

      // Call Google Gemini API with dynamic endpoint
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: options?.temperature ?? 0.7,
            topK: 1,
            topP: 0.8,
            maxOutputTokens: options?.max_tokens || 2048,
          }
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;

        console.error('🔍 [GOOGLE RAW ERROR] Full Error Response:', {
          status: response.status,
          model,
          endpoint,
          requestBody: { systemInstructionLength: systemText.length, contents },
          errorBody: errorText,
        });

        logger.error('api:google', 'API Error', {
          status: response.status,
          error: truncatedError
        });

        // Surface Google's actual error message instead of a bare status code
        let userMessage = `API Error: ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          if (errorData?.error?.message) {
            userMessage = errorData.error.message;
          }
        } catch (_e) {
          // Not JSON — fall back to status code
        }
        if (errorText.includes('v1beta')) {
          userMessage += '. The API endpoint may need to be updated. Please check your model configuration.';
        }

        return Promise.resolve(this.handleError(userMessage, 'Message sending'));
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      
      // Log the full API response for debugging
      logger.info('api:google', 'Received API response', {
        status: response.status,
        candidates: data.candidates?.length,
        usageMetadata: data.usageMetadata,
        generatedTextLength: generatedText.length,
      });
      
      // Return response with optional raw data for debugging
      if (options?.debugReturnRaw) {
        return {
          text: generatedText || this.handleError('No response from API', 'Message sending'),
          raw: data,
          endpoint: '/v1/models/generateContent'
        } as any;
      }
      
      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      logger.error('api:google', 'Network Error', {
        error: error instanceof Error ? error.message : 'Unknown network error'
      });
      return Promise.resolve(this.handleError(error instanceof Error ? error.message : 'Network error', 'Message sending'));
    }
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    try {
      logger.debug('api:google', 'Returning known models list');
      
      // Google doesn't have a public models endpoint, so we'll return known models
      // Only include models that are currently available and working
      // Note: gemini-1.5-pro-latest and gemini-1.5-flash-latest are deprecated as of 2025
      const knownModels = [
        'gemini-2.5-flash',
        // Removed deprecated models: gemini-1.5-pro-latest, gemini-1.5-flash-latest (404 errors)
      ].sort((a, b) => {
        // Sort by version and capability: 2.5 > 1.5 > 1.0, Pro > Flash > Vision
        const getPriority = (model: string): number => {
          if (model.includes('2.5')) return 100;
          if (model.includes('2.0')) return 90;
          if (model.includes('1.5')) return 80;
          if (model.includes('1.0')) return 70;
          if (model.includes('pro') && !model.includes('vision')) return 60;
          if (model.includes('flash')) return 50;
          if (model.includes('vision')) return 40;
          return 0;
        };
        
        const priorityDiff = getPriority(b) - getPriority(a);
        if (priorityDiff !== 0) return priorityDiff;
        
        // Within same priority, sort by version (newer first)
        return b.localeCompare(a);
      });

      logger.info('api:google', `Returning ${knownModels.length} known models`);
      return knownModels;
    } catch (error) {
      logger.error('api:google', 'Error validating API key', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return Promise.resolve([]);
    }
  }
}
