/**
 * Tauri Backend Service
 *
 * Drop-in replacement for ProjectsDatabaseBrowser / ProjectService.
 * All calls go through Tauri invoke → Rust commands → SQLite + OS keychain.
 *
 * This module is only loaded when running inside the Tauri shell.
 */

import { invoke } from '@tauri-apps/api/core';
import {
  Project,
  ProjectThread,
  ProjectMessage,
} from '../types';

// ── Runtime detection ──

/** Returns true when running inside the Tauri webview (not a plain browser). */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// ── Path helpers ──

export interface AppPaths {
  data_dir: string;
  config_dir: string;
  cache_dir: string;
  db_path: string;
  attachments_dir: string;
}

export async function getAppPaths(): Promise<AppPaths> {
  return invoke<AppPaths>('get_app_paths');
}

// ── API key commands (OS keychain) ──

export async function setApiKey(provider: string, key: string): Promise<void> {
  return invoke('set_api_key', { provider, key });
}

export async function getApiKey(provider: string): Promise<string | null> {
  return invoke<string | null>('get_api_key', { provider });
}

export async function deleteApiKey(provider: string): Promise<void> {
  return invoke('delete_api_key', { provider });
}

// ── Project commands ──

export async function createProject(name: string): Promise<Project> {
  return invoke<Project>('create_project', { name });
}

export async function listProjects(): Promise<Project[]> {
  return invoke<Project[]>('list_projects');
}

export async function getProject(projectId: string): Promise<Project | null> {
  return invoke<Project | null>('get_project', { projectId });
}

export async function updateProject(
  projectId: string,
  name?: string,
  settings?: string,
): Promise<void> {
  return invoke('update_project', { projectId, name, settings });
}

export async function deleteProject(projectId: string): Promise<void> {
  return invoke('delete_project', { projectId });
}

// ── Thread commands ──

export async function createThread(
  projectId: string,
  name: string,
): Promise<ProjectThread> {
  return invoke<ProjectThread>('create_thread', { projectId, name });
}

export async function listThreads(projectId: string): Promise<ProjectThread[]> {
  return invoke<ProjectThread[]>('list_threads', { projectId });
}

export async function renameThread(threadId: string, newName: string): Promise<void> {
  return invoke('rename_thread', { threadId, newName });
}

export async function deleteThread(threadId: string): Promise<void> {
  return invoke('delete_thread', { threadId });
}

// ── Message commands ──

export interface SaveMessageInput {
  project_id: string;
  thread_id?: string;
  role: string;
  content: string;
  include_in_context?: boolean;
  encrypt?: boolean;
}

export async function saveMessage(
  input: SaveMessageInput,
): Promise<ProjectMessage> {
  // Tauri v2 deserializes invoke args as flat key-value pairs,
  // so we spread the fields directly instead of nesting under `input`.
  return invoke<ProjectMessage>('save_message', {
    projectId: input.project_id,
    threadId: input.thread_id,
    role: input.role,
    content: input.content,
    includeInContext: input.include_in_context,
    encrypt: input.encrypt,
  });
}

export async function listMessages(
  threadId: string,
): Promise<ProjectMessage[]> {
  return invoke<ProjectMessage[]>('list_messages', { threadId });
}

// ── Attachment commands ──

export interface AttachmentMeta {
  id: string;
  project_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  disk_path: string;
  metadata: string | null;
  created_at: number;
}

export async function saveAttachment(
  projectId: string,
  filename: string,
  mimeType: string,
  data: number[], // byte array
  metadataJson?: string,
): Promise<AttachmentMeta> {
  return invoke<AttachmentMeta>('save_attachment', {
    projectId,
    filename,
    mimeType,
    data,
    metadataJson,
  });
}

export async function listAttachments(
  projectId: string,
): Promise<AttachmentMeta[]> {
  return invoke<AttachmentMeta[]>('list_attachments', { projectId });
}

export async function readAttachment(diskPath: string): Promise<number[]> {
  return invoke<number[]>('read_attachment', { diskPath });
}

export async function deleteAttachment(attachmentId: string): Promise<void> {
  return invoke('delete_attachment', { attachmentId });
}

// ── Export commands ──

