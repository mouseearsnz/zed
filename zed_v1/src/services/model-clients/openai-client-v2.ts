import { BaseModelClient } from './internal';
import { logger } from '../../utils/logger';

// ── OpenAI model-level rules ───────────────────────────────────────────────

type TemperatureMode = 'free' | 'default_only' | 'unsupported';
type ReasoningEffortCap = 'low' | 'medium' | 'high' | null; // null = no reasoning param

export interface OpenAiModelRule {
  /** How this model handles the temperature parameter */
  temperature: TemperatureMode;
  /** Maximum reasoning.effort the model accepts (null = don't send reasoning) */
  maxReasoningEffort: ReasoningEffortCap;
  /** Whether the model needs tools (e.g. deep-research) */
  requiresTools?: { type: string }[];
  /** Model that requires special access / is not generally available */
  advancedOnly?: boolean;
  /** Responses API max_output_tokens default */
  maxOutputTokens: number;
}

/**
 * Declarative rules for known OpenAI models.
 * Checked in order — first matching prefix wins.
 */
const MODEL_RULES: Array<{ match: (id: string) => boolean; rule: OpenAiModelRule }> = [
  // ── Deep research (must come before generic o3/o4) ───────────────────
  {
    match: id => id.includes('deep-research'),
    rule: {
      temperature: 'unsupported',
      maxReasoningEffort: 'medium',
      requiresTools: [{ type: 'web_search_preview' }],
      advancedOnly: true,
      maxOutputTokens: 8192,
    },
  },
  // ── o3-mini ──────────────────────────────────────────────────────────
  {
    match: id => id.startsWith('o3-mini'),
    rule: { temperature: 'unsupported', maxReasoningEffort: 'high', maxOutputTokens: 4096 },
  },
  // ── o3 (non-mini) ────────────────────────────────────────────────────
  {
    match: id => id.startsWith('o3'),
    rule: { temperature: 'default_only', maxReasoningEffort: 'high', maxOutputTokens: 4096 },
  },
  // ── o4-mini ──────────────────────────────────────────────────────────
  {
    match: id => id.startsWith('o4-mini'),
    rule: { temperature: 'default_only', maxReasoningEffort: 'medium', maxOutputTokens: 4096 },
  },
  // ── o4 (non-mini, future-proof) ──────────────────────────────────────
  {
    match: id => id.startsWith('o4'),
    rule: { temperature: 'default_only', maxReasoningEffort: 'high', maxOutputTokens: 4096 },
  },
  // ── o1-mini / o1-preview ─────────────────────────────────────────────
  {
    match: id => id.startsWith('o1-mini') || id.startsWith('o1-preview'),
    rule: { temperature: 'unsupported', maxReasoningEffort: null, maxOutputTokens: 4096 },
  },
  // ── o1-pro ───────────────────────────────────────────────────────────
  {
    match: id => id.startsWith('o1-pro'),
    rule: { temperature: 'unsupported', maxReasoningEffort: 'high', maxOutputTokens: 4096 },
  },
  // ── o1 (catch-all) ───────────────────────────────────────────────────
  {
    match: id => id.startsWith('o1'),
    rule: { temperature: 'unsupported', maxReasoningEffort: null, maxOutputTokens: 4096 },
  },
  // ── GPT-5-pro ────────────────────────────────────────────────────────
  {
    match: id => id.startsWith('gpt-5-pro'),
    rule: { temperature: 'free', maxReasoningEffort: 'high', advancedOnly: true, maxOutputTokens: 8192 },
  },
  // ── GPT-5-chat ───────────────────────────────────────────────────────
  {
    match: id => id.includes('gpt-5-chat'),
    rule: { temperature: 'free', maxReasoningEffort: null, maxOutputTokens: 4096 },
  },
  // ── GPT-5-nano ───────────────────────────────────────────────────────
  {
    match: id => id.includes('gpt-5-nano'),
    rule: { temperature: 'free', maxReasoningEffort: 'medium', maxOutputTokens: 8192 },
  },
  // ── GPT-5-mini ───────────────────────────────────────────────────────
  {
    match: id => id.includes('gpt-5-mini'),
    rule: { temperature: 'free', maxReasoningEffort: 'medium', maxOutputTokens: 4096 },
  },
  // ── GPT-5 (catch-all) ────────────────────────────────────────────────
  {
    match: id => id.startsWith('gpt-5'),
    rule: { temperature: 'free', maxReasoningEffort: 'medium', maxOutputTokens: 4096 },
  },
];

