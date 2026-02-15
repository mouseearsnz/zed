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

  // Cache for unsupported parameters and temperature compatibility
  private static unsupportedParamsCache = new Map<string, Set<string>>();
  private static temperatureModeCache = new Map<string, "free" | "default_only" | "unsupported">();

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

  // Get model-aware defaults for Responses API
  private getResponsesDefaults(model: string): { max_output_tokens: number; reasoning?: { effort: 'low' | 'medium' | 'high' } } {
    if (model.startsWith('gpt-5-pro')) {
      return { 
        max_output_tokens: 512, // Smaller default for pro models (faster, cheaper)
        reasoning: { effort: 'low' } // Use low reasoning effort for speed
      };
    } else if (model.startsWith('gpt-5')) {
      return { 
        max_output_tokens: 768, // Standard default for regular GPT-5
        reasoning: { effort: 'medium' } // Medium reasoning for quality/speed balance
      };
    } else {
      // Fallback for other models
      return { 
        max_output_tokens: 2048 // Large default for compatibility
      };
    }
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
                                   model.includes('gpt-5-pro') ||
                                   model.startsWith('gpt-5'); // ALL GPT-5 models use responses endpoint
      
      // Check cache for unsupported parameters and temperature compatibility
      const cachedUnsupportedParams = OpenAIClient.unsupportedParamsCache.get(model);
      const temperatureMode = OpenAIClient.temperatureModeCache.get(model) || 'free';
      const hasTemperatureUnsupported = cachedUnsupportedParams?.has('temperature');
      
      // Determine endpoint and request format
      const isResponsesEndpoint = isResponsesOnlyModel;
      const endpoint = isResponsesEndpoint 
        ? 'https://api.openai.com/v1/responses'
        : 'https://api.openai.com/v1/chat/completions';
      
      // Get model-aware defaults for Responses API
      const defaults = this.getResponsesDefaults(model);
      
      // Build request body based on endpoint type
      let requestBody: any;
      if (isResponsesEndpoint) {
        // Responses API format - use model-aware defaults, handle temperature based on cache
        const shouldIncludeTemperature = temperatureMode === 'free' && !hasTemperatureUnsupported;
        
        requestBody = {
          model,
          input: messages, // Responses API uses 'input' instead of 'messages'
          max_output_tokens: options?.max_output_tokens || defaults.max_output_tokens || 4096,
          ...(defaults.reasoning && { reasoning: defaults.reasoning }),
          ...(shouldIncludeTemperature && { temperature: 0.7 }),
        };
      } else {
        // Chat completions API format
        requestBody = {
          model,
          messages,
          temperature: 0.7,
          ...(usesMaxCompletionTokens ? { max_completion_tokens: options?.max_tokens || 2048 } : { max_tokens: options?.max_tokens || 2048 }),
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
        temperatureMode,
        hasTemperatureUnsupported,
        retryAttempted: false,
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

      let retryAttempted = false;

      // Retry once if temperature is not supported (Responses API only)
      if (isResponsesEndpoint && !response.ok && response.status === 400) {
        const errorText = await response.clone().text();
        try {
          const errorData = JSON.parse(errorText);
          if (errorData?.error?.message?.includes('Unsupported parameter: \'temperature\'') && !hasTemperatureUnsupported) {
            console.log('🔄 OpenAI: retrying without temperature (model does not support it)');
            
            // Cache this unsupported parameter for future requests
            if (!OpenAIClient.unsupportedParamsCache.has(model)) {
              OpenAIClient.unsupportedParamsCache.set(model, new Set(['temperature']));
            }
            
            // Cache temperature mode for this model
            if (errorData?.error?.message?.includes('Only default (1) value is supported')) {
              OpenAIClient.temperatureModeCache.set(model, 'default_only');
            } else {
              OpenAIClient.temperatureModeCache.set(model, 'unsupported');
            }
            
            // Retry without temperature
            const retryRequestBody = {
              model,
              input: messages,
              max_output_tokens: options?.max_output_tokens || defaults.max_output_tokens || 4096,
              ...(defaults.reasoning && { reasoning: defaults.reasoning }),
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
        const errorText = await response.clone().text();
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
      const startTime = performance.now();
      console.log('----------------------------------------');
      console.log('🧠 OpenAI RAW API Response');
      console.log('----------------------------------------');
      console.log(`Requested: ${model} | Response: ${data.model || 'Unknown Model'} | Endpoint: ${isResponsesEndpoint ? 'Responses' : 'Chat Completions'}`);
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');
      
      // DEV-only timing log
      if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
        const latency = Math.round(performance.now() - startTime);
        console.log(`OpenAI responses latency: ${latency}ms (model=${model}, effort=${defaults.reasoning?.effort || 'default'}, max_output_tokens=${defaults.max_output_tokens}, temperatureMode=${temperatureMode})`);
      }
      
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
        endpointType: isResponsesEndpoint ? 'Responses API' : 'Chat Completions API',
        temperatureMode,
        hasTemperatureUnsupported,
        retryAttempted,
      });
      
      // Return response with optional raw data for debugging
      if (options?.debugReturnRaw) {
        return {
          text: generatedText || this.handleError('No response from API', 'Message sending'),
          raw: data,
          endpoint: isResponsesEndpoint ? '/v1/responses' : '/v1/chat/completions'
        } as any;
      }
      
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
        .filter((model: any) => {
          const modelId = model.id;
          // Include GPT models with more comprehensive filtering
          return modelId.includes('gpt') && 
                 !modelId.includes('realtime') && 
                 !modelId.includes('audio') &&
                 !modelId.includes('vision-preview') && // Exclude old vision previews
                 !modelId.includes('fine-tune') && // Exclude fine-tuned models
                 !modelId.includes('transcribe') && // Exclude transcription models
                 !modelId.includes('tts') && // Exclude text-to-speech models
                 !modelId.includes('search-preview') && // Exclude search preview models
                 !modelId.includes('image') && // Exclude image generation models
                 !modelId.includes('instruct') && // Exclude instruct models (deprecated)
                 !modelId.startsWith('gpt-5'); // Exclude all GPT-5 models (beta/experimental, API timeout issues)
        })
        .map((model: any) => model.id)
        .sort((a: string, b: string) => {
          // Enhanced sorting by model capability and version
          const getPriority = (model: string): number => {
            // Priority order: newest GPT-5 > GPT-4o > GPT-4 > GPT-3.5
            if (model.startsWith('gpt-5')) return 100;
            if (model.includes('gpt-4o')) return 80;
            if (model.includes('gpt-4') && !model.includes('gpt-4o')) return 60;
            if (model.includes('gpt-3.5')) return 40;
            if (model.includes('gpt-3')) return 20;
            return 0;
          };
          
          const priorityDiff = getPriority(b) - getPriority(a);
          if (priorityDiff !== 0) return priorityDiff;
          
          // Within same priority, sort by version (newer first)
          return b.localeCompare(a);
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
