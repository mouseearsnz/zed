import { Project, ProjectThread, ProjectDocument, ProjectMessage } from '../types';

/**
 * Browser-compatible storage using localStorage for projects
 * This is a fallback for development in browser environment
 * In production Tauri app, this would be replaced with SQLite storage
 */
export class ProjectsDatabaseBrowser {
  private static readonly PROJECTS_KEY = 'zed_projects';
  private static readonly THREADS_KEY = 'zed_project_threads';
  private static readonly DOCUMENTS_KEY = 'zed_project_documents';
  private static readonly MESSAGES_KEY = 'zed_project_messages';

  // Projects CRUD
  async createProject(name: string): Promise<Project> {
    const id = `proj_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const slug = this.generateSlug(name);
    const now = Date.now();
    
    const project: Project = {
      id,
      name,
      slug,
      created_at: now,
      updated_at: now,
      chat_provider: 'openai', // Default provider
      chat_model: 'gpt-3.5-turbo', // Default model
      rag_enabled: false
    };

    const projects = this.getAllProjectsSync();
    projects.push(project);
    localStorage.setItem(ProjectsDatabaseBrowser.PROJECTS_KEY, JSON.stringify(projects));

    // Create default thread
    await this.createThread(id, 'Main');
    
    return project;
  }

  async listProjects(): Promise<Project[]> {
    console.log('🗂️ ProjectsDatabaseBrowser.listProjects called');
    return new Promise((resolve) => {
      setTimeout(() => {
        console.log('🗂️ Getting projects from localStorage...');
        const projects = this.getAllProjectsSync();
        console.log('🗂️ Found projects:', projects.length, projects.map(p => p.name));
        resolve(projects);
      }, 0);
    });
  }

  async getProject(projectId: string): Promise<Project | null> {
    const projects = this.getAllProjectsSync();
    return projects.find(p => p.id === projectId) || null;
  }

  async updateProjectSettings(projectId: string, settings: Partial<Project>): Promise<void> {
    const projects = this.getAllProjectsSync();
    const index = projects.findIndex(p => p.id === projectId);
    
    if (index !== -1) {
      projects[index] = {
        ...projects[index],
        ...settings,
        updated_at: Date.now()
      };
      localStorage.setItem(ProjectsDatabaseBrowser.PROJECTS_KEY, JSON.stringify(projects));
    }
  }

  async deleteProject(projectId: string): Promise<void> {
    // Delete project
    const projects = this.getAllProjectsSync().filter(p => p.id !== projectId);
    localStorage.setItem(ProjectsDatabaseBrowser.PROJECTS_KEY, JSON.stringify(projects));

    // Delete related threads, documents, and messages
    const threads = this.getAllThreadsSync().filter(t => t.project_id !== projectId);
    localStorage.setItem(ProjectsDatabaseBrowser.THREADS_KEY, JSON.stringify(threads));

    const documents = this.getAllDocumentsSync().filter(d => d.project_id !== projectId);
    localStorage.setItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY, JSON.stringify(documents));

    const messages = this.getAllMessagesSync().filter(m => m.project_id !== projectId);
    localStorage.setItem(ProjectsDatabaseBrowser.MESSAGES_KEY, JSON.stringify(messages));
  }

  // Threads CRUD
  async createThread(projectId: string, name: string): Promise<ProjectThread> {
    const id = `thread_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const slug = this.generateSlug(name);
    const now = Date.now();
    
    const thread: ProjectThread = {
      id,
      project_id: projectId,
      name,
      slug,
      created_at: now,
      updated_at: now
    };

    const threads = this.getAllThreadsSync();
    threads.push(thread);
    localStorage.setItem(ProjectsDatabaseBrowser.THREADS_KEY, JSON.stringify(threads));
    
    return thread;
  }

  async listThreads(projectId: string): Promise<ProjectThread[]> {
    const threads = this.getAllThreadsSync();
    return threads.filter(t => t.project_id === projectId);
  }

  async renameThread(threadId: string, newName: string): Promise<void> {
    const threads = this.getAllThreadsSync();
    const index = threads.findIndex(t => t.id === threadId);
    
    if (index !== -1) {
      threads[index] = {
        ...threads[index],
        name: newName,
        slug: this.generateSlug(newName),
        updated_at: Date.now()
      };
      localStorage.setItem(ProjectsDatabaseBrowser.THREADS_KEY, JSON.stringify(threads));
    }
  }

  async deleteThread(threadId: string): Promise<void> {
    const threads = this.getAllThreadsSync().filter(t => t.id !== threadId);
    localStorage.setItem(ProjectsDatabaseBrowser.THREADS_KEY, JSON.stringify(threads));

    // Set thread_id to null for messages in this thread
    const messages = this.getAllMessagesSync().map(m => 
      m.thread_id === threadId ? { ...m, thread_id: undefined } : m
    );
    localStorage.setItem(ProjectsDatabaseBrowser.MESSAGES_KEY, JSON.stringify(messages));
  }

