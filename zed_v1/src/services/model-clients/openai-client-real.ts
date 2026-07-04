import { BaseModelClient } from './internal';

/**
 * Real OpenAI Model Client Implementation
 * Makes actual API calls to OpenAI Chat Completions API
 */
export class OpenAIClientReal extends BaseModelClient {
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

  async getAvailableModels(_apiKey: string): Promise<string[]> {
    return ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-4', 'gpt-3.5-turbo'];
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      // Convert messages to OpenAI format
      const openaiMessages = messages.map(msg => ({
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: msg.content
      }));

      // Make real API call to OpenAI
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: options?.model || 'gpt-3.5-turbo',
          messages: openaiMessages,
          temperature: options?.temperature || 0.7,
          max_tokens: options?.maxTokens || 4000,
          stream: false, // TODO: Implement streaming in future version
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      return data.choices[0]?.message?.content || 'No response received';
    } catch (error) {
      console.error('OpenAI API Error:', error);
      return this.handleError(error, 'API call');
    }
  }

  /**
   * Stream messages from OpenAI (future implementation)
   */
  async sendMessageStream(
    messages: any[],
    apiKey: string,
    _onChunk: (chunk: string) => void,
    options?: any
  ): Promise<string> {
    // TODO: Implement streaming in future version
    // For now, fall back to non-streaming
    return this.sendMessage(messages, apiKey, options);
  }
}
