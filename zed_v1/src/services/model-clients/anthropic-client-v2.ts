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
}
