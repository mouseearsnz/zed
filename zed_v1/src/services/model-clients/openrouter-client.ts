import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

/**
 * OpenRouter Model Client Implementation
 *
 * OpenRouter exposes an OpenAI-compatible Chat Completions API that routes
 * requests to many upstream providers (OpenAI, Anthropic, Google, DeepSeek, etc).
 * This client mirrors the request/response shape used by the other
 * OpenAI-compatible clients (DeepSeek, OpenAI) but talks to
 * https://openrouter.ai/api/v1 and adds OpenRouter's recommended
 * attribution headers.
 */

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_REFERER = 'https://xedapp.com';
const OPENROUTER_TITLE = 'Xed';

/** Known-current models, preferred first. */
const KNOWN_MODELS = [
  'openai/gpt-4o-mini',
  'openai/gpt-4o',
  'anthropic/claude-3.5-sonnet',
  'google/gemini-flash-1.5',
  'deepseek/deepseek-chat',
];

export class OpenRouterClient extends BaseModelClient {
  constructor(apiKey: string) {
    super('openrouter', apiKey);
  }

  validateApiKey(apiKey: string): boolean {
    // OpenRouter keys are shaped "sk-or-v1-...".
    return apiKey.startsWith('sk-or-') && apiKey.length > 20;
  }

  getDisplayName(): string {
    return 'OpenRouter';
  }

  getDefaultModel(): string {
    return 'openai/gpt-4o-mini';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    if (!apiKey || apiKey.trim().length === 0) {
      return Promise.resolve(this.handleError('Missing API key. Add an OpenRouter API key in settings.', 'Authentication'));
    }
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    const model = options?.model || this.getDefaultModel();
    const endpoint = `${OPENROUTER_BASE_URL}/chat/completions`;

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

    logger.debug('api:openrouter', 'Sending request to OpenRouter', {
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
          'HTTP-Referer': OPENROUTER_REFERER,
          'X-Title': OPENROUTER_TITLE,
        },
        body: JSON.stringify(requestBody),
      });
    } catch (error) {
      logger.error('api:openrouter', 'Network Error', {
        error: error instanceof Error ? error.message : 'Unknown network error',
      });
      return Promise.resolve(this.handleError(
        'Could not reach the OpenRouter API. Check your network connection and try again.',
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
      return Promise.resolve(this.handleError('OpenRouter returned an unreadable response.', 'Message sending'));
    }

    // OpenRouter can return HTTP 200 with an embedded error when the upstream
    // provider it routed to fails (provider routing failure).
    if (data?.error) {
      const message = data.error?.message || 'The upstream provider selected by OpenRouter failed to respond.';
      logger.error('api:openrouter', 'Provider routing error', { model, error: message });
      return Promise.resolve(this.handleError(
        `OpenRouter provider routing failed: ${message}`,
        'Message sending'
      ));
    }

    const generatedText = data.choices?.[0]?.message?.content || '';

    logger.info('api:openrouter', 'Received API response', {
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
        userMessage = 'OpenRouter rejected the API key. Check that it is correct and active.';
        break;
      case 403:
        userMessage = 'OpenRouter denied this request. Check that your API key has access to this model.';
        break;
      case 429:
        userMessage = 'OpenRouter rate limit exceeded. Please wait a moment and try again.';
        break;
      case 404:
        userMessage = `Model "${model}" is not available on OpenRouter. Please select a different model.`;
        break;
      case 502:
      case 503:
        userMessage = 'The upstream provider OpenRouter routed this request to is currently unavailable. Please try again shortly.';
        break;
      default:
        if (response.status >= 500) {
          userMessage = 'OpenRouter is currently unavailable. Please try again shortly.';
        } else {
          userMessage = apiMessage || `API Error: ${response.status}`;
        }
    }

    if (apiMessage && (apiMessage.includes('does not exist') || apiMessage.includes('not found'))) {
      userMessage = `Model "${model}" is not available. Please select a different model.`;
    }

    logger.error('api:openrouter', 'API Error', {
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

    try {
      logger.debug('api:openrouter', 'Fetching models catalogue');

      const response = await fetch(`${OPENROUTER_BASE_URL}/models`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': OPENROUTER_REFERER,
          'X-Title': OPENROUTER_TITLE,
        },
      });

      if (!response.ok) {
        logger.error('api:openrouter', 'Failed to fetch models, falling back to known list', {
          status: response.status,
        });
        return [...KNOWN_MODELS];
      }

      const data = await response.json();
      const modelIds: string[] = (data?.data || [])
        .map((model: any) => model.id)
        .filter((id: any): id is string => typeof id === 'string' && id.length > 0);

      if (modelIds.length === 0) {
        logger.debug('api:openrouter', 'Models catalogue empty, falling back to known list');
        return [...KNOWN_MODELS];
      }

      // Surface the curated defaults first (in their preferred order), then the
      // rest of OpenRouter's full catalogue alphabetically.
      const knownSet = new Set(KNOWN_MODELS);
      const rest = modelIds.filter(id => !knownSet.has(id)).sort((a, b) => a.localeCompare(b));
      const orderedKnown = KNOWN_MODELS.filter(id => modelIds.includes(id));

      logger.info('api:openrouter', `Found ${modelIds.length} models`);
      return [...orderedKnown, ...rest];
    } catch (error) {
      logger.error('api:openrouter', 'Error fetching models, falling back to known list', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return [...KNOWN_MODELS];
    }
  }
}
