/**
 * TauriProjectService
 *
 * Same interface as ProjectService but backed by Rust commands.
 * The useProjectStorage hook and ProjectStorageContext don't need to change —
 * they call getProjectService(), which now returns this implementation
 * when running inside Tauri.
 */

import * as backend from './tauri-backend';
import {
  Project,
  ProjectThread,
  ProjectDocument,
  ProjectMessage,
  ProjectSettings,
} from '../types';

export class TauriProjectService {
  // ── Projects ──

  async listProjects(): Promise<Project[]> {
    const projects = await backend.listProjects();
    // Rust returns settings as a JSON string; parse into the flat fields
    // the frontend expects.
    return projects.map(p => this.hydrateProject(p));
  }

  async createProject(name: string): Promise<Project> {
    const p = await backend.createProject(name);
    return this.hydrateProject(p);
  }

  async getProject(projectId: string): Promise<Project | null> {
    const p = await backend.getProject(projectId);
    return p ? this.hydrateProject(p) : null;
  }

  async renameProject(projectId: string, name: string): Promise<void> {
    await backend.updateProject(projectId, name, undefined);
  }

  async deleteProject(projectId: string): Promise<void> {
    await backend.deleteProject(projectId);
  }

  async updateProjectSettings(
    projectId: string,
    settings: Partial<ProjectSettings>,
  ): Promise<void> {
    // Merge new settings into existing JSON blob.
    // The Rust backend stores settings as a single JSON column,
    // but the frontend Project type has them as flat fields.
    // We reconstruct the JSON blob from the current project state.
    const existing = await this.getProject(projectId);
    const currentSettings: Partial<ProjectSettings> = existing
      ? {
          chat_provider: existing.chat_provider,
          chat_model: existing.chat_model,
          chat_temperature: existing.chat_temperature,
          system_prompt: existing.system_prompt,
          chat_mode: existing.chat_mode,
          rag_enabled: existing.rag_enabled,
          similarity_threshold: existing.similarity_threshold,
          top_n: existing.top_n,
          vector_search_mode: existing.vector_search_mode,
        }
      : {};
    const merged = { ...currentSettings, ...settings };
    await backend.updateProject(
      projectId,
      undefined,
      JSON.stringify(merged),
    );
  }

  // ── Threads ──

  async listThreads(projectId: string): Promise<ProjectThread[]> {
    return backend.listThreads(projectId);
  }

  async createThread(
    projectId: string,
    name: string,
  ): Promise<ProjectThread> {
    return backend.createThread(projectId, name);
  }

  async renameThread(_threadId: string, _newName: string): Promise<void> {
    // TODO: add rename_thread Rust command
    console.warn('renameThread not yet implemented in Tauri backend');
  }

  async deleteThread(threadId: string): Promise<void> {
    return backend.deleteThread(threadId);
  }

  async getThread(threadId: string): Promise<ProjectThread | null> {
    // Rust backend doesn't expose a single-thread getter yet.
    // Walk the project's threads to find it.
    // This is acceptable because thread lists are small.
    const projects = await this.listProjects();
    for (const project of projects) {
      const threads = await this.listThreads(project.id);
      const found = threads.find(t => t.id === threadId);
      if (found) return found;
    }
    return null;
  }

  // ── Messages ──

  async listMessages(
    _projectId: string,
    threadId?: string,
  ): Promise<ProjectMessage[]> {
    if (!threadId) return [];
    return backend.listMessages(threadId);
  }

  async addMessage(
    projectId: string,
    threadId: string | undefined,
    role: 'user' | 'assistant' | 'system',
    content: string,
    includeInContext: boolean = true,
  ): Promise<ProjectMessage> {
    return backend.saveMessage({
      project_id: projectId,
      thread_id: threadId,
      role,
      content,
      include_in_context: includeInContext,
    });
  }

  async setMessageIncluded(
    _messageId: string,
    _include: boolean,
  ): Promise<void> {
    // TODO: add update_message_included Rust command
    console.warn('setMessageIncluded not yet implemented in Tauri backend');
  }

  async clearThreadMessages(
    _projectId: string,
    _threadId: string,
  ): Promise<void> {
    // TODO: add clear_thread_messages Rust command
    console.warn('clearThreadMessages not yet implemented in Tauri backend');
  }

  // ── Documents / Attachments ──

  async listProjectDocs(projectId: string): Promise<ProjectDocument[]> {
    const atts = await backend.listAttachments(projectId);
    return atts.map(a => ({
      id: a.id,
      project_id: a.project_id,
      doc_id: a.id,
      filename: a.filename,
      doc_path: a.disk_path,
      metadata_json: a.metadata ?? undefined,
      pinned: false,
      watched: false,
      created_at: a.created_at,
    }));
  }

  async attachDoc(
    projectId: string,
    doc: {
      docId: string;
      filename: string;
      docPath: string;
      metadataJson?: string;
    },
  ): Promise<void> {
    // For now, save an empty byte array — the actual file content
    // would be read from disk and passed in a future iteration.
    await backend.saveAttachment(
      projectId,
      doc.filename,
      'application/octet-stream',
      [],
      doc.metadataJson,
    );
  }

  async detachDoc(_projectId: string, docId: string): Promise<void> {
    await backend.deleteAttachment(docId);
  }

  async setDocPinned(
    _projectId: string,
    _docId: string,
    _pinned: boolean,
  ): Promise<void> {
    // TODO: add set_doc_pinned Rust command
    console.warn('setDocPinned not yet implemented in Tauri backend');
  }

  async setDocWatched(
    _projectId: string,
    _docId: string,
    _watched: boolean,
  ): Promise<void> {
    // TODO: add set_doc_watched Rust command
    console.warn('setDocWatched not yet implemented in Tauri backend');
  }

  // ── Migration helpers ──

  async migrateLegacyChats(legacyChats: any[]): Promise<void> {
    const existingProjects = await this.listProjects();
    if (existingProjects.length > 0) {
      console.log('Projects already exist in Tauri backend, skipping migration');
      return;
    }

    const defaultProject = await this.createProject('General');
    const threads = await this.listThreads(defaultProject.id);
    const defaultThread = threads[0];

    for (const legacyChat of legacyChats) {
      for (const message of legacyChat.messages || []) {
        await this.addMessage(
          defaultProject.id,
          defaultThread?.id,
          message.role,
          message.content,
          true,
        );
      }
    }

    console.log(
      `Migrated ${legacyChats.length} legacy chats to Tauri backend project '${defaultProject.name}'`,
    );
  }

  close(): void {
    // No-op — Rust manages the connection lifetime.
  }

  // ── Private helpers ──

  /**
   * Hydrate a Project from the Rust backend.
   * The Rust side stores chat_provider/model/etc. in a JSON `settings` field.
   * The frontend expects them as flat top-level fields.
   */
  private hydrateProject(p: any): Project {
    const settings = p.settings ? this.parseSettings(p.settings) : {};
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      created_at: p.created_at,
      updated_at: p.updated_at,
      chat_provider: settings.chat_provider,
      chat_model: settings.chat_model,
      chat_temperature: settings.chat_temperature,
      system_prompt: settings.system_prompt,
      chat_mode: settings.chat_mode,
      rag_enabled: settings.rag_enabled ?? false,
      similarity_threshold: settings.similarity_threshold,
      top_n: settings.top_n,
      vector_search_mode: settings.vector_search_mode,
    };
  }

  private parseSettings(json: string): Partial<ProjectSettings> {
    try {
      return JSON.parse(json);
    } catch {
      return {};
    }
  }
}
