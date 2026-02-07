import React, { useState } from 'react';
import { ProjectDocument } from '../types';

interface ProjectFilesProps {
  documents: ProjectDocument[];
  onAttachFile: (file: File) => Promise<void>;
  onDetachDocument: (docId: string) => Promise<void>;
  onSetDocumentPinned: (docId: string, pinned: boolean) => Promise<void>;
  onSetDocumentWatched: (docId: string, watched: boolean) => Promise<void>;
  isLoading?: boolean;
}

export const ProjectFiles: React.FC<ProjectFilesProps> = ({
  documents,
  onAttachFile,
  onDetachDocument,
  onSetDocumentPinned,
  onSetDocumentWatched,
  isLoading = false,
}) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    try {
      for (const file of files) {
        await onAttachFile(file);
      }
    } catch (error) {
      console.error('Failed to attach file:', error);
    }

    // Clear the input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDetachDocument = async (docId: string) => {
    try {
      await onDetachDocument(docId);
      setShowDeleteConfirm(null);
    } catch (error) {
      console.error('Failed to detach document:', error);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString([], { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric'
    });
  };

  const getFileIcon = (filename: string) => {
    const extension = filename.split('.').pop()?.toLowerCase();
    
    switch (extension) {
      case 'pdf':
        return '📄';
      case 'doc':
      case 'docx':
        return '📝';
      case 'txt':
        return '📄';
      case 'md':
        return '📝';
      case 'js':
      case 'ts':
      case 'jsx':
      case 'tsx':
        return '🟨';
      case 'py':
        return '🐍';
      case 'java':
        return '☕';
      case 'cpp':
      case 'c':
      case 'cc':
        return '🔷';
      case 'html':
      case 'htm':
        return '🌐';
      case 'css':
      case 'scss':
      case 'sass':
        return '🎨';
      case 'json':
      case 'xml':
      case 'yaml':
      case 'yml':
        return '📋';
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
      case 'svg':
      case 'webp':
        return '🖼️';
      case 'mp4':
      case 'avi':
      case 'mov':
      case 'wmv':
        return '🎬';
      case 'mp3':
      case 'wav':
      case 'flac':
      case 'ogg':
        return '🎵';
      case 'zip':
      case 'rar':
      case '7z':
      case 'tar':
      case 'gz':
        return '📦';
      default:
        return '📄';
    }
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
        <h3 className="text-sm font-semibold text-gray-900">Project Files</h3>
        <div className="flex gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
            accept=".txt,.md,.pdf,.doc,.docx,.js,.ts,.jsx,.tsx,.py,.java,.cpp,.c,.cc,.html,.htm,.css,.scss,.sass,.json,.xml,.yaml,.yml,.jpg,.jpeg,.png,.gif,.svg,.webp,.mp4,.avi,.mov,.wmv,.mp3,.wav,.flac,.ogg,.zip,.rar,.7z,.tar,.gz"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600 transition-colors"
          >
            + Attach Files
          </button>
        </div>
      </div>

      {documents.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-4">
          No files attached to this project. Attach files to enable RAG functionality.
        </p>
      ) : (
        <div className="space-y-2">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="group relative p-2 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start space-x-2 flex-1 min-w-0">
                  <div className="text-lg flex-shrink-0">
                    {getFileIcon(doc.filename)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">
                      {doc.filename}
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {formatDate(doc.created_at)}
                    </div>
                    {doc.metadata_json && (
                      <div className="text-xs text-gray-400 mt-1">
                        {formatFileSize(JSON.parse(doc.metadata_json).size || 0)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-1 flex-shrink-0">
                  <button
                    onClick={() => onSetDocumentPinned(doc.id, !doc.pinned)}
                    className={`p-1 rounded transition-colors ${
                      doc.pinned
                        ? 'text-yellow-600 bg-yellow-100 hover:bg-yellow-200'
                        : 'text-gray-400 hover:text-gray-600 hover:bg-gray-200'
                    }`}
                    title={doc.pinned ? 'Unpin document' : 'Pin document'}
                  >
                    📌
                  </button>
                  
                  <button
                    onClick={() => onSetDocumentWatched(doc.id, !doc.watched)}
                    className={`p-1 rounded transition-colors ${
                      doc.watched
                        ? 'text-blue-600 bg-blue-100 hover:bg-blue-200'
                        : 'text-gray-400 hover:text-gray-600 hover:bg-gray-200'
                    }`}
                    title={doc.watched ? 'Unwatch document' : 'Watch document'}
                  >
                    👁️
                  </button>

                  <button
                    onClick={() => setShowDeleteConfirm(doc.id)}
                    className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                    title="Detach document"
                  >
                    🗑️
                  </button>
                </div>
              </div>

              {showDeleteConfirm === doc.id && (
                <div className="absolute inset-0 bg-white border border-red-300 rounded-lg p-3 z-10 shadow-lg">
                  <p className="text-sm text-gray-700 mb-2">
                    Remove "{doc.filename}" from this project?
                  </p>
                  <p className="text-xs text-gray-500 mb-3">
                    This will only remove the file from the project, not delete it from your system.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDetachDocument(doc.id)}
                      className="text-xs bg-red-500 text-white px-2 py-1 rounded hover:bg-red-600 transition-colors"
                    >
                      Remove
                    </button>
                    <button
                      onClick={() => setShowDeleteConfirm(null)}
                      className="text-xs bg-gray-500 text-white px-2 py-1 rounded hover:bg-gray-600 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {documents.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-200">
          <div className="text-xs text-gray-500">
            <div className="flex items-center justify-between">
              <span>{documents.length} file{documents.length !== 1 ? 's' : ''} attached</span>
              <span>
                {documents.filter(d => d.pinned).length} pinned, {documents.filter(d => d.watched).length} watched
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
