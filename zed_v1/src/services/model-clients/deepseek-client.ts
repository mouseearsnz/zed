import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

/**
 * DeepSeek Model Client Implementation
 *
 * DeepSeek exposes an OpenAI-compatible Chat Completions API, so this client
 * mirrors the request/response shape used by OpenAIClient but talks to
 * https://api.deepseek.com instead.
 */

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

/** Known-current models, preferred first. Legacy aliases are kept for backwards compatibility. */
const KNOWN_MODELS = ['deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-chat', 'deepseek-reasoner'];

export class DeepSeekClient extends BaseModelClient {
  constructor(apiKey: string) {
    super('deepseek', apiKey);
  }

  validateApiKey(apiKey: string): boolean {
    // DeepSeek keys follow the same "sk-..." shape as OpenAI's.
    return apiKey.startsWith('sk-') && apiKey.length > 20;
  }

  getDisplayName(): string {
    return 'DeepSeek';
  }

  getDefaultModel(): string {
    return 'deepseek-v4-flash';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    if (!apiKey || apiKey.trim().length === 0) {
      return Promise.resolve(this.handleError('Missing API key. Add a DeepSeek API key in settings.', 'Authentication'));
    }
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    const model = options?.model || this.getDefaultModel();
    const endpoint = `${DEEPSEEK_BASE_URL}/chat/completions`;

    const requestBody = {
      model,
      messages: messages.map(msg => ({
        role: msg.role,
        content: msg.content,
      })),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.max_tokens || 2048,
      stream: false,
    };

    logger.debug('api:deepseek', 'Sending request to DeepSeek', {
      model,
      endpoint,
      messagesCount: messages.length,
    });

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });
    } catch (error) {
      logger.error('api:deepseek', 'Network Error', {
        error: error instanceof Error ? error.message : 'Unknown network error',
      });
      return Promise.resolve(this.handleError(
        'Could not reach the DeepSeek API. Check your network connection and try again.',
        'Message sending'
      ));
    }

    if (!response.ok) {
      return Promise.resolve(await this.handleErrorResponse(response, model));
    }

    let data: any;
    try {
      data = await response.json();
    } catch (error) {
      return Promise.resolve(this.handleError('DeepSeek returned an unreadable response.', 'Message sending'));
    }

    const generatedText = data.choices?.[0]?.message?.content || '';

    logger.info('api:deepseek', 'Received API response', {
      model: data.model,
      usage: data.usage,
      generatedTextLength: generatedText.length,
    });

    if (options?.debugReturnRaw) {
      return {
        text: generatedText || this.handleError('No response from API', 'Message sending'),
        raw: data,
        endpoint: '/chat/completions',
      } as any;
    }

    return generatedText || this.handleError('No response from API', 'Message sending');
  }

  private async handleErrorResponse(response: Response, model: string): Promise<never> {
    const errorText = await response.clone().text().catch(() => '');
    const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;

    let apiMessage = '';
    try {
      const errorData = JSON.parse(errorText);
      apiMessage = errorData?.error?.message || '';
    } catch (_e) {
      // Not JSON — fall back to status-based messaging below.
    }

    let userMessage: string;
    switch (response.status) {
      case 401:
      case 403:
        userMessage = 'DeepSeek rejected the API key. Check that it is correct and active.';
        break;
      case 429:
        userMessage = 'DeepSeek rate limit exceeded. Please wait a moment and try again.';
        break;
      case 404:
        userMessage = `Model "${model}" is not available on DeepSeek. Please select a different model.`;
        break;
      default:
        if (response.status >= 500) {
          userMessage = 'DeepSeek is currently unavailable. Please try again shortly.';
        } else {
          userMessage = apiMessage || `API Error: ${response.status}`;
        }
    }

    if (apiMessage && (apiMessage.includes('does not exist') || apiMessage.includes('not found'))) {
      userMessage = `Model "${model}" is not available. Please select a different model.`;
    }

    logger.error('api:deepseek', 'API Error', {
      status: response.status,
      model,
      error: truncatedError,
      requestId: response.headers.get('x-request-id'),
    });

    return this.handleError(userMessage, 'Message sending');
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    // DeepSeek's model catalogue is small and stable; return the known list
    // directly rather than hitting the network for a models list.
    logger.debug('api:deepseek', 'Returning known models list');
    return Promise.resolve([...KNOWN_MODELS]);
  }
}
