import { BaseModelClient } from './internal';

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
    return apiKey.length > 10;
  }

  getDisplayName(): string {
    return 'Google';
  }

  getDefaultModel(): string {
    return 'gemini-pro';
  }

  async sendMessage(messages: any[], apiKey: string): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Mock implementation for development
      // In production, this would make actual API calls to Google Gemini
      const lastMessage = messages[messages.length - 1];
      const prompt = lastMessage?.content || '';
      
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 2000 + Math.random() * 2000));
      
      return this.createMockResponse(prompt);
    } catch (error) {
      return Promise.resolve(this.handleError(error, 'Message sending'));
    }
  }
}
