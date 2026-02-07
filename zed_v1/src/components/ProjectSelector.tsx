import React, { useState } from 'react';
import { Project } from '../types';

interface ProjectSelectorProps {
  projects: Project[];
  currentProject: Project | null;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (name: string) => Promise<Project>;
  isLoading?: boolean;
}

export const ProjectSelector: React.FC<ProjectSelectorProps> = ({
  projects,
  currentProject,
  onSelectProject,
  onCreateProject,
  isLoading = false,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;

    try {
      setIsCreating(true);
      await onCreateProject(newProjectName.trim());
      setNewProjectName('');
      setShowCreateForm(false);
    } catch (error) {
      console.error('Failed to create project:', error);
    } finally {
      setIsCreating(false);
    }
  };

  const handleCancelCreate = () => {
    setNewProjectName('');
    setShowCreateForm(false);
  };

  if (isLoading) {
    return (
      <div className="p-4 border-b border-gray-200">
        <div className="animate-pulse">
          <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
          <div className="h-3 bg-gray-200 rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 border-b border-gray-200">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-900">Projects</h3>
        <button
          onClick={() => setShowCreateForm(true)}
          className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600 transition-colors"
          disabled={isCreating}
        >
          + New
        </button>
      </div>

      {showCreateForm && (
        <form onSubmit={handleCreateProject} className="mb-3 p-2 bg-gray-50 rounded">
          <input
            type="text"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="Project name..."
            className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
            autoFocus
            disabled={isCreating}
          />
          <div className="flex gap-2 mt-2">
            <button
              type="submit"
              className="text-xs bg-green-500 text-white px-2 py-1 rounded hover:bg-green-600 transition-colors disabled:opacity-50"
              disabled={isCreating || !newProjectName.trim()}
            >
              {isCreating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={handleCancelCreate}
              className="text-xs bg-gray-500 text-white px-2 py-1 rounded hover:bg-gray-600 transition-colors"
              disabled={isCreating}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-1">
        {projects.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-2">
            No projects yet. Create your first project to get started.
          </p>
        ) : (
          projects.map((project) => (
            <button
              key={project.id}
              onClick={() => onSelectProject(project.id)}
              className={`w-full text-left px-2 py-1.5 text-sm rounded transition-colors ${
                currentProject?.id === project.id
                  ? 'bg-blue-100 text-blue-900 font-medium'
                  : 'hover:bg-gray-100 text-gray-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="truncate">{project.name}</span>
                {project.rag_enabled && (
                  <span className="text-xs bg-green-100 text-green-800 px-1.5 py-0.5 rounded">
                    RAG
                  </span>
                )}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