  async getThread(threadId: string): Promise<ProjectThread | null> {
    const threads = this.getAllThreadsSync();
    return threads.find(t => t.id === threadId) || null;
  }

  // Messages CRUD
  async addMessage(projectId: string, threadId: string | undefined, role: 'user' | 'assistant' | 'system', content: string, includeInContext: boolean = true): Promise<ProjectMessage> {
    const id = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const now = Date.now();
    
    const message: ProjectMessage = {
      id,
      project_id: projectId,
      thread_id: threadId,
      role,
      content,
      include_in_context: includeInContext,
      created_at: now
    };

    const messages = this.getAllMessagesSync();
    messages.push(message);
    localStorage.setItem(ProjectsDatabaseBrowser.MESSAGES_KEY, JSON.stringify(messages));
    
    return message;
  }

  async listMessages(projectId: string, threadId?: string): Promise<ProjectMessage[]> {
    const messages = this.getAllMessagesSync();
    return messages
      .filter(m => m.project_id === projectId)
      .filter(m => threadId === undefined || m.thread_id === threadId)
      .sort((a, b) => a.created_at - b.created_at);
  }

  async clearThreadMessages(projectId: string, threadId: string): Promise<void> {
    const messages = this.getAllMessagesSync().filter(m => 
      !(m.project_id === projectId && m.thread_id === threadId)
    );
    localStorage.setItem(ProjectsDatabaseBrowser.MESSAGES_KEY, JSON.stringify(messages));
  }

  async setMessageIncluded(messageId: string, include: boolean): Promise<void> {
    const messages = this.getAllMessagesSync();
    const index = messages.findIndex(m => m.id === messageId);
    
    if (index !== -1) {
      messages[index].include_in_context = include;
      localStorage.setItem(ProjectsDatabaseBrowser.MESSAGES_KEY, JSON.stringify(messages));
    }
  }

  // Documents CRUD
  async attachDocument(projectId: string, docId: string, filename: string, docPath: string, metadataJson?: string): Promise<ProjectDocument> {
    const id = `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const now = Date.now();
    
    const document: ProjectDocument = {
      id,
      project_id: projectId,
      doc_id: docId,
      filename,
      doc_path: docPath,
      metadata_json: metadataJson,
      pinned: false,
      watched: false,
      created_at: now
    };

    const documents = this.getAllDocumentsSync();
    
    // Remove existing document with same doc_id for this project
    const filteredDocuments = documents.filter(d => !(d.project_id === projectId && d.doc_id === docId));
    filteredDocuments.push(document);
    
    localStorage.setItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY, JSON.stringify(filteredDocuments));
    
    return document;
  }

  async listProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
    const documents = this.getAllDocumentsSync();
    return documents.filter(d => d.project_id === projectId);
  }

  async detachDocument(projectId: string, docId: string): Promise<void> {
    const documents = this.getAllDocumentsSync().filter(d => 
      !(d.project_id === projectId && d.doc_id === docId)
    );
    localStorage.setItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY, JSON.stringify(documents));
  }

  async setDocumentPinned(projectId: string, docId: string, pinned: boolean): Promise<void> {
    const documents = this.getAllDocumentsSync();
    const index = documents.findIndex(d => d.project_id === projectId && d.doc_id === docId);
    
    if (index !== -1) {
      documents[index].pinned = pinned;
      localStorage.setItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY, JSON.stringify(documents));
    }
  }

  async setDocumentWatched(projectId: string, docId: string, watched: boolean): Promise<void> {
    const documents = this.getAllDocumentsSync();
    const index = documents.findIndex(d => d.project_id === projectId && d.doc_id === docId);
    
    if (index !== -1) {
      documents[index].watched = watched;
      localStorage.setItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY, JSON.stringify(documents));
    }
  }

  // Helper methods
  private getAllProjectsSync(): Project[] {
    try {
      const data = localStorage.getItem(ProjectsDatabaseBrowser.PROJECTS_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private getAllThreadsSync(): ProjectThread[] {
    try {
      const data = localStorage.getItem(ProjectsDatabaseBrowser.THREADS_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private getAllDocumentsSync(): ProjectDocument[] {
    try {
      const data = localStorage.getItem(ProjectsDatabaseBrowser.DOCUMENTS_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private getAllMessagesSync(): ProjectMessage[] {
    try {
      const data = localStorage.getItem(ProjectsDatabaseBrowser.MESSAGES_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private generateSlug(name: string): string {
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    
    return `${baseSlug}-${Date.now()}`;
  }

  close(): void {
    // No-op for browser storage
  }
}
