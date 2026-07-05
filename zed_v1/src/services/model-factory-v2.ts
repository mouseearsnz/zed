import { ModelClient } from './model-clients/internal';
import { OpenAIClient } from './model-clients/openai-client-v2';
import { AnthropicClient } from './model-clients/anthropic-client-v2';
import { GoogleClient } from './model-clients/google-client-v2';
import { DeepSeekClient } from './model-clients/deepseek-client';
import { OpenRouterClient } from './model-clients/openrouter-client';
import { ModelProvider } from '../types';

/**
 * Model Factory V2
 * Creates and manages model client instances with the new architecture
 */
export class ModelFactoryV2 {
  private static clients: Map<string, ModelClient> = new Map();

  /**
   * Create a model client instance
   */
  static createClient(provider: ModelProvider, apiKey: string): ModelClient {
    const cacheKey = `${provider}_${apiKey.substring(0, 10)}`;

    // Never cache or return a cached client for dummy/empty keys
    if (!apiKey || apiKey === 'dummy-key' || apiKey.trim().length === 0) {
      return this.instantiateClient(provider, apiKey);
    }

    // Evict any stale dummy-key entry for this provider
    const dummyKey = `${provider}_dummy-key`;
    if (this.clients.has(dummyKey)) {
      this.clients.delete(dummyKey);
    }

    if (this.clients.has(cacheKey)) {
      return this.clients.get(cacheKey)!;
    }

    const client = this.instantiateClient(provider, apiKey);
    this.clients.set(cacheKey, client);
    return client;
  }

  private static instantiateClient(provider: ModelProvider, apiKey: string): ModelClient {
    switch (provider) {
      case 'openai':    return new OpenAIClient(apiKey);
      case 'anthropic': return new AnthropicClient(apiKey);
      case 'google':    return new GoogleClient(apiKey);
      case 'deepseek':  return new DeepSeekClient(apiKey);
      case 'openrouter': return new OpenRouterClient(apiKey);
      default:          throw new Error(`Unsupported provider: ${provider}`);
    }
  }

  /**
   * Get all available providers
   */
  static getAvailableProviders(): ModelProvider[] {
    return ['openai', 'anthropic', 'google', 'deepseek', 'openrouter'];
  }

  /**
   * Get display name for a provider
   */
  static getProviderDisplayName(provider: ModelProvider): string {
    const client = this.createClient(provider, 'dummy-key');
    return client.getDisplayName();
  }

  /**
   * Get default model for a provider
   */
  static getProviderDefaultModel(provider: ModelProvider): string {
    const client = this.createClient(provider, 'dummy-key');
    return client.getDefaultModel();
  }

  /**
   * Clear all client instances (useful for testing)
   */
  static clearClients(): void {
    this.clients.clear();
  }
}
