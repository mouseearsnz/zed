import { ModelClient, ModelProvider } from '../types';
import { OpenAIClient } from './model-clients/openai-client';
import { AnthropicClient } from './model-clients/anthropic-client';
import { GoogleClient } from './model-clients/google-client';

/**
 * Factory for creating model client instances.
 * 
 * This provides a clean interface for the UI to get the appropriate
 * client without needing to know about specific implementations.
 */
export class ModelFactory {
  /**
   * Create a model client for the specified provider
   */
  static createClient(provider: ModelProvider, apiKey: string): ModelClient {
    switch (provider) {
      case 'openai':
        return new OpenAIClient(apiKey);
      case 'anthropic':
        return new AnthropicClient(apiKey);
      case 'google':
        return new GoogleClient(apiKey);
      default:
        throw new Error(`Unsupported model provider: ${provider}`);
    }
  }

  /**
   * Get available model providers
   */
  static getAvailableProviders(): ModelProvider[] {
    return ['openai', 'anthropic', 'google'];
  }

  /**
   * Get display name for a provider
   */
  static getProviderDisplayName(provider: ModelProvider): string {
    switch (provider) {
      case 'openai':
        return 'OpenAI';
      case 'anthropic':
        return 'Anthropic';
      case 'google':
        return 'Google';
      default:
        return 'Unknown';
    }
  }

  /**
   * Get default model name for a provider
   */
  static getDefaultModel(provider: ModelProvider): string {
    switch (provider) {
      case 'openai':
        return 'gpt-3.5-turbo';
      case 'anthropic':
        return 'claude-3-sonnet-20240229';
      case 'google':
        return 'gemini-pro';
      default:
        return 'unknown';
    }
  }
}
