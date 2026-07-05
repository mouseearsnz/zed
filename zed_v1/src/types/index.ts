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

export type ModelProvider = 'openai' | 'anthropic' | 'google' | 'deepseek' | 'openrouter';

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
  deepseek?: string;
  openrouter?: string;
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

// Project-related types
export interface Project {
  id: string;
  name: string;
  slug: string;
  created_at: number;
  updated_at: number;
  chat_provider?: string;
  chat_model?: string;
  chat_temperature?: number;
  system_prompt?: string;
  chat_mode?: string;
  rag_enabled: boolean;
  similarity_threshold?: number;
  top_n?: number;
  vector_search_mode?: string;
}

export interface ProjectThread {
  id: string;
  project_id: string;
  name: string;
  slug: string;
  created_at: number;
  updated_at: number;
}

export interface ProjectDocument {
  id: string;
  project_id: string;
  doc_id: string;
  filename: string;
  doc_path: string;
  metadata_json?: string;
  pinned: boolean;
  watched: boolean;
  created_at: number;
}

export interface ProjectMessage {
  id: string;
  project_id: string;
  thread_id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  include_in_context: boolean;
  created_at: number;
}

export interface ProjectSettings {
  chat_provider?: string;
  chat_model?: string;
  chat_temperature?: number;
  system_prompt?: string;
  chat_mode?: string;
  rag_enabled: boolean;
  similarity_threshold?: number;
  top_n?: number;
  vector_search_mode?: string;
}
