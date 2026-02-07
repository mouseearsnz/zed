import React, { createContext, useContext, ReactNode } from 'react';
import { useProjectStorage } from '../hooks/useProjectStorage';
import { ProjectStorageState, ProjectStorageActions } from '../hooks/useProjectStorage';

interface ProjectStorageContextType extends ProjectStorageState, ProjectStorageActions {}

const ProjectStorageContext = createContext<ProjectStorageContextType | undefined>(undefined);

export const useProjectStorageContext = () => {
  const context = useContext(ProjectStorageContext);
  if (!context) {
    throw new Error('useProjectStorageContext must be used within a ProjectStorageProvider');
  }
  return context;
};

export const ProjectStorageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Use the hook to get the shared state
  const hookData = useProjectStorage();

  const value: ProjectStorageContextType = {
    projects: hookData.projects,
    currentProject: hookData.currentProject,
    threads: hookData.threads,
    currentThread: hookData.currentThread,
    messages: hookData.messages,
    documents: hookData.documents,
    isLoading: hookData.isLoading,
    isInitialized: hookData.isInitialized,
    createProject: hookData.createProject,
    selectProject: hookData.selectProject,
    renameProject: hookData.renameProject,
    deleteProject: hookData.deleteProject,
    updateProjectSettings: hookData.updateProjectSettings,
    createThread: hookData.createThread,
    selectThread: hookData.selectThread,
    renameThread: hookData.renameThread,
    deleteThread: hookData.deleteThread,
    addMessage: hookData.addMessage,
    updateMessageIncluded: hookData.updateMessageIncluded,
    clearThreadMessages: hookData.clearThreadMessages,
    attachDocument: hookData.attachDocument,
    detachDocument: hookData.detachDocument,
    setDocumentPinned: hookData.setDocumentPinned,
    setDocumentWatched: hookData.setDocumentWatched,
    refreshData: hookData.refreshData
  };

  return (
    <ProjectStorageContext.Provider value={value}>
      {children}
    </ProjectStorageContext.Provider>
  );
};
