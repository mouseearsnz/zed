import { BaseModelClient } from './internal';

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
      
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 1500));
      
      return this.createMockResponse(prompt);
    } catch (error) {
      return Promise.resolve(this.handleError(error, 'Message sending'));
    }
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    try {
      console.log('Fetching Anthropic models...');
      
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

      // Anthropic doesn't have a models endpoint, so we'll return known models
      // In a real implementation, you might maintain a list of known models
      const knownModels = [
        'claude-3-5-sonnet-20241022',
        'claude-3-5-haiku-20241022',
        'claude-3-opus-20240229',
        'claude-3-sonnet-20240229',
        'claude-3-haiku-20240307'
      ];

      console.log(`Returning ${knownModels.length} Anthropic models`);
      return knownModels;
    } catch (error) {
      console.error('Error validating Anthropic API key:', error);
      return Promise.resolve([]);
    }
  }
}
