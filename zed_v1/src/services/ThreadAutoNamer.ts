import { ModelFactoryV2 } from './model-factory-v2';
import { ModelProvider } from '../types';

/**
 * Automatically generates a short, descriptive title for a chat thread
 * based on the first user + assistant message exchange.
 *
 * Fires as a background task — callers should not await the result
 * unless they need to (e.g. for tests).
 */

const DEFAULT_THREAD_NAMES = new Set([
  'new chat',
  'main',
  'untitled',
  'new thread',
  '',
]);

/** Returns true when the thread/chat still has a placeholder name. */
export function isDefaultName(name: string): boolean {
  return DEFAULT_THREAD_NAMES.has(name.trim().toLowerCase());
}

/**
 * Ask the LLM for a short title that summarises the conversation so far.
 *
 * @param userMessage   The first (or most recent) user message.
 * @param assistantMessage  The corresponding assistant reply.
 * @param provider      Which model provider to use.
 * @param apiKey        The API key for that provider.
 * @param model         Optional model override (defaults to a cheap/fast model).
 * @returns A short title string (≤ 6 words).
 */
export async function generateThreadTitle(
  userMessage: string,
  assistantMessage: string,
  provider: ModelProvider,
  apiKey: string,
  model?: string,
): Promise<string> {
  const client = ModelFactoryV2.createClient(provider, apiKey);

  // Use a cheap/fast model for title generation to minimise cost
  const titleModel = model || getQuickModel(provider);

  const messages = [
    {
      role: 'system' as const,
      content:
        'Generate a very short title (maximum 6 words) that summarises the following conversation. ' +
        'Reply with ONLY the title — no quotes, no punctuation, no explanation.',
    },
    {
      role: 'user' as const,
      content: `User: ${userMessage.slice(0, 500)}\n\nAssistant: ${assistantMessage.slice(0, 500)}`,
    },
  ];

  const raw = await client.sendMessage(messages, apiKey, {
    model: titleModel,
    max_tokens: 30,
    temperature: 0.3,
  });

  // Trim and clean up: strip surrounding quotes, trailing period, etc.
  return raw
    .replace(/^["']+|["']+$/g, '')
    .replace(/\.+$/, '')
    .trim()
    .slice(0, 80); // hard cap for safety
}

/** Pick the cheapest/fastest model per provider for title generation. */
function getQuickModel(provider: ModelProvider): string {
  switch (provider) {
    case 'openai':
      return 'gpt-4o-mini';
    case 'anthropic':
      return 'claude-3-haiku-20240307';
    case 'google':
      return 'gemini-1.5-flash';
    case 'deepseek':
      return 'deepseek-v4-flash';
    case 'openrouter':
      return 'openai/gpt-4o-mini';
    default:
      return 'gpt-4o-mini';
  }
}