export async function exportThreadCsv(threadId: string): Promise<string> {
  return invoke<string>('export_thread_csv', { threadId });
}

export async function exportProjectCsv(projectId: string): Promise<string> {
  return invoke<string>('export_project_csv', { projectId });
}

// ── Document commands ──

export interface DocumentMeta {
  id: string;
  project_id: string;
  thread_id: string | null;
  attachment_id: string | null;
  filename: string;
  filetype: string;
  extracted_text: string | null;
  char_count: number;
  token_count: number;
  embedding_status: string;
  pinned: boolean;
  watched: boolean;
  created_at: number;
  indexed_at: number | null;
}

export async function createDocument(
  projectId: string,
  filename: string,
  filetype: string,
  extractedText?: string,
  threadId?: string,
  attachmentId?: string,
  charCount?: number,
  tokenCount?: number,
): Promise<DocumentMeta> {
  return invoke<DocumentMeta>('create_document', {
    projectId,
    threadId,
    attachmentId,
    filename,
    filetype,
    extractedText,
    charCount,
    tokenCount,
  });
}

export async function listDocuments(projectId: string): Promise<DocumentMeta[]> {
  return invoke<DocumentMeta[]>('list_documents', { projectId });
}

export async function getDocument(documentId: string): Promise<DocumentMeta | null> {
  return invoke<DocumentMeta | null>('get_document', { documentId });
}

export async function updateDocumentStatus(
  documentId: string,
  status: string,
): Promise<void> {
  return invoke('update_document_status', { documentId, status });
}

export async function setDocPinned(
  documentId: string,
  pinned: boolean,
): Promise<void> {
  return invoke('set_doc_pinned', { documentId, pinned });
}

export async function setDocWatched(
  documentId: string,
  watched: boolean,
): Promise<void> {
  return invoke('set_doc_watched', { documentId, watched });
}

export async function deleteDocument(documentId: string): Promise<void> {
  return invoke('delete_document', { documentId });
}

// ── Chunk / search commands ──

export interface ScoredChunk {
  chunk: {
    id: string;
    document_id: string;
    project_id: string;
    chunk_index: number;
    content: string;
    token_count: number;
    start_offset: number;
    end_offset: number;
    created_at: number;
  };
  score: number;
  document_filename: string;
  document_pinned: boolean;
  document_created_at: number;
  semantic_score: number;
  keyword_score: number;
}

export async function searchChunks(
  projectId: string,
  queryEmbedding: number[],
  topK?: number,
  threshold?: number,
): Promise<ScoredChunk[]> {
  return invoke<ScoredChunk[]>('search_chunks', {
    projectId,
    queryEmbedding,
    topK,
    threshold,
  });
}

export async function hybridSearchChunks(
  projectId: string,
  queryText: string,
  queryEmbedding: number[],
  topK?: number,
  threshold?: number,
  semanticWeight?: number,
): Promise<ScoredChunk[]> {
  return invoke<ScoredChunk[]>('hybrid_search_chunks', {
    projectId,
    queryText,
    queryEmbedding,
    topK,
    threshold,
    semanticWeight,
  });
}

export async function countProjectChunks(projectId: string): Promise<number> {
  return invoke<number>('count_project_chunks', { projectId });
}

// ── Embedding / RAG commands ──

export interface IndexResult {
  document_id: string;
  chunks_created: number;
  chunks_embedded: number;
}

export async function embedQuery(text: string): Promise<number[]> {
  return invoke<number[]>('embed_query', { text });
}

export async function indexDocument(
  projectId: string,
  filename: string,
  content: string,
  docType?: string,
): Promise<IndexResult> {
  return invoke<IndexResult>('index_document', {
    projectId,
    filename,
    content,
    docType,
  });
}

export async function indexConversationSummary(
  projectId: string,
  threadId: string,
  summary: string,
): Promise<IndexResult> {
  return invoke<IndexResult>('index_conversation_summary', {
    projectId,
    threadId,
    summary,
  });
}

// ── Voice transcription commands ──

export interface TranscriptionResult {
  text: string;
  language?: string;
  duration_seconds?: number;
}

export async function transcribeAudio(audioFilePath: string): Promise<string> {
  const result = await invoke<TranscriptionResult>('transcribe_audio', { audioFilePath });
  return result.text;
}
