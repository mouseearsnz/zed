// Core type definitions for Zed v1 MVP

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  modelProvider: ModelProvider;
  modelName: string;
  // Privacy metadata
  originalContent?: string; // Original content before scrubbing (only for user messages)
  hasRedactions?: boolean; // Whether this message was scrubbed
  redactionSpans?: import('../privacy/types').RedactionSpan[]; // Details of what was redacted
}

export interface ChatHistory {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: Date;
  updatedAt: Date;
  modelProvider: ModelProvider;
  modelName: string;
}

export type ModelProvider = 'openai' | 'anthropic' | 'google';

export interface ModelConfig {
  provider: ModelProvider;
  name: string;
  displayName: string;
  apiKey?: string;
}

export interface ApiKeyStorage {
  openai?: string;
  anthropic?: string;
  google?: string;
  [key: string]: any; // Allow dynamic keys for attachment cache
}

import { AttachmentSettings } from './attachments';

export interface AppSettings {
  apiKeys: ApiKeyStorage;
  privacyMode: boolean;
  selectedModel?: ModelConfig;
  attachments?: AttachmentSettings;
}

// Privacy layer interface (stub for v1)
export interface PrivacyProcessor {
  processPrompt(prompt: string): Promise<string>;
  processResponse(response: string): Promise<string>;
}

// Model client interface
export interface ModelClient {
  sendMessage(prompt: string): Promise<string>;
  validateApiKey(apiKey: string): Promise<boolean>;
}
