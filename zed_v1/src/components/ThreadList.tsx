import React, { useState } from 'react';
import { ProjectThread } from '../types';

interface ThreadListProps {
  threads: ProjectThread[];
  currentThread: ProjectThread | null;
  currentProjectId: string;
  onSelectThread: (threadId: string) => void;
  onCreateThread: (projectId: string, name: string) => Promise<ProjectThread>;
  onRenameThread: (threadId: string, name: string) => Promise<void>;
  onDeleteThread: (threadId: string) => Promise<void>;
  isLoading?: boolean;
}

export const ThreadList: React.FC<ThreadListProps> = ({
  threads,
  currentThread,
  currentProjectId,
  onSelectThread,
  onCreateThread,
  onRenameThread,
  onDeleteThread,
  isLoading = false,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newThreadName, setNewThreadName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingThreadName, setEditingThreadName] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadName.trim()) return;

    try {
      setIsCreating(true);
      await onCreateThread(currentProjectId, newThreadName.trim());
      setNewThreadName('');
      setShowCreateForm(false);
    } catch (error) {
      console.error('Failed to create thread:', error);
    } finally {
      setIsCreating(false);
    }
  };

  const handleStartEdit = (thread: ProjectThread) => {
    setEditingThreadId(thread.id);
    setEditingThreadName(thread.name);
  };

  const handleSaveEdit = async () => {
    if (!editingThreadId || !editingThreadName.trim()) return;

    try {
      await onRenameThread(editingThreadId, editingThreadName.trim());
      setEditingThreadId(null);
      setEditingThreadName('');
    } catch (error) {
      console.error('Failed to rename thread:', error);
    }
  };

  const handleCancelEdit = () => {
    setEditingThreadId(null);
    setEditingThreadName('');
  };

  const handleDeleteThread = async (threadId: string) => {
    try {
      await onDeleteThread(threadId);
      setShowDeleteConfirm(null);
    } catch (error) {
      console.error('Failed to delete thread:', error);
    }
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString([], { 
      month: 'short', 
      day: 'numeric' 
    });
  };

  if (isLoading) {
    return (
      <div className="p-4 border-b border-gray-200">
        <div className="animate-pulse">
          <div className="h-4 bg-gray-200 rounded w-2/3 mb-2"></div>
          <div className="h-3 bg-gray-200 rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 border-b border-gray-200">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-900">Threads</h3>
        <button
          onClick={() => setShowCreateForm(true)}
          className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600 transition-colors"
          disabled={isCreating}
        >
          + New
        </button>
      </div>

      {showCreateForm && (
        <form onSubmit={handleCreateThread} className="mb-3 p-2 bg-gray-50 rounded">
          <input
            type="text"
            value={newThreadName}
            onChange={(e) => setNewThreadName(e.target.value)}
            placeholder="Thread name..."
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            autoFocus
            disabled={isCreating}
          />
          <div className="flex gap-2 mt-2">
            <button
              type="submit"
              className="text-xs bg-green-500 text-white px-2 py-1 rounded hover:bg-green-600 transition-colors disabled:opacity-50"
              disabled={isCreating || !newThreadName.trim()}
            >
              {isCreating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => {
                setNewThreadName('');
                setShowCreateForm(false);
              }}
              className="text-xs bg-gray-500 text-white px-2 py-1 rounded hover:bg-gray-600 transition-colors"
              disabled={isCreating}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-1">
        {threads.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-2">
            No threads yet. Create your first thread to start chatting.
          </p>
        ) : (
          threads.map((thread) => (
            <div
              key={thread.id}
              className={`group relative px-2 py-1.5 text-sm rounded transition-colors ${
                currentThread?.id === thread.id
                  ? 'bg-blue-100 text-blue-900 font-medium'
                  : 'hover:bg-gray-100 text-gray-700'
              }`}
            >
              {editingThreadId === thread.id ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editingThreadName}
                    onChange={(e) => setEditingThreadName(e.target.value)}
                    className="w-full px-2 py-0.5 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                    autoFocus
                  />
                  <div className="flex gap-1">
                    <button
                      onClick={handleSaveEdit}
                      className="text-xs bg-green-500 text-white px-1.5 py-0.5 rounded hover:bg-green-600 transition-colors"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleCancelEdit}
                      className="text-xs bg-gray-500 text-white px-1.5 py-0.5 rounded hover:bg-gray-600 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => onSelectThread(thread.id)}
                    className="w-full text-left truncate"
                  >
                    {thread.name}
                  </button>
                  <div className="absolute right-2 top-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                    <button
                      onClick={() => handleStartEdit(thread)}
                      className="text-xs text-gray-500 hover:text-gray-700"
                      title="Rename thread"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => setShowDeleteConfirm(thread.id)}
                      className="text-xs text-red-500 hover:text-red-700"
                      title="Delete thread"
                    >
                      🗑️
                    </button>
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {formatTime(thread.updated_at)}
                  </div>
                </>
              )}

              {showDeleteConfirm === thread.id && (
                <div className="absolute inset-0 bg-white border border-gray-300 rounded p-2 z-10">
                  <p className="text-xs text-gray-700 mb-2">
                    Delete "{thread.name}"?
                  </p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleDeleteThread(thread.id)}
                      className="text-xs bg-red-500 text-white px-1.5 py-0.5 rounded hover:bg-red-600 transition-colors"
                    >
                      Delete
                    </button>
                    <button
                      onClick={() => setShowDeleteConfirm(null)}
                      className="text-xs bg-gray-500 text-white px-1.5 py-0.5 rounded hover:bg-gray-600 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
