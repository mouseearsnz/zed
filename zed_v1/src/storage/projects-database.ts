import sqlite3 from 'sqlite3';
import { Database } from 'sqlite3';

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

export class ProjectsDatabase {
  private db: Database;

  constructor(dbPath: string = './projects.db') {
    this.db = new sqlite3.Database(dbPath);
    this.initializeTables();
  }

  private initializeTables(): void {
    this.db.serialize(() => {
      // Projects table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          chat_provider TEXT NULL,
          chat_model TEXT NULL,
          chat_temperature REAL NULL,
          system_prompt TEXT NULL,
          chat_mode TEXT NULL,
          rag_enabled INTEGER NOT NULL DEFAULT 0,
          similarity_threshold REAL NULL,
          top_n INTEGER NULL,
          vector_search_mode TEXT NULL
        )
      `);

      // Project threads table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS project_threads (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          name TEXT NOT NULL,
          slug TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          UNIQUE(project_id, slug)
        )
      `);

      // Project documents table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS project_documents (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          doc_id TEXT NOT NULL,
          filename TEXT NOT NULL,
          doc_path TEXT NOT NULL,
          metadata_json TEXT NULL,
          pinned INTEGER NOT NULL DEFAULT 0,
          watched INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          UNIQUE(project_id, doc_id)
        )
      `);

      // Project messages table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS project_messages (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          thread_id TEXT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          include_in_context INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
          FOREIGN KEY (thread_id) REFERENCES project_threads(id) ON DELETE SET NULL
        )
      `);

      // Create indexes
      this.db.run('CREATE INDEX IF NOT EXISTS idx_messages_project_thread_created ON project_messages(project_id, thread_id, created_at)');
      this.db.run('CREATE INDEX IF NOT EXISTS idx_threads_project_updated ON project_threads(project_id, updated_at)');
      this.db.run('CREATE INDEX IF NOT EXISTS idx_documents_project ON project_documents(project_id)');
      this.db.run('CREATE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug)');
    });
  }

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
      rag_enabled: false
    };

    return new Promise((resolve, reject) => {
      this.db.run(`
        INSERT INTO projects 
        (id, name, slug, created_at, updated_at, rag_enabled)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [project.id, project.name, project.slug, project.created_at, project.updated_at, project.rag_enabled ? 1 : 0], function(err) {
        if (err) {
          reject(err);
        } else {
          resolve(project);
        }
      });
    });
  }

  async listProjects(): Promise<Project[]> {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT * FROM projects ORDER BY updated_at DESC', [], (err, rows: any[]) => {
        if (err) {
          reject(err);
          return;
        }

        const projects = rows.map(row => ({
          id: row.id,
          name: row.name,
          slug: row.slug,
          created_at: row.created_at,
          updated_at: row.updated_at,
          chat_provider: row.chat_provider,
          chat_model: row.chat_model,
          chat_temperature: row.chat_temperature,
          system_prompt: row.system_prompt,
          chat_mode: row.chat_mode,
          rag_enabled: Boolean(row.rag_enabled),
          similarity_threshold: row.similarity_threshold,
          top_n: row.top_n,
          vector_search_mode: row.vector_search_mode
        }));

        resolve(projects);
      });
    });
  }

  async getProject(projectId: string): Promise<Project | null> {
    return new Promise((resolve, reject) => {
      this.db.get('SELECT * FROM projects WHERE id = ?', [projectId], (err, row: any) => {
        if (err) {
          reject(err);
          return;
        }

        if (!row) {
          resolve(null);
          return;
        }

        const project: Project = {
          id: row.id,
          name: row.name,
          slug: row.slug,
          created_at: row.created_at,
          updated_at: row.updated_at,
          chat_provider: row.chat_provider,
          chat_model: row.chat_model,
          chat_temperature: row.chat_temperature,
          system_prompt: row.system_prompt,
          chat_mode: row.chat_mode,
          rag_enabled: Boolean(row.rag_enabled),
          similarity_threshold: row.similarity_threshold,
          top_n: row.top_n,
          vector_search_mode: row.vector_search_mode
        };

        resolve(project);
      });
    });
  }

  async updateProjectSettings(projectId: string, settings: Partial<Project>): Promise<void> {
    const fields: string[] = [];
    const values: any[] = [];

    if (settings.name !== undefined) {
      fields.push('name = ?');
      values.push(settings.name);
    }
    if (settings.chat_provider !== undefined) {
      fields.push('chat_provider = ?');
      values.push(settings.chat_provider);
    }
    if (settings.chat_model !== undefined) {
      fields.push('chat_model = ?');
      values.push(settings.chat_model);
    }
    if (settings.chat_temperature !== undefined) {
      fields.push('chat_temperature = ?');
      values.push(settings.chat_temperature);
    }
    if (settings.system_prompt !== undefined) {
      fields.push('system_prompt = ?');
      values.push(settings.system_prompt);
    }
    if (settings.chat_mode !== undefined) {
      fields.push('chat_mode = ?');
      values.push(settings.chat_mode);
    }
    if (settings.rag_enabled !== undefined) {
      fields.push('rag_enabled = ?');
      values.push(settings.rag_enabled ? 1 : 0);
    }
    if (settings.similarity_threshold !== undefined) {
      fields.push('similarity_threshold = ?');
      values.push(settings.similarity_threshold);
    }
    if (settings.top_n !== undefined) {
      fields.push('top_n = ?');
      values.push(settings.top_n);
    }
    if (settings.vector_search_mode !== undefined) {
      fields.push('vector_search_mode = ?');
      values.push(settings.vector_search_mode);
    }

    fields.push('updated_at = ?');
    values.push(Date.now());
    values.push(projectId);

    return new Promise((resolve, reject) => {
      this.db.run(
        `UPDATE projects SET ${fields.join(', ')} WHERE id = ?`,
        values,
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async deleteProject(projectId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM projects WHERE id = ?', [projectId], (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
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

    return new Promise((resolve, reject) => {
      this.db.run(`
        INSERT INTO project_threads 
        (id, project_id, name, slug, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [thread.id, thread.project_id, thread.name, thread.slug, thread.created_at, thread.updated_at], function(err) {
        if (err) {
          reject(err);
        } else {
          resolve(thread);
        }
      });
    });
  }

  async listThreads(projectId: string): Promise<ProjectThread[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM project_threads WHERE project_id = ? ORDER BY updated_at DESC',
        [projectId],
        (err, rows: any[]) => {
          if (err) {
            reject(err);
            return;
          }

          const threads = rows.map(row => ({
            id: row.id,
            project_id: row.project_id,
            name: row.name,
            slug: row.slug,
            created_at: row.created_at,
            updated_at: row.updated_at
          }));

          resolve(threads);
        }
      );
    });
  }

  async renameThread(threadId: string, newName: string): Promise<void> {
    const now = Date.now();
    const newSlug = this.generateSlug(newName);
    
    return new Promise((resolve, reject) => {
      this.db.run(
        'UPDATE project_threads SET name = ?, slug = ?, updated_at = ? WHERE id = ?',
        [newName, newSlug, now, threadId],
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async deleteThread(threadId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM project_threads WHERE id = ?', [threadId], (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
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

    return new Promise((resolve, reject) => {
      this.db.run(`
        INSERT INTO project_messages 
        (id, project_id, thread_id, role, content, include_in_context, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [message.id, message.project_id, message.thread_id, message.role, message.content, message.include_in_context ? 1 : 0, message.created_at], function(err) {
        if (err) {
          reject(err);
        } else {
          resolve(message);
        }
      });
    });
  }

  async listMessages(projectId: string, threadId?: string): Promise<ProjectMessage[]> {
    return new Promise((resolve, reject) => {
      let query = 'SELECT * FROM project_messages WHERE project_id = ?';
      const params = [projectId];

      if (threadId) {
        query += ' AND thread_id = ?';
        params.push(threadId);
      }

      query += ' ORDER BY created_at ASC';

      this.db.all(query, params, (err, rows: any[]) => {
        if (err) {
          reject(err);
          return;
        }

        const messages = rows.map(row => ({
          id: row.id,
          project_id: row.project_id,
          thread_id: row.thread_id,
          role: row.role,
          content: row.content,
          include_in_context: Boolean(row.include_in_context),
          created_at: row.created_at
        }));

        resolve(messages);
      });
    });
  }

  async clearThreadMessages(projectId: string, threadId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'DELETE FROM project_messages WHERE project_id = ? AND thread_id = ?',
        [projectId, threadId],
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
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

    return new Promise((resolve, reject) => {
      this.db.run(`
        INSERT OR REPLACE INTO project_documents 
        (id, project_id, doc_id, filename, doc_path, metadata_json, pinned, watched, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [document.id, document.project_id, document.doc_id, document.filename, document.doc_path, document.metadata_json, document.pinned ? 1 : 0, document.watched ? 1 : 0, document.created_at], function(err) {
        if (err) {
          reject(err);
        } else {
          resolve(document);
        }
      });
    });
  }

  async listProjectDocuments(projectId: string): Promise<ProjectDocument[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM project_documents WHERE project_id = ? ORDER BY created_at DESC',
        [projectId],
        (err, rows: any[]) => {
          if (err) {
            reject(err);
            return;
          }

          const documents = rows.map(row => ({
            id: row.id,
            project_id: row.project_id,
            doc_id: row.doc_id,
            filename: row.filename,
            doc_path: row.doc_path,
            metadata_json: row.metadata_json,
            pinned: Boolean(row.pinned),
            watched: Boolean(row.watched),
            created_at: row.created_at
          }));

          resolve(documents);
        }
      );
    });
  }

  async detachDocument(projectId: string, docId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'DELETE FROM project_documents WHERE project_id = ? AND doc_id = ?',
        [projectId, docId],
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async setDocumentPinned(projectId: string, docId: string, pinned: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'UPDATE project_documents SET pinned = ? WHERE project_id = ? AND doc_id = ?',
        [pinned ? 1 : 0, projectId, docId],
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async setDocumentWatched(projectId: string, docId: string, watched: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'UPDATE project_documents SET watched = ? WHERE project_id = ? AND doc_id = ?',
        [watched ? 1 : 0, projectId, docId],
        (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  close(): void {
    this.db.close();
  }

  private generateSlug(name: string): string {
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    
    // Add timestamp suffix to ensure uniqueness
    return `${baseSlug}-${Date.now()}`;
  }
}
