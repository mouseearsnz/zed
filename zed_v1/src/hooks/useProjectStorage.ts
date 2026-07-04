import { useState, useEffect, useCallback, useRef } from 'react';
import { getProjectService } from '../services/ProjectService';
import { getMigrationService } from '../storage/migration';
import { runTauriMigrationIfNeeded } from '../storage/tauri-migration';
import { isTauri } from '../services/tauri-backend';
import { logger } from '../utils/logger';
import { 
  Project, 
  ProjectThread, 
  ProjectDocument, 
  ProjectMessage, 
  ProjectSettings
} from '../types';

export interface ProjectStorageState {
  projects: Project[];
  currentProject: Project | null;
  threads: ProjectThread[];
  currentThread: ProjectThread | null;
  messages: ProjectMessage[];
  documents: ProjectDocument[];
  isLoading: boolean;
  isInitialized: boolean;
}

export interface ProjectStorageActions {
  // Project actions
  createProject: (name: string) => Promise<Project>;
  selectProject: (projectId: string) => Promise<void>;
  renameProject: (projectId: string, name: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  updateProjectSettings: (projectId: string, settings: Partial<ProjectSettings>) => Promise<void>;

  // Thread actions
  createThread: (projectId: string, name: string) => Promise<ProjectThread>;
  selectThread: (threadId: string) => Promise<void>;
  renameThread: (threadId: string, name: string) => Promise<void>;
  deleteThread: (threadId: string) => Promise<void>;

  // Message actions
  addMessage: (role: 'user' | 'assistant' | 'system', content: string, includeInContext?: boolean) => Promise<string>;
  updateMessageIncluded: (messageId: string, include: boolean) => Promise<void>;
  clearThreadMessages: () => Promise<void>;

  // Document actions
  attachDocument: (doc: { docId: string; filename: string; docPath: string; metadataJson?: string }) => Promise<void>;
  detachDocument: (docId: string) => Promise<void>;
  setDocumentPinned: (docId: string, pinned: boolean) => Promise<void>;
  setDocumentWatched: (docId: string, watched: boolean) => Promise<void>;

  // Utility actions
  refreshData: () => Promise<void>;
}

export function useProjectStorage(): ProjectStorageState & ProjectStorageActions {
  const [state, setState] = useState<ProjectStorageState>({
    projects: [],
    currentProject: null,
    threads: [],
    currentThread: null,
    messages: [],
    documents: [],
    isLoading: true,
    isInitialized: false,
  });

  // Log state changes for debugging
  useEffect(() => {
    logger.debug('storage:project', 'State changed', {
      currentProject: state.currentProject?.name,
      currentThread: state.currentThread?.name,
      projectsCount: state.projects.length,
      messagesCount: state.messages.length,
      documentsCount: state.documents.length,
    });
  }, [state]);

  const projectService = getProjectService();
  const currentProjectRef = useRef(state.currentProject);
  const currentThreadRef = useRef(state.currentThread);

  // Update refs when state changes
  useEffect(() => {
    currentProjectRef.current = state.currentProject;
    currentThreadRef.current = state.currentThread;
  }, [state.currentProject, state.currentThread]);

  // Initialize the storage and run migration if needed
  useEffect(() => {
    initializeStorage();
  }, []);

  const initializeStorage = async () => {
    logger.info('storage:project', 'Starting storage initialization');
    try {
      setState(prev => ({ ...prev, isLoading: true }));

      // If running inside Tauri, migrate localStorage → Rust backend first
      if (isTauri()) {
        logger.info('storage:project', 'Tauri detected — running backend migration');
        const migrationResult = await runTauriMigrationIfNeeded();
        if (migrationResult.migrated) {
          logger.info('storage:project', 'Tauri migration complete', {
            projects: migrationResult.projectsCount,
            threads: migrationResult.threadsCount,
            messages: migrationResult.messagesCount,
            apiKeys: migrationResult.apiKeysMigrated,
            errors: migrationResult.errors,
          });
        }
      } else {
        // Browser fallback: run the old localStorage migration
        logger.debug('storage:project', 'Running browser migrations');
        const migrationService = getMigrationService();
        await migrationService.checkAndMigrate();
      }
      logger.debug('storage:project', 'Migrations completed');
      
      // Load initial data
      logger.debug('storage:project', 'Loading initial data');
      await refreshData();
      logger.info('storage:project', 'Initial data loaded');

      setState(prev => ({ ...prev, isLoading: false, isInitialized: true }));
      logger.info('storage:project', 'Storage initialization complete');
    } catch (error) {
      logger.error('storage:project', 'Failed to initialize project storage', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      setState(prev => ({ ...prev, isLoading: false, isInitialized: true }));
    }
  };

  const refreshData = useCallback(async () => {
    logger.debug('storage:project', 'Refreshing data');
    try {
      const projects = await projectService.listProjects();
      logger.debug('storage:project', 'Found projects', { 
        count: projects.length, 
        names: projects.map(p => p.name) 
      });
      
      // Set current project if not set
      let currentProject = currentProjectRef.current;
      if (!currentProject && projects.length > 0) {
        currentProject = projects[0]; // Default to first project
        logger.debug('storage:project', 'Auto-selecting first project', { name: currentProject.name });
      } else if (currentProject) {
        // Find the current project in the updated list
        const foundProject = projects.find(p => p.id === currentProject!.id);
        if (foundProject) {
          currentProject = foundProject;
          logger.debug('storage:project', 'Refreshing current project', { name: currentProject.name });
        }
      }

      let threads: ProjectThread[] = [];
      let currentThread = currentThreadRef.current;
      let messages: ProjectMessage[] = [];
      let documents: ProjectDocument[] = [];

      if (currentProject) {
        threads = await projectService.listThreads(currentProject.id);
        logger.debug('storage:project', 'Found threads', { 
          count: threads.length, 
          names: threads.map(t => t.name) 
        });
        
        currentThread = threads.length > 0 ? threads[0] : null;
        if (currentThread) {
          logger.debug('storage:project', 'Auto-selecting first thread', { name: currentThread.name });
          messages = await projectService.listMessages(currentProject.id, currentThread.id);
          logger.debug('storage:project', 'Found messages', { count: messages.length });
        }
        
        documents = await projectService.listProjectDocs(currentProject.id);
        logger.debug('storage:project', 'Found documents', { count: documents.length });
      }

      setState(prev => ({
        ...prev,
        projects,
        currentProject,
        threads,
        currentThread,
        messages,
        documents,
      }));
      
      logger.info('storage:project', 'Data refresh complete');
    } catch (error) {
      logger.error('storage:project', 'Failed to refresh data', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }, [projectService]);

  // Project actions
  const createProject = useCallback(async (name: string): Promise<Project> => {
    const project = await projectService.createProject(name);
    await refreshData();
    
    // Auto-select the new project
    await selectProject(project.id);
    
    return project;
  }, [projectService, refreshData]);

  const selectProject = useCallback(async (projectId: string) => {
    console.log('🔄 selectProject called:', projectId);
    try {
      const project = await projectService.getProject(projectId);
      if (!project) {
        throw new Error('Project not found');
      }
      console.log('✅ Found project:', project.name);

      const threads = await projectService.listThreads(projectId);
      
      // Try to find the currently selected thread for this project
      // If no thread is selected or the selected thread doesn't belong to this project, default to first thread
      let currentThread = state.currentThread;
      if (!currentThread || currentThread.project_id !== projectId) {
        currentThread = threads.length > 0 ? threads[0] : null;
      }
      
      const messages = currentThread 
        ? await projectService.listMessages(projectId, currentThread.id)
        : [];
      const documents = await projectService.listProjectDocs(projectId);

      console.log('📝 Loading data:', {
        threadsCount: threads.length,
        currentThread: currentThread?.name,
        messagesCount: messages.length
      });

      setState(prev => ({
        ...prev,
        currentProject: project,
        threads,
        currentThread,
        messages,
        documents,
      }));
    } catch (error) {
      console.error('Failed to select project:', error);
    }
  }, [projectService]);

  const renameProject = useCallback(async (projectId: string, name: string) => {
    await projectService.renameProject(projectId, name);
    await refreshData();
  }, [projectService, refreshData]);

  const deleteProject = useCallback(async (projectId: string) => {
    await projectService.deleteProject(projectId);

    // If we deleted the current project, select another one
    if (state.currentProject?.id === projectId) {
      const remainingProjects = state.projects.filter(p => p.id !== projectId);
      if (remainingProjects.length > 0) {
        await selectProject(remainingProjects[0].id);
      } else {
        // No projects left, create a new one
        await createProject('General');
      }
    }
    // Always refresh so the `projects` list drops the deleted entry
    // (selectProject/createProject only update currentProject, not the list).
    await refreshData();
  }, [projectService, state.currentProject, state.projects, refreshData, selectProject, createProject]);

  const updateProjectSettings = useCallback(async (projectId: string, settings: Partial<ProjectSettings>) => {
    await projectService.updateProjectSettings(projectId, settings);
    await refreshData();
  }, [projectService, refreshData]);

  // Thread actions
  const selectThread = useCallback(async (threadId: string) => {
    console.log('🔄 selectThread called:', threadId);
    if (!state.currentProject) return;

    try {
      const thread = await projectService.getThread(threadId);
      if (!thread || thread.project_id !== state.currentProject.id) {
        throw new Error('Thread not found or not in current project');
      }
      console.log('✅ Found thread:', thread.name);

      const messages = await projectService.listMessages(state.currentProject.id, threadId);
      console.log('📝 Loading messages:', messages.length);

      setState(prev => ({
        ...prev,
        currentThread: thread,
        messages,
      }));
    } catch (error) {
      console.error('Failed to select thread:', error);
    }
  }, [projectService, state.currentProject]);

  const createThread = useCallback(async (projectId: string, name: string): Promise<ProjectThread> => {
    const thread = await projectService.createThread(projectId, name);
    await refreshData();
    
    // Auto-select the new thread if it's in the current project
    if (state.currentProject?.id === projectId) {
      await selectThread(thread.id);
    }
    
    return thread;
  }, [projectService, refreshData, state.currentProject, selectThread]);

  const renameThread = useCallback(async (threadId: string, name: string) => {
    await projectService.renameThread(threadId, name);
    await refreshData();
  }, [projectService, refreshData]);

  const deleteThread = useCallback(async (threadId: string) => {
    await projectService.deleteThread(threadId);

    // If we deleted the current thread, select another one
    if (state.currentThread?.id === threadId && state.currentProject) {
      const remainingThreads = state.threads.filter(t => t.id !== threadId);
      if (remainingThreads.length > 0) {
        await selectThread(remainingThreads[0].id);
      } else {
        // No threads left, create a new one
        await createThread(state.currentProject.id, 'Main');
      }
    }
    // Always refresh so the `threads` list drops the deleted entry
    // (selectThread/createThread only update currentThread, not the list).
    await refreshData();
  }, [projectService, state.currentThread, state.threads, state.currentProject, refreshData, selectThread, createThread]);

  // Message actions
  const addMessage = useCallback(async (role: 'user' | 'assistant' | 'system', content: string, includeInContext: boolean = true): Promise<string> => {
    if (!state.currentProject) {
      throw new Error('No project selected');
    }

    const message = await projectService.addMessage(
      state.currentProject.id,
      state.currentThread?.id,
      role,
      content,
      includeInContext
    );

    // Refresh messages
    if (state.currentThread) {
      const messages = await projectService.listMessages(state.currentProject.id, state.currentThread.id);
      setState(prev => ({ ...prev, messages }));
    }

    return message.id;
  }, [projectService, state.currentProject, state.currentThread]);

  const updateMessageIncluded = useCallback(async (messageId: string, include: boolean) => {
    await projectService.setMessageIncluded(messageId, include);
    
    // Refresh messages
    if (state.currentProject && state.currentThread) {
      const messages = await projectService.listMessages(state.currentProject.id, state.currentThread.id);
      setState(prev => ({ ...prev, messages }));
    }
  }, [projectService, state.currentProject, state.currentThread]);

  const clearThreadMessages = useCallback(async () => {
    if (!state.currentProject || !state.currentThread) {
      throw new Error('No project or thread selected');
    }

    await projectService.clearThreadMessages(state.currentProject.id, state.currentThread.id);
    
    setState(prev => ({ ...prev, messages: [] }));
  }, [projectService, state.currentProject, state.currentThread]);

  // Document actions
  const attachDocument = useCallback(async (doc: { docId: string; filename: string; docPath: string; metadataJson?: string }) => {
    if (!state.currentProject) {
      throw new Error('No project selected');
    }

    await projectService.attachDoc(state.currentProject.id, doc);
    await refreshData();
  }, [projectService, state.currentProject, refreshData]);

  const detachDocument = useCallback(async (docId: string) => {
    if (!state.currentProject) {
      throw new Error('No project selected');
    }

    await projectService.detachDoc(state.currentProject.id, docId);
    await refreshData();
  }, [projectService, state.currentProject, refreshData]);

  const setDocumentPinned = useCallback(async (docId: string, pinned: boolean) => {
    if (!state.currentProject) {
      throw new Error('No project selected');
    }

    await projectService.setDocPinned(state.currentProject.id, docId, pinned);
    await refreshData();
  }, [projectService, state.currentProject, refreshData]);

  const setDocumentWatched = useCallback(async (docId: string, watched: boolean) => {
    if (!state.currentProject) {
      throw new Error('No project selected');
    }

    await projectService.setDocWatched(state.currentProject.id, docId, watched);
    await refreshData();
  }, [projectService, state.currentProject, refreshData]);

  return {
    projects: state.projects,
    currentProject: state.currentProject,
    threads: state.threads,
    currentThread: state.currentThread,
    messages: state.messages,
    documents: state.documents,
    isLoading: state.isLoading,
    isInitialized: state.isInitialized,
    createProject,
    selectProject,
    renameProject,
    deleteProject,
    updateProjectSettings,
    createThread,
    selectThread,
    renameThread,
    deleteThread,
    addMessage,
    updateMessageIncluded,
    clearThreadMessages,
    attachDocument,
    detachDocument,
    setDocumentPinned,
    setDocumentWatched,
    refreshData,
  };
}
