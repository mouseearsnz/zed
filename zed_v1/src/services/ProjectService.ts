import { ProjectsDatabaseBrowser } from '../storage/projects-database-browser';
import { TauriProjectService } from './TauriProjectService';
import { isTauri } from './tauri-backend';
import { Project, ProjectThread, ProjectDocument, ProjectMessage } from '../types';

export class ProjectService {
  private db: ProjectsDatabaseBrowser;

  constructor() {
    this.db = new ProjectsDatabaseBrowser();
  }

  // Projects API
  async listProjects(): Promise<Project[]> {
    return this.db.listProjects();
  }

  async createProject(name: string): Promise<Project> {
    const project = await this.db.createProject(name);
    
    // Create a default thread for the new project
    await this.db.createThread(project.id, 'Main');
    
    return project;
  }

  async getProject(projectId: string): Promise<Project | null> {
    return this.db.getProject(projectId);
  }

  async renameProject(projectId: string, name: string): Promise<void> {
    await this.db.updateProjectSettings(projectId, { name });
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.db.deleteProject(projectId);
  }

  async updateProjectSettings(projectId: string, settings: Partial<Project>): Promise<void> {
    await this.db.updateProjectSettings(projectId, settings);
  }

  // Threads API
  async listThreads(projectId: string): Promise<ProjectThread[]> {
    return this.db.listThreads(projectId);
  }

  async createThread(projectId: string, name: string): Promise<ProjectThread> {
    return this.db.createThread(projectId, name);
  }

  async renameThread(threadId: string, newName: string): Promise<void> {
    // For browser storage, this is a placeholder implementation
    // In a full implementation, we would update the thread in localStorage
    console.log(`Renaming thread ${threadId} to ${newName} - not yet implemented in browser version`);
  }

  async deleteThread(threadId: string): Promise<void> {
    await this.db.deleteThread(threadId);
  }

  async getThread(threadId: string): Promise<ProjectThread | null> {
    return this.db.getThread(threadId);
  }

  // Documents API
  async listProjectDocs(projectId: string): Promise<ProjectDocument[]> {
    return this.db.listProjectDocuments(projectId);
  }

  async attachDoc(projectId: string, doc: { docId: string; filename: string; docPath: string; metadataJson?: string }): Promise<void> {
    await this.db.attachDocument(projectId, doc.docId, doc.filename, doc.docPath, doc.metadataJson);
  }

  async detachDoc(projectId: string, docId: string): Promise<void> {
    await this.db.detachDocument(projectId, docId);
  }

  async setDocPinned(projectId: string, docId: string, pinned: boolean): Promise<void> {
    await this.db.setDocumentPinned(projectId, docId, pinned);
  }

  async setDocWatched(projectId: string, docId: string, watched: boolean): Promise<void> {
    await this.db.setDocumentWatched(projectId, docId, watched);
  }

  // Messages API
  async listMessages(projectId: string, threadId?: string): Promise<ProjectMessage[]> {
    return this.db.listMessages(projectId, threadId);
  }

  async addMessage(projectId: string, threadId: string | undefined, role: 'user' | 'assistant' | 'system', content: string, includeInContext: boolean = true): Promise<ProjectMessage> {
    return this.db.addMessage(projectId, threadId, role, content, includeInContext);
  }

  async setMessageIncluded(messageId: string, include: boolean): Promise<void> {
    return this.db.setMessageIncluded(messageId, include);
  }

  async clearThreadMessages(projectId: string, threadId: string): Promise<void> {
    await this.db.clearThreadMessages(projectId, threadId);
  }

  // Migration helpers
  async migrateLegacyChats(legacyChats: any[]): Promise<void> {
    // Check if migration has already been done
    const existingProjects = await this.listProjects();
    if (existingProjects.length > 0) {
      console.log('Projects already exist, skipping migration');
      return;
    }

    // Create default project
    const defaultProject = await this.createProject('General');
    const defaultThread = (await this.listThreads(defaultProject.id))[0]; // Get the default 'Main' thread

    // Migrate all legacy chats to the default project/thread
    for (const legacyChat of legacyChats) {
      // Add all messages from the legacy chat
      for (const message of legacyChat.messages) {
        await this.addMessage(
          defaultProject.id,
          defaultThread.id,
          message.role,
          message.content,
          true
        );
      }
    }

    console.log(`Migrated ${legacyChats.length} legacy chats to project '${defaultProject.name}'`);
  }

  close(): void {
    this.db.close();
  }
}

// Singleton instance for the app.
// When running inside Tauri, use the Rust-backed service.
// When running in a plain browser (dev), fall back to localStorage.
let projectServiceInstance: ProjectService | TauriProjectService | null = null;

export function getProjectService(): ProjectService | TauriProjectService {
  if (!projectServiceInstance) {
    if (isTauri()) {
      console.log('[ProjectService] Using Tauri backend (SQLite + OS keychain)');
      projectServiceInstance = new TauriProjectService();
    } else {
      console.log('[ProjectService] Using browser localStorage fallback');
      projectServiceInstance = new ProjectService();
    }
  }
  return projectServiceInstance;
}
