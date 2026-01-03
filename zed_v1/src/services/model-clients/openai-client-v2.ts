import { BaseModelClient } from './internal';

/**
 * OpenAI Model Client Implementation
 * Implements the ModelClient interface for OpenAI API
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
    return 'gpt-3.5-turbo';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Mock implementation for development
      // In production, this would make actual API calls to OpenAI
      const lastMessage = messages[messages.length - 1];
      const prompt = lastMessage?.content || '';
      
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 1000));
      
      return this.createMockResponse(prompt);
    } catch (error) {
      return Promise.resolve(this.handleError(error, 'Message sending'));
    }
  }
}
