import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

/**
 * OpenAI Model Client Implementation
 * 
 * NOTE: GPT-5 models use different endpoints:
 * - Most GPT-5 models: /v1/chat/completions (standard chat)
 * - GPT-5-pro models: /v1/responses (responses API only)
 * 
 * This client automatically routes to the correct endpoint based on model name.
 */
export class OpenAIClient extends BaseModelClient {
  constructor(apiKey: string) {
    super('openai', apiKey);
  }

  validateApiKey(apiKey: string): boolean {
    // OpenAI API keys typically start with 'sk-'
    return apiKey.startsWith('sk-') && apiKey.length > 20;
  }

  getDisplayName(): string {
    return 'OpenAI';
  }

  getDefaultModel(): string {
    return 'gpt-4o-mini';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Real OpenAI API implementation
      const model = options?.model || this.getDefaultModel();
      
      // Determine if model requires max_completion_tokens instead of max_tokens
      // Newer models like gpt-4, gpt-4o, o1, and gpt-5.x use max_completion_tokens
      const usesMaxCompletionTokens = model.includes('gpt-4') || 
                                       model.includes('gpt-4o') || 
                                       model.includes('o1') ||
                                       model.startsWith('gpt-5');
      
      // Check if this is a responses-only model
      const isResponsesOnlyModel = model.includes('gpt-5-pro-2025-10-06') || 
                                   model.includes('gpt-5-pro-2025-03-19') ||
                                   model.includes('gpt-5-pro');
      
      // Determine endpoint and request format
      const isResponsesEndpoint = isResponsesOnlyModel;
      const endpoint = isResponsesEndpoint 
        ? 'https://api.openai.com/v1/responses'
        : 'https://api.openai.com/v1/chat/completions';
      
      // Build request body based on endpoint type
      let requestBody: any;
      let retryWithoutTemperature = false;
      
      if (isResponsesEndpoint) {
        // Responses API format
        requestBody = {
          model,
          input: messages, // Responses API uses 'input' instead of 'messages'
          temperature: 0.7,
          max_output_tokens: 2048, // Responses API uses 'max_output_tokens'
        };
      } else {
        // Chat completions API format
        requestBody = {
          model,
          messages,
          temperature: 0.7,
          ...(usesMaxCompletionTokens ? { max_completion_tokens: 2048 } : { max_tokens: 2048 }),
        };
      }
      
      console.log('🔍 [OPENAI RAW REQUEST] Full API Request:', {
        url: endpoint,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey.substring(0, 10)}...`,
        },
        body: requestBody, // Full raw request body
        messagesCount: messages.length,
        totalCharacters: messages.reduce((sum: number, msg: any) => sum + (msg.content?.length || 0), 0),
        tokenParam: usesMaxCompletionTokens ? 'max_completion_tokens' : 'max_tokens',
        modelDetection: `${model} -> ${isResponsesEndpoint ? 'responses' : 'chat'} endpoint`,
        endpointType: isResponsesEndpoint ? 'Responses API' : 'Chat Completions API',
        retryAttempted: retryWithoutTemperature,
      });
      
      logger.debug('api:openai', 'Sending request to OpenAI', {
        model,
        endpoint,
        messagesCount: messages.length,
        totalCharacters: messages.reduce((sum: number, msg: any) => sum + (msg.content?.length || 0), 0),
      });
      
      // Call OpenAI API with retry mechanism for unsupported temperature
      let response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      // Retry once if temperature is not supported (Responses API only)
      if (isResponsesEndpoint && !response.ok && response.status === 400) {
        const errorText = await response.text();
        try {
          const errorData = JSON.parse(errorText);
          if (errorData?.error?.message?.includes('Unsupported parameter: \'temperature\'') && !retryWithoutTemperature) {
            console.log('🔄 OpenAI: retrying without temperature (model does not support it)');
            retryWithoutTemperature = true;
            
            // Retry without temperature
            const retryRequestBody = {
              model,
              input: messages,
              max_output_tokens: 2048,
            };
            
            response = await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
              },
              body: JSON.stringify(retryRequestBody),
            });
          }
        } catch (e) {
          // If we can't parse error, just continue with original response
        }
      }

      if (!response.ok) {
        const errorText = await response.text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;
        
        // Log raw error response for debugging
        console.log('🔍 [OPENAI RAW ERROR] Full Error Response:', {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'content-type': response.headers.get('content-type'),
            'openai-organization': response.headers.get('openai-organization'),
            'openai-version': response.headers.get('openai-version'),
            'x-request-id': response.headers.get('x-request-id'),
          },
          errorBody: errorText, // Full raw error response
          truncatedError: truncatedError,
        });
        
        logger.error('api:openai', 'API Error', {
          status: response.status,
          statusText: response.statusText,
          error: truncatedError,
          requestId: response.headers.get('x-request-id'),
        });
        
        return Promise.resolve(this.handleError(`API Error: ${response.status}`, 'Message sending'));
      }

      const data = await response.json();
      
      // Parse response based on endpoint type
      let generatedText = '';
      if (isResponsesEndpoint) {
        // Responses API format - prefer output_text, fallback to message content
        generatedText = data.output_text || 
                     data.output?.find((item: any) => item.type === 'message')?.content?.find((c: any) => c.type === 'output_text')?.text ||
                     data.output?.find((item: any) => item.type === 'message')?.content?.[0]?.text ||
                     '';
      } else {
        // Chat completions API format
        generatedText = data.choices?.[0]?.message?.content || '';
      }
      
      // Log FULL raw OpenAI API response object exactly as received
      console.log('----------------------------------------');
      console.log('🧠 OpenAI RAW API Response');
      console.log('----------------------------------------');
      console.log(`Requested: ${model} | Response: ${data.model || 'Unknown Model'} | Endpoint: ${isResponsesEndpoint ? 'Responses' : 'Chat Completions'}`);
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');
      
      // Also log with structured logger for filtering
      logger.info('api:openai', 'Received API response', {
        status: response.status,
        statusText: response.statusText,
        model: data.model,
        choices: data.choices?.length,
        usage: data.usage,
        generatedTextLength: generatedText.length,
        requestId: response.headers.get('x-request-id'),
        processingTime: response.headers.get('openai-processing-ms'),
      });
      
      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      logger.error('api:openai', 'Network Error', {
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
      logger.debug('api:openai', 'Fetching models');
      
      const response = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        
        // Log raw error response for models endpoint
        console.log('🔍 [OPENAI MODELS ERROR] Full Error Response:', {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'content-type': response.headers.get('content-type'),
            'openai-organization': response.headers.get('openai-organization'),
            'openai-version': response.headers.get('openai-version'),
          },
          errorBody: errorText,
        });
        
        logger.error('api:openai', 'Failed to fetch models', { 
          status: response.status,
          statusText: response.statusText,
          error: errorText.substring(0, 200)
        });
        return Promise.resolve([]);
      }

      const data = await response.json();
      
      // Log the FULL raw OpenAI Models API response object exactly as received
      console.log('----------------------------------------');
      console.log('🧠 OpenAI RAW Models API Response');
      console.log('----------------------------------------');
      console.log('Models List');
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');
      
      // Filter for chat models and sort them
      const chatModels = data.data
        .filter((model: any) => model.id.includes('gpt'))
        .map((model: any) => model.id)
        .sort((a: string, b: string) => {
          // Sort by model capability (newer models first)
          const modelOrder = ['gpt-4', 'gpt-3.5'];
          for (const prefix of modelOrder) {
            const aStarts = a.startsWith(prefix);
            const bStarts = b.startsWith(prefix);
            if (aStarts && !bStarts) return -1;
            if (!aStarts && bStarts) return 1;
          }
          return a.localeCompare(b);
        });
      
      // Log the models response for debugging
      logger.info('api:openai', 'Models API response', {
        status: response.status,
        totalModels: data.data?.length || 0,
        chatModels: chatModels.length,
      });

      logger.info('api:openai', `Found ${chatModels.length} chat models`);
      return chatModels;
    } catch (error) {
      logger.error('api:openai', 'Error fetching models', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return Promise.resolve([]);
    }
  }
}
