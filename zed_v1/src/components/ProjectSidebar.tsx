import React, { useState, useRef, useEffect } from 'react';
import { ProjectFiles } from './ProjectFiles';
import { ProjectSettings } from './ProjectSettings';
import { useApiKeys } from '../hooks/useApiKeys';
import { ModelProvider } from '../types';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';
import { isTauri } from '../services/tauri-backend';
import { TauriRAGService } from '../services/TauriRAGService';
import { useEntitlement } from '../contexts/EntitlementContext';

// ── Overflow menu for a project row (⋯ → Files, Settings) ──────────────
const ProjectOverflowMenu: React.FC<{
  onOpenFiles: () => void;
  onOpenSettings: () => void;
}> = ({ onOpenFiles, onOpenSettings }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        className="p-1 rounded hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-colors"
        title="Project actions"
      >
        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
          <circle cx="4" cy="10" r="1.5" />
          <circle cx="10" cy="10" r="1.5" />
          <circle cx="16" cy="10" r="1.5" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-7 z-50 w-40 bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-sm">
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(false); onOpenFiles(); }}
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-700 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>
            Files
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(false); onOpenSettings(); }}
            className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-700 flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            Settings
          </button>
        </div>
      )}
    </div>
  );
};

// ── Chevron icon ────────────────────────────────────────────────────────
const Chevron: React.FC<{ expanded: boolean }> = ({ expanded }) => (
  <svg
    className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expanded ? 'rotate-90' : ''}`}
    fill="none" stroke="currentColor" viewBox="0 0 24 24"
  >
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
  </svg>
);

// ── Main sidebar ────────────────────────────────────────────────────────
export const ProjectSidebar: React.FC = () => {
  const { isConfigured } = useApiKeys();
  const { canCreateProject, canCreateChat, isReadOnly } = useEntitlement();
  const {
    projects,
    currentProject,
    threads,
    currentThread,
    documents,
    isLoading,
    createProject,
    selectProject,
    renameProject,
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

  // UI state
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());
  const [showProjectSettings, setShowProjectSettings] = useState(false);
  const [showProjectFiles, setShowProjectFiles] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [showNewThread, setShowNewThread] = useState(false);
  const [newThreadName, setNewThreadName] = useState('');
  const [isCreatingThread, setIsCreatingThread] = useState(false);
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingThreadName, setEditingThreadName] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  // Auto-expand selected project
  useEffect(() => {
    if (currentProject) {
      setExpandedProjects((prev) => new Set(prev).add(currentProject.id));
    }
  }, [currentProject?.id]);

  // ── Handlers ────────────────────────────────────────────────────────
  const toggleExpand = (projectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      next.has(projectId) ? next.delete(projectId) : next.add(projectId);
      return next;
    });
  };

  const handleSelectProject = (projectId: string) => {
    selectProject(projectId);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      setIsCreatingProject(true);
      await createProject(newProjectName.trim());
      setNewProjectName('');
      setShowNewProject(false);
    } catch (err) {
      console.error('Failed to create project:', err);
    } finally {
      setIsCreatingProject(false);
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadName.trim() || !currentProject) return;
    try {
      setIsCreatingThread(true);
      await createThread(currentProject.id, newThreadName.trim());
      setNewThreadName('');
      setShowNewThread(false);
    } catch (err) {
      console.error('Failed to create thread:', err);
    } finally {
      setIsCreatingThread(false);
    }
  };

  const handleSaveThreadRename = async () => {
    if (!editingThreadId || !editingThreadName.trim()) return;
    try {
      await renameThread(editingThreadId, editingThreadName.trim());
    } catch (err) {
      console.error('Failed to rename thread:', err);
    }
    setEditingThreadId(null);
    setEditingThreadName('');
  };

  const handleDeleteThread = async (threadId: string) => {
    try {
      await deleteThread(threadId);
    } catch (err) {
      console.error('Failed to delete thread:', err);
    }
    setShowDeleteConfirm(null);
  };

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

      if (isTauri()) {
        // Rust ONNX embeddings + SQLite storage
        await TauriRAGService.processAndIndexDocument(currentProject.id, projectDoc);
      } else {
        // Browser fallback: in-memory mock embeddings
        const { RAGService } = await import('../services/RAGService');
        await RAGService.processAndIndexDocument(projectDoc);
      }
      console.log('✅ [RAG] Document processed and indexed successfully');
    } catch (error) {
      console.error('❌ [RAG] Failed to process document for RAG:', error);
    }
  };

  const formatTime = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <div className="w-72 bg-gray-50 border-r border-gray-200 h-full flex flex-col select-none">

      {/* ═══ TOP: Projects ═══ */}
      <div className="px-3 pt-3 pb-2 border-b border-gray-200">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Projects</h2>
          <button
            onClick={() => setShowNewProject(true)}
            className={`p-1 rounded transition-colors ${
              canCreateProject
                ? 'hover:bg-gray-200 text-gray-400 hover:text-gray-600'
                : 'text-gray-300 cursor-not-allowed'
            }`}
            title={canCreateProject ? 'New project' : 'Upgrade to create new projects'}
            disabled={!canCreateProject}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        {/* New-project inline form */}
        {showNewProject && (
          <form onSubmit={handleCreateProject} className="mb-2">
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Project name…"
              className="w-full px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
              disabled={isCreatingProject}
            />
            <div className="flex gap-1 mt-1">
              <button type="submit" disabled={isCreatingProject || !newProjectName.trim()} className="text-xs px-2 py-0.5 rounded bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-50">
                {isCreatingProject ? '…' : 'Create'}
              </button>
              <button type="button" onClick={() => { setShowNewProject(false); setNewProjectName(''); }} className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-600 hover:bg-gray-300">
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Project list (compact, collapsible) */}
        {isLoading ? (
          <div className="animate-pulse space-y-1">
            <div className="h-5 bg-gray-200 rounded w-3/4"></div>
            <div className="h-5 bg-gray-200 rounded w-1/2"></div>
          </div>
        ) : projects.length === 0 ? (
          <p className="text-xs text-gray-400 py-1">No projects yet.</p>
        ) : (
          <div className="space-y-0.5 max-h-44 overflow-y-auto">
            {projects.map((project) => {
              const isSelected = currentProject?.id === project.id;
              const isExpanded = expandedProjects.has(project.id);

              return (
                <div key={project.id}>
                  <div
                    onClick={() => handleSelectProject(project.id)}
                    className={`group flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors text-xs ${
                      isSelected
                        ? 'bg-gray-200 text-gray-900 font-medium'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {/* Chevron */}
                    <button
                      onClick={(e) => toggleExpand(project.id, e)}
                      className="flex-shrink-0 p-0.5 rounded hover:bg-gray-300/50"
                    >
                      <Chevron expanded={isExpanded} />
                    </button>

                    {/* Name */}
                    <span className="flex-1 truncate">{project.name}</span>

                    {/* RAG badge */}
                    {project.rag_enabled && (
                      <span className="flex-shrink-0 text-[10px] bg-green-100 text-green-700 px-1 rounded">RAG</span>
                    )}

                    {/* Overflow menu (visible on hover or when selected) */}
                    {isSelected && (
                      <ProjectOverflowMenu
                        onOpenFiles={() => setShowProjectFiles(true)}
                        onOpenSettings={() => setShowProjectSettings(true)}
                      />
                    )}
                  </div>

                  {/* Expanded inline threads preview (compact) */}
                  {isExpanded && isSelected && threads.length > 0 && (
                    <div className="ml-5 mt-0.5 mb-1 space-y-px">
                      {threads.slice(0, 5).map((t) => (
                        <button
                          key={t.id}
                          onClick={() => selectThread(t.id)}
                          className={`w-full text-left text-[11px] px-2 py-0.5 rounded truncate transition-colors ${
                            currentThread?.id === t.id
                              ? 'bg-blue-100 text-blue-800'
                              : 'text-gray-500 hover:bg-gray-100'
                          }`}
                        >
                          {t.name}
                        </button>
                      ))}
                      {threads.length > 5 && (
                        <span className="text-[10px] text-gray-400 px-2">+{threads.length - 5} more</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Config status (subtle, only when project selected) */}
        {currentProject?.chat_provider && (
          <div className="mt-1.5 text-[10px]">
            {isConfigured(currentProject.chat_provider as ModelProvider) ? (
              <span className="text-green-600">{currentProject.chat_provider} ✓</span>
            ) : (
              <span className="text-amber-600">{currentProject.chat_provider} — key needed</span>
            )}
          </div>
        )}
      </div>

      {/* ═══ MIDDLE: Threads / Chats (main scroll area) ═══ */}
      <div className="flex-1 flex flex-col min-h-0">
        {currentProject ? (
          <>
            {/* Section header */}
            <div className="flex items-center justify-between px-3 pt-2 pb-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Chats</h2>
              <button
                onClick={() => setShowNewThread(true)}
                className={`p-1 rounded transition-colors ${
                  canCreateChat
                    ? 'hover:bg-gray-200 text-gray-400 hover:text-gray-600'
                    : 'text-gray-300 cursor-not-allowed'
                }`}
                title={canCreateChat ? 'New chat' : 'Upgrade to create new chats'}
                disabled={!canCreateChat}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </button>
            </div>

            {/* New-thread inline form */}
            {showNewThread && (
              <form onSubmit={handleCreateThread} className="px-3 mb-2">
                <input
                  type="text"
                  value={newThreadName}
                  onChange={(e) => setNewThreadName(e.target.value)}
                  placeholder="Chat name…"
                  className="w-full px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                  autoFocus
                  disabled={isCreatingThread}
                />
                <div className="flex gap-1 mt-1">
                  <button type="submit" disabled={isCreatingThread || !newThreadName.trim()} className="text-xs px-2 py-0.5 rounded bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-50">
                    {isCreatingThread ? '…' : 'Create'}
                  </button>
                  <button type="button" onClick={() => { setShowNewThread(false); setNewThreadName(''); }} className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-600 hover:bg-gray-300">
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Thread list (scrollable) */}
            <div className="flex-1 overflow-y-auto px-2">
              {threads.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">
                  No chats yet. Start a new conversation.
                </p>
              ) : (
                <div className="space-y-px py-1">
                  {threads.map((thread) => (
                    <div
                      key={thread.id}
                      className={`group relative rounded-md transition-colors ${
                        currentThread?.id === thread.id
                          ? 'bg-gray-200'
                          : 'hover:bg-gray-100'
                      }`}
                    >
                      {editingThreadId === thread.id ? (
                        /* Rename inline */
                        <div className="px-2 py-1.5 space-y-1">
                          <input
                            type="text"
                            value={editingThreadName}
                            onChange={(e) => setEditingThreadName(e.target.value)}
                            className="w-full px-2 py-0.5 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveThreadRename();
                              if (e.key === 'Escape') { setEditingThreadId(null); setEditingThreadName(''); }
                            }}
                          />
                          <div className="flex gap-1">
                            <button onClick={handleSaveThreadRename} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500 text-white hover:bg-blue-600">Save</button>
                            <button onClick={() => { setEditingThreadId(null); setEditingThreadName(''); }} className="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-600 hover:bg-gray-300">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        /* Normal row */
                        <button
                          onClick={() => selectThread(thread.id)}
                          className="w-full text-left px-2 py-1.5 flex items-center gap-2"
                        >
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm truncate ${currentThread?.id === thread.id ? 'text-gray-900 font-medium' : 'text-gray-700'}`}>
                              {thread.name}
                            </div>
                            <div className="text-[10px] text-gray-400 mt-0.5">{formatTime(thread.updated_at)}</div>
                          </div>

                          {/* Hover actions */}
                          <div className="flex-shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <span
                              role="button"
                              onClick={(e) => { e.stopPropagation(); setEditingThreadId(thread.id); setEditingThreadName(thread.name); }}
                              className="p-0.5 rounded hover:bg-gray-300 text-gray-400 hover:text-gray-600 cursor-pointer text-xs"
                              title="Rename"
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                            </span>
                            <span
                              role="button"
                              onClick={(e) => { e.stopPropagation(); setShowDeleteConfirm(thread.id); }}
                              className="p-0.5 rounded hover:bg-red-100 text-gray-400 hover:text-red-500 cursor-pointer text-xs"
                              title="Delete"
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </span>
                          </div>
                        </button>
                      )}

                      {/* Delete confirmation overlay */}
                      {showDeleteConfirm === thread.id && (
                        <div className="absolute inset-0 bg-white/95 border border-gray-200 rounded-md p-2 z-10 flex flex-col justify-center">
                          <p className="text-xs text-gray-700 mb-1.5 truncate">Delete "{thread.name}"?</p>
                          <div className="flex gap-1">
                            <button onClick={() => handleDeleteThread(thread.id)} className="text-[10px] px-2 py-0.5 rounded bg-red-500 text-white hover:bg-red-600">Delete</button>
                            <button onClick={() => setShowDeleteConfirm(null)} className="text-[10px] px-2 py-0.5 rounded bg-gray-200 text-gray-600 hover:bg-gray-300">Cancel</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* No project selected */
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="text-center">
              <div className="text-3xl mb-2 opacity-40">💬</div>
              <p className="text-xs text-gray-400">Select or create a project to see chats.</p>
            </div>
          </div>
        )}
      </div>

      {/* ═══ BOTTOM: Utility footer ═══ */}
      <div className="px-3 py-2 border-t border-gray-200">
        <div className="text-[10px] text-gray-400 flex items-center justify-between">
          <span>{projects.length} project{projects.length !== 1 ? 's' : ''}</span>
          {currentProject && <span>{threads.length} chat{threads.length !== 1 ? 's' : ''}</span>}
          <span>{isReadOnly ? '🔒 Read-only' : 'Local storage'}</span>
        </div>
      </div>

      {/* ═══ Modals ═══ */}

      {/* Project Settings Modal */}
      <ProjectSettings
        project={currentProject}
        onUpdateSettings={updateProjectSettings}
        onRenameProject={renameProject}
        onClose={() => setShowProjectSettings(false)}
        isOpen={showProjectSettings}
      />

      {/* Project Files Modal */}
      {showProjectFiles && currentProject && (
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50"
          onClick={(e) => { if (e.target === e.currentTarget) setShowProjectFiles(false); }}
        >
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-900">Files — {currentProject.name}</h2>
              <button onClick={() => setShowProjectFiles(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <ProjectFiles
              documents={documents}
              onAttachFile={handleAttachFile}
              onDetachDocument={detachDocument}
              onSetDocumentPinned={setDocumentPinned}
              onSetDocumentWatched={setDocumentWatched}
              isLoading={isLoading}
            />
          </div>
        </div>
      )}
    </div>
  );
};
