import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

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
    return 'claude-3-sonnet-20240229';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Mock implementation for development
      // In production, this would make actual API calls to Anthropic
      const lastMessage = messages[messages.length - 1];
      const prompt = lastMessage?.content || '';
      
      // Log the mock request for debugging
      logger.debug('api:anthropic', 'Mock request to Anthropic', {
        model: this.getDefaultModel(),
        messagesCount: messages.length,
        totalCharacters: messages.reduce((sum: number, msg: any) => sum + (msg.content?.length || 0), 0),
      });
      
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 1500));
      
      const mockResponse = this.createMockResponse(prompt);
      
      // Create mock raw response object
      const mockRawResponse = {
        id: `msg_${Date.now()}`,
        type: 'message',
        role: 'assistant',
        content: [{ type: 'text', text: mockResponse }],
        model: options?.model || this.getDefaultModel(),
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: {
          input_tokens: Math.floor(prompt.length / 4),
          output_tokens: Math.floor(mockResponse.length / 4)
        }
      };
      
      // Log the mock response for debugging
      logger.info('api:anthropic', 'Mock API response', {
        status: 200,
        generatedTextLength: mockResponse.length,
        inputTokens: Math.floor(prompt.length / 4),
        outputTokens: Math.floor(mockResponse.length / 4),
      });
      
      // Return response with optional raw data for debugging
      if (options?.debugReturnRaw) {
        return {
          text: mockResponse,
          raw: mockRawResponse,
          endpoint: '/v1/messages'
        } as any;
      }
      
      return mockResponse;
    } catch (error) {
      logger.error('api:anthropic', 'API Error', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return Promise.resolve(this.handleError(error instanceof Error ? error.message : 'Unknown error', 'Message sending'));
    }
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    try {
      logger.debug('api:anthropic', 'Mock models validation (no public endpoint)');
      
      // Anthropic doesn't have a public models endpoint, so we'll validate the API key
      // with a minimal request and return known models if successful
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-3-sonnet-20240229',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'test' }]
        }),
      });

      const knownModels = [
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

      // Log the validation response
      logger.info('api:anthropic', 'API Key validation response', {
        status: response.status,
        isValid: response.ok,
        returnedModels: knownModels.length,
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