/** Fallback for any model not matched above */
const DEFAULT_RULE: OpenAiModelRule = {
  temperature: 'free',
  maxReasoningEffort: null,
  maxOutputTokens: 2048,
};

/** Resolve the rule for a given model id */
export function getOpenAiModelRule(modelId: string): OpenAiModelRule {
  for (const entry of MODEL_RULES) {
    if (entry.match(modelId)) return entry.rule;
  }
  return DEFAULT_RULE;
}

/**
 * Strip or clamp parameters that the target model does not support.
 * Returns a new object — never mutates the input.
 */
export function sanitizeOpenAiRequest(modelId: string, body: Record<string, any>): Record<string, any> {
  const rule = getOpenAiModelRule(modelId);
  const out = { ...body };

  // ── temperature ──────────────────────────────────────────────────────
  if (rule.temperature === 'unsupported') {
    delete out.temperature;
  } else if (rule.temperature === 'default_only') {
    // Only the default value (1) is accepted — remove custom values
    if (out.temperature !== undefined && out.temperature !== 1) {
      delete out.temperature;
    }
  }

  // ── reasoning.effort ─────────────────────────────────────────────────
  if (rule.maxReasoningEffort === null) {
    delete out.reasoning;
  } else if (out.reasoning?.effort) {
    const cap = rule.maxReasoningEffort;
    const order: Record<string, number> = { low: 1, medium: 2, high: 3 };
    if (order[out.reasoning.effort] > order[cap]) {
      out.reasoning = { ...out.reasoning, effort: cap };
    }
  }

  // ── tools requirement ────────────────────────────────────────────────
  if (rule.requiresTools && !out.tools) {
    out.tools = rule.requiresTools;
  }

  return out;
}

// ── Client ─────────────────────────────────────────────────────────────────

