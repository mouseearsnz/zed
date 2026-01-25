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
      // Real OpenAI API implementation
      const model = options?.model || this.getDefaultModel();
      
      // Safe logging (dev only)
      console.log('OpenAI API Request:', {
        provider: 'openai',
        model,
        endpoint: 'https://api.openai.com/v1/chat/completions'
      });
      
      // Call OpenAI API
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.7,
          max_tokens: 2048,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;
        
        console.error('OpenAI API Error:', {
          status: response.status,
          error: truncatedError
        });
        
        return Promise.resolve(this.handleError(`API Error: ${response.status}`, 'Message sending'));
      }

      const data = await response.json();
      const generatedText = data.choices?.[0]?.message?.content || '';
      
      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      console.error('OpenAI API Network Error:', {
        error: error.message || 'Unknown network error'
      });
      return Promise.resolve(this.handleError(error.message || 'Network error', 'Message sending'));
    }
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    try {
      console.log('Fetching OpenAI models...');
      
      const response = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
        },
      });

      if (!response.ok) {
        console.error('Failed to fetch OpenAI models:', response.status);
        return Promise.resolve([]);
      }

      const data = await response.json();
      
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

      console.log(`Found ${chatModels.length} OpenAI models`);
      return chatModels;
    } catch (error) {
      console.error('Error fetching OpenAI models:', error);
      return Promise.resolve([]);
    }
  }
}
