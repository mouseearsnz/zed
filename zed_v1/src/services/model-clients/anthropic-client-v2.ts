import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

/**
 * Resolve the Anthropic API base URL.
 * In browser dev mode, route through Vite's proxy to bypass CORS.
 * In Tauri or production builds, call the API directly.
 */
function getAnthropicBaseUrl(): string {
  const isDev = typeof window !== 'undefined' &&
    (window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1');
  const isTauri = typeof (window as any).__TAURI__ !== 'undefined';

  if (isDev && !isTauri) {
    // Use Vite dev proxy to avoid CORS
    return '/api/anthropic';
  }
  return 'https://api.anthropic.com';
}

/**
 * Anthropic Model Client Implementation
 * Implements the ModelClient interface for Anthropic Claude API
 */
export class AnthropicClient extends BaseModelClient {
  constructor(apiKey: string) {
    super('anthropic', apiKey);
  }

  validateApiKey(apiKey: string): boolean {
    // Anthropic API keys typically start with 'sk-ant-'
    return apiKey.startsWith('sk-ant-') && apiKey.length > 20;
  }

  getDisplayName(): string {
    return 'Anthropic';
  }

  getDefaultModel(): string {
    return 'claude-3-7-sonnet-20250219';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Real Anthropic API implementation
      const model = options?.model || this.getDefaultModel();
      const baseUrl = getAnthropicBaseUrl();
      const endpoint = `${baseUrl}/v1/messages`;
      
      // Log the request for debugging
      logger.debug('api:anthropic', 'Sending request to Anthropic', {
        model,
        endpoint,
        messagesCount: messages.length,
        totalCharacters: messages.reduce((sum: number, msg: any) => sum + (msg.content?.length || 0), 0),
      });
      
      // Build request body
      const requestBody = {
        model,
        max_tokens: options?.max_tokens || 4096,
        messages: messages.map(msg => ({
          role: msg.role,
          content: msg.content
        })),
        temperature: options?.temperature ?? 0.7,
      };
      
      console.log('🔍 [ANTHROPIC RAW REQUEST] Full API Request:', {
        url: endpoint,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': `${apiKey.substring(0, 10)}...`,
          'anthropic-version': '2023-06-01',
        },
        body: requestBody,
        messagesCount: messages.length,
        totalCharacters: messages.reduce((sum: number, msg: any) => sum + (msg.content?.length || 0), 0),
      });
      
      // Call Anthropic API
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.clone().text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;
        
        // Parse error to provide better user feedback
        let userMessage = `API Error: ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          if (errorData?.error?.message) {
            userMessage = errorData.error.message;
          }
        } catch (e) {
          // If we can't parse, use status code
        }
        
        // Log raw error response for debugging
        console.log('🔍 [ANTHROPIC RAW ERROR] Full Error Response:', {
          status: response.status,
          statusText: response.statusText,
          model,
          endpoint,
          headers: {
            'content-type': response.headers.get('content-type'),
            'request-id': response.headers.get('request-id'),
          },
          errorBody: errorText,
          truncatedError: truncatedError,
          userMessage,
        });
        
        logger.error('api:anthropic', 'API Error', {
          status: response.status,
          statusText: response.statusText,
          model,
          error: truncatedError,
          requestId: response.headers.get('request-id'),
        });
        
        return Promise.resolve(this.handleError(userMessage, 'Message sending'));
      }

      const data = await response.json();
      const generatedText = data.content?.[0]?.text || '';
      
      // Log FULL raw Anthropic API response object exactly as received
      console.log('----------------------------------------');
      console.log('🧠 Anthropic RAW API Response');
      console.log('----------------------------------------');
      console.log(`Requested: ${model} | Response: ${data.model || 'Unknown Model'}`);
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');
      
      // Also log with structured logger for filtering
      logger.info('api:anthropic', 'Received API response', {
        status: response.status,
        statusText: response.statusText,
        model: data.model,
        stopReason: data.stop_reason,
        usage: data.usage,
        generatedTextLength: generatedText.length,
        requestId: response.headers.get('request-id'),
      });
      
      // Return response with optional raw data for debugging
      if (options?.debugReturnRaw) {
        return {
          text: generatedText || this.handleError('No response from API', 'Message sending'),
          raw: data,
          endpoint: '/v1/messages'
        } as any;
      }
      
      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      logger.error('api:anthropic', 'Network Error', {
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
      logger.debug('api:anthropic', 'Mock models validation (no public endpoint)');
      
      // Anthropic doesn't have a public models list endpoint.
      // Return known models directly — no validation fetch needed.
      const knownModels = [
        'claude-sonnet-4-20250514',
        'claude-3-7-sonnet-20250219',
        'claude-3-5-sonnet-20241022',
        'claude-3-5-haiku-20241022', 
        'claude-3-5-sonnet-20240620',
        'claude-3-opus-20240229',
        'claude-3-sonnet-20240229',
        'claude-3-haiku-20240307'
      ].sort((a, b) => {
        // Sort by capability: Sonnet > Haiku > Opus, then by date
        const getPriority = (model: string): number => {
          if (model.includes('sonnet')) return 100;
          if (model.includes('haiku')) return 80;
          if (model.includes('opus')) return 60;
          return 0;
        };
        
        const priorityDiff = getPriority(b) - getPriority(a);
        if (priorityDiff !== 0) return priorityDiff;
        
        // Within same family, sort by date (newer first)
        return b.localeCompare(a);
      });

      logger.info('api:anthropic', `Returning ${knownModels.length} known models`);
      return knownModels;
    } catch (error) {
      logger.error('api:anthropic', 'Error validating API key', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return Promise.resolve([]);
    }
  }
}
