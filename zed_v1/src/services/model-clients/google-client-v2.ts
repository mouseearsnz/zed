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
    // For now, be more lenient and just check for basic requirements
    return apiKey.trim().length > 0;
  }

  getDisplayName(): string {
    return 'Google';
  }

 getDefaultModel(): string {
    return 'gemini-2.5-flash';
  }


getApiVersionForModel(model: string): 'v1' | 'v1beta' {
  // Gemini 2.x models use v1
  if (model.startsWith('gemini-2.')) return 'v1';
  
  // Gemini 1.5 models use v1
  if (model.startsWith('gemini-1.5-')) return 'v1';

  // Legacy fallbacks (only if you still use them)
  // If you *don't* need these, you can just return 'v1' always.
  if (model === 'gemini-pro' || model === 'gemini-pro-vision') return 'v1beta';

  // Default to v1 going forward
  return 'v1';
}

 buildGenerateContentUrl(model: string): string {
  const version = this.getApiVersionForModel(model);
  return `https://generativelanguage.googleapis.com/${version}/models/${model}:generateContent`;
}

  async sendMessage(messages: any[], apiKey: string): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }
    
    try {
      // Determine model to use
      const model = this.getDefaultModel();
      const apiVersion = this.getApiVersionForModel(model);
      const endpoint = this.buildGenerateContentUrl(model);
      
      // Safe logging (dev only)
      console.log('Google API Request:', {
        provider: 'google',
        model,
        apiVersion,
        endpoint: endpoint // Log full endpoint for debugging
      });
      
      // Real Google Gemini API implementation
      const lastMessage = messages[messages.length - 1];
      const prompt = lastMessage?.content || '';
      
      // Call Google Gemini API with dynamic endpoint
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: prompt
            }]
          }],
          generationConfig: {
            temperature: 0.7,
            topK: 1,
            topP: 0.8,
            maxOutputTokens: 2048,
          }
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;
        
        console.error('Google API Error:', {
          status: response.status,
          error: truncatedError
        });
        
        // Improved error handling with API version suggestions
        let userMessage = `API Error: ${response.status}`;
        if (errorText.includes('v1beta')) {
          userMessage += '. The API endpoint may need to be updated. Please check your model configuration.';
        }
        
        return Promise.resolve(this.handleError(userMessage, 'Message sending'));
      }

      const data = await response.json();
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      
      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      console.error('Google API Network Error:', {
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
      console.log('Fetching Google models...');
      
      // Google doesn't have a public models endpoint, so we'll return known models
      // In a real implementation, you might maintain a list of known models
      const knownModels = [
        'gemini-2.5-flash',
        'gemini-2.5-pro',
        'gemini-1.5-pro',
        'gemini-1.5-flash',
        'gemini-1.5-flash-8b',
        'gemini-pro',
        'gemini-pro-vision'
      ];

      console.log(`Returning ${knownModels.length} Google models`);
      return knownModels;
    } catch (error) {
      console.error('Error validating Google API key:', error);
      return Promise.resolve([]);
    }
  }
}