/**
 * OpenAI Model Client Implementation
 * 
 * NOTE: GPT-5 models use different endpoints:
 * - Most GPT-5 models: /v1/chat/completions (standard chat)
 * - GPT-5-pro models: /v1/responses (responses API only)
 * 
 * This client automatically routes to the correct endpoint based on model name.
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
    return 'gpt-4o-mini';
  }

  async sendMessage(messages: any[], apiKey: string, options?: any): Promise<string> {
    // Validate API key
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve(this.handleError('Invalid API key format', 'Authentication'));
    }

    try {
      const model = options?.model || this.getDefaultModel();
      const rule = getOpenAiModelRule(model);

      // Determine if model requires max_completion_tokens instead of max_tokens
      const usesMaxCompletionTokens = model.startsWith('o1') ||
                                       model.startsWith('o3') ||
                                       model.startsWith('o4');

      // Check if this is a responses-only model
      const isResponsesEndpoint = model.startsWith('gpt-5') ||
                                  model.startsWith('o1-pro') ||
                                  model.includes('deep-research');

      const endpoint = isResponsesEndpoint
        ? 'https://api.openai.com/v1/responses'
        : 'https://api.openai.com/v1/chat/completions';

      // ── Build raw request body ───────────────────────────────────────
      let rawBody: Record<string, any>;
      if (isResponsesEndpoint) {
        rawBody = {
          model,
          input: messages,
          max_output_tokens: options?.max_output_tokens || rule.maxOutputTokens || 4096,
          temperature: 0.7,
          ...(rule.maxReasoningEffort && { reasoning: { effort: rule.maxReasoningEffort } }),
        };
      } else {
        rawBody = {
          model,
          messages,
          temperature: 0.7,
          ...(usesMaxCompletionTokens
            ? { max_completion_tokens: options?.max_tokens || 2048 }
            : { max_tokens: options?.max_tokens || 2048 }),
        };
      }

      // ── Sanitize against model rules (first pass) ───────────────────
      let requestBody = sanitizeOpenAiRequest(model, rawBody);

      console.log('🔍 [OPENAI RAW REQUEST]', {
        url: endpoint,
        body: requestBody,
        rule: { temperature: rule.temperature, maxReasoningEffort: rule.maxReasoningEffort, advancedOnly: rule.advancedOnly },
        sanitized: JSON.stringify(rawBody) !== JSON.stringify(requestBody),
      });

      logger.debug('api:openai', 'Sending request to OpenAI', {
        model,
        endpoint,
        messagesCount: messages.length,
      });

      // ── First attempt ────────────────────────────────────────────────
      let response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      let retryAttempted = false;

      // ── Auto-retry on 400 payload-incompatible errors ────────────────
      if (!response.ok && response.status === 400) {
        const errorText = await response.clone().text();
        try {
          const errorData = JSON.parse(errorText);
          const msg: string = errorData?.error?.message || '';

          // Detect payload compatibility issues we can fix by stripping params
          const isPayloadIssue =
            msg.includes('Unsupported parameter') ||
            msg.includes('Unsupported value') ||
            msg.includes('does not support') ||
            msg.includes('is not supported with this model') ||
            msg.includes('Only the default') ||
            msg.includes('only supports');

          if (isPayloadIssue) {
            console.log(`🔄 [OPENAI RETRY] Payload incompatible for ${model}: ${msg}`);
            console.log('🔄 [OPENAI RETRY] Stripping temperature + clamping reasoning, retrying…');

            // Aggressively strip: remove temperature entirely, cap reasoning to medium
            const retryBody = { ...requestBody };
            delete retryBody.temperature;
            if (retryBody.reasoning?.effort) {
              const order: Record<string, number> = { low: 1, medium: 2, high: 3 };
              if (order[retryBody.reasoning.effort] > 2) {
                retryBody.reasoning = { ...retryBody.reasoning, effort: 'medium' };
              }
            }

            console.log('🔄 [OPENAI RETRY] Retry body:', retryBody);

            response = await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
              },
              body: JSON.stringify(retryBody),
            });
            retryAttempted = true;
            requestBody = retryBody;
          }
        } catch (_e) {
          // Parse failed — fall through to normal error handling
        }
      }

      // ── Handle non-OK after optional retry ───────────────────────────
      if (!response.ok) {
        const errorText = await response.clone().text();
        const truncatedError = errorText.length > 500 ? errorText.substring(0, 500) + '...' : errorText;

        let userMessage = `API Error: ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          if (errorData?.error?.message) {
            userMessage = errorData.error.message;
            if (errorData.error.code === 'model_not_found' ||
                errorData.error.message.includes('does not exist') ||
                errorData.error.message.includes('not found')) {
              userMessage = `Model "${model}" is not available. This model may not exist yet or requires special access. Please select a different model.`;
            }
          }
        } catch (_e) { /* use status code */ }

        console.log('🔍 [OPENAI RAW ERROR]', {
          status: response.status,
          model,
          endpoint,
          retryAttempted,
          errorBody: errorText,
          userMessage,
        });

        logger.error('api:openai', 'API Error', {
          status: response.status,
          model,
          error: truncatedError,
          requestId: response.headers.get('x-request-id'),
          retryAttempted,
        });

        return Promise.resolve(this.handleError(userMessage, 'Message sending'));
      }

      const data = await response.json();

      // ── Incomplete responses (Responses API only) ────────────────────
      if (isResponsesEndpoint && data.status === 'incomplete') {
        const reason = data.incomplete_details?.reason || 'unknown';
        console.warn(`⚠️ [OPENAI] Incomplete response from ${model}: ${reason}`);

        const partialText = data.output?.find((item: any) => item.type === 'message')?.content?.find((c: any) => c.type === 'output_text')?.text || '';

        if (partialText) {
          logger.warn('api:openai', 'Incomplete response with partial text', { model, reason, partialLength: partialText.length });
          return partialText + '\n\n[Note: Response was incomplete due to token limit. Consider using a model with higher capacity or reducing your prompt length.]';
        } else {
          return Promise.resolve(this.handleError(`Model response incomplete (${reason}). The model may need more output tokens or the request was too complex.`, 'Message sending'));
        }
      }

      // ── Extract generated text ───────────────────────────────────────
      let generatedText = '';
      if (isResponsesEndpoint) {
        generatedText = data.output_text ||
                     data.output?.find((item: any) => item.type === 'message')?.content?.find((c: any) => c.type === 'output_text')?.text ||
                     data.output?.find((item: any) => item.type === 'message')?.content?.[0]?.text ||
                     '';
      } else {
        generatedText = data.choices?.[0]?.message?.content || '';
      }

      // ── Logging ──────────────────────────────────────────────────────
      console.log('----------------------------------------');
      console.log('🧠 OpenAI RAW API Response');
      console.log('----------------------------------------');
      console.log(`Requested: ${model} | Response: ${data.model || 'Unknown Model'} | Endpoint: ${isResponsesEndpoint ? 'Responses' : 'Chat Completions'} | Retry: ${retryAttempted}`);
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');

      logger.info('api:openai', 'Received API response', {
        model: data.model,
        usage: data.usage,
        generatedTextLength: generatedText.length,
        requestId: response.headers.get('x-request-id'),
        endpointType: isResponsesEndpoint ? 'Responses API' : 'Chat Completions API',
        retryAttempted,
      });

      // ── Return ───────────────────────────────────────────────────────
      if (options?.debugReturnRaw) {
        return {
          text: generatedText || this.handleError('No response from API', 'Message sending'),
          raw: data,
          endpoint: isResponsesEndpoint ? '/v1/responses' : '/v1/chat/completions',
          retryAttempted,
        } as any;
      }

      return generatedText || this.handleError('No response from API', 'Message sending');
    } catch (error) {
      logger.error('api:openai', 'Network Error', {
        error: error instanceof Error ? error.message : 'Unknown network error'
      });
      return Promise.resolve(this.handleError(error instanceof Error ? error.message : 'Network error', 'Message sending'));
    }
  }

  async getAvailableModels(apiKey: string): Promise<string[]> {
    if (!this.validateApiKey(apiKey)) {
      return Promise.resolve([]);
    }

    try {
      logger.debug('api:openai', 'Fetching models');
      
      const response = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        
        // Log raw error response for models endpoint
        console.log('🔍 [OPENAI MODELS ERROR] Full Error Response:', {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'content-type': response.headers.get('content-type'),
            'openai-organization': response.headers.get('openai-organization'),
            'openai-version': response.headers.get('openai-version'),
          },
          errorBody: errorText,
        });
        
        logger.error('api:openai', 'Failed to fetch models', { 
          status: response.status,
          statusText: response.statusText,
          error: errorText.substring(0, 200)
        });
        return Promise.resolve([]);
      }

      const data = await response.json();
      
      // Log the FULL raw OpenAI Models API response object exactly as received
      console.log('----------------------------------------');
      console.log('🧠 OpenAI RAW Models API Response');
      console.log('----------------------------------------');
      console.log('Models List');
      console.log('----------------------------------------');
      console.log(JSON.stringify(data, null, 2));
      console.log('----------------------------------------');
      
      // Filter for chat models and sort them
      const chatModels = data.data
        .filter((model: any) => {
          const modelId = model.id;
          // Include GPT and o-series models, exclude specialized/deprecated/non-existent ones
          return (modelId.includes('gpt') || modelId.startsWith('o1') || modelId.startsWith('o3') || modelId.startsWith('o4')) && 
                 !modelId.includes('realtime') && 
                 !modelId.includes('audio') &&
                 !modelId.includes('vision-preview') && // Exclude old vision previews
                 !modelId.includes('fine-tune') && // Exclude fine-tuned models
                 !modelId.includes('transcribe') && // Exclude transcription models
                 !modelId.includes('tts') && // Exclude text-to-speech models
                 !modelId.includes('search-preview') && // Exclude search preview models
                 !modelId.includes('image') && // Exclude image generation models
                 !modelId.includes('instruct') && // Exclude instruct models (deprecated)
                 !modelId.includes('gpt-5-pro'); // Exclude gpt-5-pro (not available yet or requires special access)
        })
        .map((model: any) => model.id)
        .sort((a: string, b: string) => {
          // Enhanced sorting by model capability and version
          const getPriority = (model: string): number => {
            // Priority order: o4 > o3 > GPT-5 > GPT-4.1 > o1 > GPT-4o > GPT-4 > GPT-3.5
            if (model.startsWith('o4')) return 120;
            if (model.startsWith('o3')) return 110;
            if (model.startsWith('gpt-5')) return 100;
            if (model.startsWith('gpt-4.1')) return 90;
            if (model.startsWith('o1')) return 85;
            if (model.includes('gpt-4o')) return 80;
            if (model.includes('gpt-4') && !model.includes('gpt-4o')) return 60;
            if (model.includes('gpt-3.5')) return 40;
            if (model.includes('gpt-3')) return 20;
            return 0;
          };
          
          const priorityDiff = getPriority(b) - getPriority(a);
          if (priorityDiff !== 0) return priorityDiff;
          
          // Within same priority, sort by version (newer first)
          return b.localeCompare(a);
        });
      
      // Log the models response for debugging
      logger.info('api:openai', 'Models API response', {
        status: response.status,
        totalModels: data.data?.length || 0,
        chatModels: chatModels.length,
      });

      logger.info('api:openai', `Found ${chatModels.length} chat models`);
      return chatModels;
    } catch (error) {
      logger.error('api:openai', 'Error fetching models', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return Promise.resolve([]);
    }
  }
}
