import React, { useState, useRef, useEffect } from 'react';
import { useChatContext } from '../contexts/ChatContext';
import { ModelProvider } from '../types';
import { Attachment, AttachmentStatus, isSupportedFileType, MAX_FILE_SIZE } from '../types/attachments';

export const ChatArea: React.FC = () => {
  const { currentChat, addMessage } = useChatContext();
  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Debug: Log when currentChat changes
  useEffect(() => {
    console.log('ChatArea - currentChat changed:', currentChat);
  }, [currentChat]);

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentChat?.messages]);

  const getProviderDisplayName = (provider: ModelProvider): string => {
    switch (provider) {
      case 'openai': return 'OpenAI';
      case 'anthropic': return 'Anthropic';
      case 'google': return 'Google';
      default: return 'Unknown';
    }
  };

  const formatTime = (date: Date) => {
    return new Date(date).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    const newAttachments: Attachment[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Validate file type
      if (!isSupportedFileType(file)) {
        alert(`Unsupported file type: ${file.name}. Supported types: .txt, .md, .csv, .json, .log`);
        continue;
      }

      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        alert(`File too large: ${file.name}. Maximum size is 5MB.`);
        continue;
      }

      const attachment: Attachment = {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
        status: 'pending',
        file,
      };

      newAttachments.push(attachment);
    }

    if (newAttachments.length > 0) {
      setAttachments(prev => [...prev, ...newAttachments]);
    }

    // Clear the input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(att => att.id !== id));
  };

  const getStatusColor = (status: AttachmentStatus): string => {
    switch (status) {
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'parsed': return 'bg-blue-100 text-blue-800';
      case 'failed': return 'bg-red-100 text-red-800';
      case 'scrubbed': return 'bg-green-100 text-green-800';
      case 'not_scrubbed': return 'bg-gray-100 text-gray-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!inputValue.trim() || !currentChat || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    
    try {
      // Add user message
      await addMessage(currentChat.id, {
        role: 'user',
        content: inputValue.trim(),
        modelProvider: currentChat.modelProvider,
        modelName: currentChat.modelName,
      });

      // Simulate AI response (replace with actual model integration later)
      setTimeout(async () => {
        await addMessage(currentChat.id, {
          role: 'assistant',
          content: `I received your message: "${inputValue.trim()}". This is a placeholder response. Model integration will be implemented in the next phase.`,
          modelProvider: currentChat.modelProvider,
          modelName: currentChat.modelName,
        });
        setIsSubmitting(false);
      }, 1000);
      
      setInputValue('');
    } catch (error) {
      console.error('Failed to send message:', error);
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  if (!currentChat) {
    return (
      <div className="flex-1 flex flex-col bg-slate-50">
        <div className="flex-1 overflow-y-auto p-6">
          <div className="text-center py-12">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-slate-100 rounded-full mb-4">
              <svg className="w-8 h-8 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
            <h2 className="text-xl font-medium text-slate-600 mb-2">Welcome to Zed</h2>
            <p className="text-slate-500">Your privacy-conscious AI chat interface</p>
            <div className="mt-6 text-sm text-slate-500">
              <p>Select a chat from the sidebar or create a new conversation</p>
              <p className="mt-2">Configure API keys in settings</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-slate-50">
      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-6">
        {currentChat.messages.length === 0 ? (
          <div className="text-center py-12">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-slate-100 rounded-full mb-4">
              <svg className="w-8 h-8 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
            <h2 className="text-xl font-medium text-slate-600 mb-2">New Conversation</h2>
            <p className="text-slate-500">Start chatting with {getProviderDisplayName(currentChat.modelProvider)}</p>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {currentChat.messages.map((message, index) => (
              <div key={message.id || index} className="flex items-start space-x-3">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-medium ${
                  message.role === 'user' ? 'bg-slate-700' : 'bg-slate-600'
                }`}>
                  {message.role === 'user' ? 'U' : 'AI'}
                </div>
                <div className="flex-1">
                  <div className={`border rounded-lg p-4 ${
                    message.role === 'user' 
                      ? 'bg-white border-gray-200' 
                      : 'bg-slate-50 border-gray-200'
                  }`}>
                    <p className="text-slate-600 whitespace-pre-wrap">{message.content}</p>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {message.role === 'user' ? 'User' : getProviderDisplayName(message.modelProvider)} • {formatTime(message.timestamp)}
                  </p>
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>
      
      {/* Input Area */}
      <div className="border-t border-gray-200 bg-white p-4">
        <div className="max-w-3xl mx-auto">
          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="mb-4 space-y-2">
              <div className="text-sm font-medium text-slate-600 mb-2">Attachments</div>
              {attachments.map((attachment) => (
                <div key={attachment.id} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex items-center space-x-3 flex-1 min-w-0">
                    <div className="flex-shrink-0">
                      <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-600 truncate">{attachment.name}</div>
                      <div className="text-xs text-slate-400">{formatFileSize(attachment.size)}</div>
                    </div>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(attachment.status)}`}>
                      {attachment.status}
                    </span>
                  </div>
                  <button
                    onClick={() => removeAttachment(attachment.id)}
                    className="ml-3 p-1 text-slate-400 hover:text-slate-600 transition-colors"
                    title="Remove attachment"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end space-x-3">
            {/* DEBUG: Attachment Button */}
            <div className="flex-shrink-0 bg-red-500 p-2 rounded">
              <span className="text-white text-xs">DEBUG</span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.md,.csv,.json,.log,text/plain,text/markdown,text/csv,application/json,text/log"
                onChange={handleFileSelect}
                className="hidden"
                id="file-input"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-3 bg-blue-500 text-white hover:bg-blue-600 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
                title="Attach files"
              >
                📎
              </button>
            </div>
            
            <div className="flex-1">
              <textarea 
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your message here..." 
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-lg text-slate-600 placeholder-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent"
                rows={3}
                disabled={isSubmitting}
              />
            </div>
            <button 
              type="submit"
              disabled={!inputValue.trim() || isSubmitting}
              className="px-6 py-3 bg-slate-600 text-white rounded-lg hover:bg-slate-700 disabled:bg-slate-400 disabled:cursor-not-allowed transition-colors focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              )}
            </button>
          </form>
          
          {/* Input Status Bar */}
          <div className="flex items-center justify-between mt-2 text-xs text-slate-400">
            <div className="flex items-center space-x-4">
              <span>Press Enter to send, Shift+Enter for new line</span>
              <span>•</span>
              <span>{inputValue.length} / 4000 characters</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className={`w-2 h-2 rounded-full ${isSubmitting ? 'bg-yellow-500' : 'bg-green-500'}`}></div>
              <span>{isSubmitting ? 'Sending...' : 'Ready'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
