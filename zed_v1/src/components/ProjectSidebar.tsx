import React from 'react';
import { ProjectSelector } from './ProjectSelector';
import { ThreadList } from './ThreadList';
import { ProjectFiles } from './ProjectFiles';
import { ProjectSettings } from './ProjectSettings';
import { useApiKeys } from '../hooks/useApiKeys';
import { ModelProvider } from '../types';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';

export const ProjectSidebar: React.FC = () => {
  const { isConfigured } = useApiKeys();
  const {
    projects,
    currentProject,
    threads,
    currentThread,
    documents,
    isLoading,
    createProject,
    selectProject,
    updateProjectSettings,
    createThread,
    selectThread,
    renameThread,
    deleteThread,
    attachDocument,
    detachDocument,
    setDocumentPinned,
    setDocumentWatched,
  } = useProjectStorageContext();

  const [showProjectSettings, setShowProjectSettings] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<'files' | 'threads'>('files');

  const handleAttachFile = async (file: File) => {
    if (!currentProject) return;

    console.log('📎 [RAG] Attaching file:', file.name, 'Size:', file.size, 'Type:', file.type);

    // Create a simple doc metadata object
    const metadata = {
      size: file.size,
      type: file.type,
      lastModified: file.lastModified,
    };

    const docData = {
      docId: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      filename: file.name,
      docPath: URL.createObjectURL(file), // For now, use blob URL
      metadataJson: JSON.stringify(metadata),
    };

    console.log('📎 [RAG] Document data created:', { docId: docData.docId, filename: docData.filename });
    
    await attachDocument(docData);
    console.log('✅ [RAG] File attached successfully');
    
    // Always process document for RAG (check project settings inside)
    console.log('🚀 [RAG] Processing document for RAG indexing...');
    try {
      const { RAGService } = await import('../services/RAGService');
      
      // Create proper ProjectDocument object
      const projectDoc = {
        id: `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        project_id: currentProject.id,
        doc_id: docData.docId,
        filename: docData.filename,
        doc_path: docData.docPath,
        metadata_json: docData.metadataJson,
        pinned: false,
        watched: false,
        created_at: Date.now()
      };
      
      await RAGService.processAndIndexDocument(projectDoc);
      console.log('✅ [RAG] Document processed and indexed successfully');
    } catch (error) {
      console.error('❌ [RAG] Failed to process document for RAG:', error);
    }
  };

  return (
    <div className="w-80 bg-white border-r border-gray-200 h-full flex flex-col">
      {/* Project Selector */}
      <ProjectSelector
        projects={projects}
        currentProject={currentProject}
        onSelectProject={selectProject}
        onCreateProject={createProject}
        isLoading={isLoading}
      />

      {/* Project Tabs */}
      {currentProject && (
        <div className="px-4 py-2 border-b border-gray-200">
          {/* Tab Navigation */}
          <div className="flex space-x-1 mb-4">
            <button
              onClick={() => setActiveTab('files')}
              className={`flex-1 text-xs px-3 py-2 rounded-t-lg transition-colors ${
                activeTab === 'files' 
                  ? 'bg-blue-500 text-white' 
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              📁 Files
            </button>
            <button
              onClick={() => setActiveTab('threads')}
              className={`flex-1 text-xs px-3 py-2 rounded-t-lg transition-colors ${
                activeTab === 'threads' 
                  ? 'bg-blue-500 text-white' 
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              💬 Threads
            </button>
          </div>
          
          {/* Project Settings Button */}
          <button
            onClick={() => setShowProjectSettings(true)}
            className="w-full text-xs bg-gray-100 text-gray-700 px-2 py-1.5 rounded hover:bg-gray-200 transition-colors flex items-center justify-center gap-1 mb-2"
          >
            ⚙️ Project Settings
          </button>
          
          {/* Configuration Status */}
          {currentProject.chat_provider && (
            <div className="text-xs">
              {isConfigured(currentProject.chat_provider as ModelProvider) ? (
                <div className="text-green-600 flex items-center gap-1">
                  ✅ {currentProject.chat_provider} configured
                </div>
              ) : (
                <div className="text-red-600 flex items-center gap-1">
                  ⚠️ {currentProject.chat_provider} API key needed
                </div>
              )}
            </div>
          )}
        </div>
      )}
      
      {/* Tab Content */}
      {currentProject && (
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'files' && (
            <ProjectFiles
              documents={documents}
              onAttachFile={handleAttachFile}
              onDetachDocument={detachDocument}
              onSetDocumentPinned={setDocumentPinned}
              onSetDocumentWatched={setDocumentWatched}
              isLoading={isLoading}
            />
          )}
          
          {activeTab === 'threads' && (
            <ThreadList
              threads={threads}
              currentThread={currentThread}
              currentProjectId={currentProject?.id || ''}
              onSelectThread={selectThread}
              onCreateThread={createThread}
              onRenameThread={renameThread}
              onDeleteThread={deleteThread}
              isLoading={isLoading}
            />
          )}
        </div>
      )}

      {/* Project Settings Modal */}
      <ProjectSettings
        project={currentProject}
        onUpdateSettings={updateProjectSettings}
        onClose={() => setShowProjectSettings(false)}
        isOpen={showProjectSettings}
      />

      {/* Empty State */}
      {!currentProject && !isLoading && (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center">
            <div className="text-4xl mb-4">📁</div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No Project Selected
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              Select a project or create a new one to get started.
            </p>
            <button
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'text';
                input.placeholder = 'Project name...';
                input.className = 'w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 mb-2';
                
                const form = document.createElement('div');
                form.className = 'bg-white rounded-lg p-4 shadow-xl';
                form.appendChild(input);
                
                const submitBtn = document.createElement('button');
                submitBtn.textContent = 'Create Project';
                submitBtn.className = 'w-full bg-blue-500 text-white px-3 py-2 rounded-md hover:bg-blue-600 transition-colors text-sm';
                
                form.appendChild(submitBtn);
                
                // Show the form (simplified - you'd want a proper modal)
                const container = document.createElement('div');
                container.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
                container.appendChild(form);
                document.body.appendChild(container);
                
                input.focus();
                
                container.onclick = (e) => {
                  if (e.target === container) {
                    container.remove();
                  }
                };
                
                submitBtn.onclick = async () => {
                  if (input.value.trim()) {
                    await createProject(input.value.trim());
                    container.remove();
                  }
                };
              }}
              className="bg-blue-500 text-white px-4 py-2 rounded-md hover:bg-blue-600 transition-colors text-sm"
            >
              Create New Project
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
