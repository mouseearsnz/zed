/**
 * Shared internal interface for all model clients
 * This defines the contract that all model clients must follow
 */

export interface ModelClient {
  /**
   * Send a message to the model
   */
  sendMessage(messages: any[], apiKey: string, options?: any): Promise<string>;

  /**
   * Validate if the API key is correctly formatted
   */
  validateApiKey(apiKey: string): boolean;

  /**
   * Get display name for the provider
   */
  getDisplayName(): string;

  /**
   * Get default model for this provider
   */
  getDefaultModel(): string;

  /**
   * Get list of available models for this provider
   */
  getAvailableModels(apiKey: string): Promise<string[]>;
}

/**
 * Base class for model client implementations
 * Provides common functionality and enforces the interface
 */
export abstract class BaseModelClient implements ModelClient {
  protected provider: string;
  protected apiKey: string;

  constructor(provider: string, apiKey: string) {
    this.provider = provider;
    this.apiKey = apiKey;
  }

  /**
   * Send a message to the model (to be implemented by subclasses)
   */
  abstract sendMessage(messages: any[], apiKey: string, options?: any): Promise<string>;

  /**
   * Get available models for this provider (to be implemented by subclasses)
   */
  abstract getAvailableModels(apiKey: string): Promise<string[]>;

  /**
   * Validate API key format
   */
  validateApiKey(apiKey: string): boolean {
    // Basic validation - can be overridden by subclasses
    return apiKey.length > 0;
  }

  getDisplayName(): string {
    return this.provider.charAt(0).toUpperCase() + this.provider.slice(1);
  }

  getDefaultModel(): string {
    return 'default';
  }

  /**
   * Common error handling
   */
  protected handleError(error: any, context: string): never {
    console.error(`${this.provider} API Error (${context}):`, error);
    throw new Error(`${this.provider} API Error (${context}): ${error.message || error}`);
  }

  /**
   * Mock response for development
   */
  protected createMockResponse(prompt: string): string {
    return `[${this.getDisplayName()} Mock Response] I received your message: "${prompt}". This is a placeholder response for development. Real API integration will be implemented in the next phase.`;
  }
}
