import React, { useState, useRef, useEffect } from 'react';
import { Attachment, AttachmentStatus, isSupportedFileType } from '../types/attachments';
import { ExtractorRegistry } from '../services/ExtractorRegistry';
import { usePrivacyScrubber } from '../hooks/usePrivacyScrubber';
import { useApiKeys } from '../hooks/useApiKeys';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';
import { ModelProvider } from '../types';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { RAGService } from '../services/RAGService';
import { PrivacyPreviewModal } from './privacy/PrivacyPreviewModal';
import { AttachmentStorage, AttachmentSettings } from '../storage/attachment-storage';

// Utility functions
const getProviderDisplayName = (provider: ModelProvider): string => {
  switch (provider) {
    case 'openai': return 'OpenAI';
    case 'anthropic': return 'Anthropic';
    case 'google': return 'Google';
    default: return provider;
  }
};

const formatTime = (timestamp: number): string => {
  return new Date(timestamp).toLocaleTimeString();
};

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export const ProjectChatArea: React.FC = () => {
  console.log('🚀 ProjectChatArea component is rendering!');
  
  // Test if React re-rendering works at all
  const [testCounter, setTestCounter] = useState(0);
  
  // Simple render counter to test re-rendering
  const renderCount = useRef(0);
  renderCount.current += 1;
  console.log('🎨 ProjectChatArea render #', renderCount.current);

  const { currentProject, currentThread, messages, addMessage, documents } = useProjectStorageContext();
  const { isConfigured, getApiKey } = useApiKeys();

  // Debug logging
  console.log('🔍 ProjectChatArea render:', {
    currentProject: currentProject?.name,
    currentThread: currentThread?.name,
    messagesCount: messages.length,
    testCounter
  });
  const {
    isScrubbing,
    scrubberResult,
    showPreview,
    originalText,
    scrubText,
    confirmSend,
    cancelSend,
    editMessage,
    reopenPreview,
    clearScrubberResult
  } = usePrivacyScrubber();

  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [ragContext, setRagContext] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [attachmentSettings, setAttachmentSettings] = useState<AttachmentSettings | null>(null);
  const [currentScrubberAttachmentId, setCurrentScrubberAttachmentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extractorRegistry = new ExtractorRegistry();

  useEffect(() => {
    AttachmentStorage.getSettings().then(setAttachmentSettings);
  }, []);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    setIsExtracting(true);
    const newAttachments: Attachment[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      if (!isSupportedFileType(file)) {
        setErrorMessage(`Unsupported file type: ${file.name}`);
        setTimeout(() => setErrorMessage(''), 5000);
        continue;
      }

      const attachment: Attachment = {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
        file,
        status: 'pending',
      };

      try {
        // Extract and scrub the attachment
        const result = await extractorRegistry.extractAndScrub(attachment, async (text: string) => {
          const scrubResult = await scrubText(text);
          return scrubResult || { original: text, sanitised: text, spans: [] };
        });
        
        const updatedAttachment = {
          ...attachment,
          extractResult: result.extractResult,
          scrubResult: result.scrubResult?.sanitised,
          status: result.extractResult.status === 'success' 
            ? (result.scrubResult && result.scrubResult.spans.length > 0 ? 'scrubbed' : 'parsed')
            : 'failed' as AttachmentStatus
        };

        // If there are redactions, show preview
        if (result.scrubResult && result.scrubResult.spans.length > 0) {
          setCurrentScrubberAttachmentId(attachment.id);
          // The hook will handle showing the preview
        }

        newAttachments.push(updatedAttachment);
      } catch (error) {
        console.error('Failed to process attachment:', error);
        newAttachments.push({
          ...attachment,
          status: 'failed' as AttachmentStatus
        });
      }
    }

    setIsExtracting(false);
    setAttachments(prev => [...prev, ...newAttachments]);

    // Clear the input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmSend = () => {
    const scrubbedText = confirmSend();
    if (!scrubbedText || !currentProject) return;

    // Send the scrubbed message
    setInputValue(scrubbedText);
    // Trigger the actual send
    const fakeEvent = new Event('submit') as any;
    fakeEvent.preventDefault = () => {};
    handleSubmit(fakeEvent);
  };

  const removeAttachment = (attachmentId: string) => {
    // If this attachment generated the current scrubber result, clear the preview completely
    if (currentScrubberAttachmentId === attachmentId) {
      clearScrubberResult();
      setCurrentScrubberAttachmentId(null);
    }
    
    setAttachments(prev => prev.filter(att => att.id !== attachmentId));
  };

  const handleEditMessage = () => {
    // Put the original text back in the input for editing
    if (originalText) {
      setInputValue(originalText);
    }
    // Close the preview but keep the scrubber result for reopening
    cancelSend();
  };

  const handleReopenPreview = () => {
    console.log('🧹 handleReopenPreview called', {
      hasScrubberResult: !!scrubberResult,
      hasOriginalText: !!originalText,
      currentInput: inputValue.trim()
    });
    
    if (scrubberResult && originalText) {
      console.log('🔄 Reopening existing preview');
      reopenPreview();
    } else if (inputValue.trim()) {
      console.log('🔄 Scrubbing new input to show preview');
      // If no existing result, scrub the current input
      handleScrubDraft();
    } else {
      console.log('❌ Cannot open preview - no text to scrub');
    }
  };

  const handleScrubDraft = async () => {
    if (!inputValue.trim() || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('Scrubbing message...');
    
    try {
      // Use the hook's scrubText function which handles the preview modal
      const result = await scrubText(inputValue.trim());
      
      if (!result) {
        setErrorMessage('Failed to scrub message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      // Always show the preview modal when scrub button is clicked
      if (result.spans.length > 0) {
        setErrorMessage(`Found ${result.spans.length} sensitive items to redact`);
        setTimeout(() => setErrorMessage(''), 3000);
      } else {
        // No sensitive information found, but still show preview to allow user to confirm
        setErrorMessage('No sensitive information found, but you can still review the message.');
        setTimeout(() => setErrorMessage(''), 3000);
        
        // Force show preview even if no redactions found
        // We need to manually trigger the preview since the hook only shows it for redactions
        setTimeout(() => {
          if (scrubberResult && originalText === inputValue.trim()) {
            reopenPreview();
          }
        }, 100);
      }
      
    } catch (error) {
      setErrorMessage('Failed to scrub message for privacy protection.');
      setTimeout(() => setErrorMessage(''), 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!inputValue.trim() && attachments.length === 0) return;
    if (!currentProject) return;
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);

      // Check if API keys are configured
      const provider = currentProject.chat_provider as ModelProvider;
      if (!provider) {
        setErrorMessage('Please configure a chat provider in project settings.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      if (!isConfigured(provider)) {
        setErrorMessage(`Please configure API keys for ${provider} in the settings above.`);
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      let messageContent = inputValue.trim();
      
      // Add attachment info to message if any
      if (attachments.length > 0) {
        const attachmentInfo = attachments.map(att => 
          `[Attached: ${att.name}${att.extractResult ? ` (${att.extractResult.extractedChars} chars extracted)` : ''}]`
        ).join('\n');
        messageContent = `${messageContent}\n\n${attachmentInfo}`;
      }

      // Get RAG context if enabled
      let ragContextText = '';
      if (currentProject.rag_enabled && documents.length > 0) {
        const ragService = new RAGService();
        // For now, just use document names as context
        ragContextText = `Available documents: ${documents.map(doc => doc.filename).join(', ')}`;
        setRagContext(ragContextText);
      }

      // Create user message
      const userMessage = {
        id: crypto.randomUUID(),
        role: 'user' as const,
        content: messageContent,
        thread_id: currentThread!.id,
        include_in_context: true,
        created_at: Date.now(),
        attachments: attachments.map(att => ({
          id: att.id,
          name: att.name,
          size: att.size,
          type: att.type,
          status: att.status,
          extractResult: att.extractResult,
          scrubResult: att.scrubResult
        }))
      };

      // Add user message
      console.log('📤 Adding user message:', userMessage);
      await addMessage(userMessage);

      // Get AI response
      const apiKey = getApiKey(provider);
      const chatClient = ModelFactoryV2.createClient(provider, apiKey);

      const chatMessages = [
        ...(currentProject.system_prompt ? [{
          role: 'system' as const,
          content: currentProject.system_prompt
        }] : []),
        ...(ragContextText ? [{
          role: 'system' as const,
          content: `Context from project documents:\n${ragContextText}`
        }] : []),
        {
          role: 'user' as const,
          content: messageContent
        }
      ];

      const aiMessage: any = {
        id: crypto.randomUUID(),
        role: 'assistant' as const,
        content: await chatClient.sendMessage(chatMessages, apiKey, {
          model: currentProject.chat_model || 'gpt-3.5-turbo',
          temperature: currentProject.chat_temperature || 0.7
        }),
        thread_id: currentThread!.id,
        include_in_context: true,
        created_at: Date.now()
      };
      console.log('🤖 Adding AI message:', aiMessage);
      await addMessage(aiMessage);
    } catch (error) {
      console.error('Failed to send message:', error);
      setErrorMessage('Failed to send message. Please try again.');
      setTimeout(() => setErrorMessage(''), 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e as any);
    }
  };

  if (!currentProject) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-700 mb-2">No Project Selected</h2>
          <p className="text-gray-500">Select a project to start chatting</p>
          <button 
            onClick={() => setTestCounter(prev => prev + 1)}
            className="mt-4 px-4 py-2 bg-blue-500 text-white rounded"
          >
            Test React Re-render (Counter: {testCounter})
          </button>
        </div>
      </div>
    );
  }

  if (!currentThread) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-700 mb-2">No Thread Selected</h2>
          <p className="text-gray-500">Select or create a thread to start chatting</p>
        </div>
      </div>
    );
  }

  const hasRAGContext = ragContext.length > 0;

  return (
    <div className="flex-1 flex flex-col bg-white">
      {/* Header */}
      <div className="border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{currentProject.name}</h2>
            <p className="text-sm text-gray-500">{currentThread.name}</p>
          </div>
          <div className="flex items-center gap-4">
            {hasRAGContext && (
              <div className="flex items-center gap-2 text-sm text-green-600">
                <span>🔍</span>
                <span>RAG Context</span>
              </div>
            )}
            <div className="text-sm text-gray-500">
              {getProviderDisplayName(currentProject.chat_provider as ModelProvider)} • {currentProject.chat_model}
            </div>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {messages.length === 0 ? (
          <div className="text-center text-gray-500 mt-8">
            <p>No messages yet. Start a conversation!</p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message: any) => {
              console.log('🎨 Rendering message:', {
                id: message.id,
                role: message.role,
                content: message.content,
                contentLength: message.content?.length || 0,
                roleContent: message.role?.content,
                fullMessage: message
              });
              return (
                <div key={message.id} className={`flex ${message.role?.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-2xl ${message.role?.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-900 border border-gray-200'} rounded-lg px-4 py-3 shadow-sm`}>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed">{message.role?.content || message.content}</div>
                    <div className={`text-xs mt-2 ${message.role?.role === 'user' ? 'text-blue-100' : 'text-gray-500'}`}>
                      {formatTime(message.created_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="border-t border-gray-200 px-6 py-4">
        {/* Error Message */}
        {errorMessage && (
          <div className="mb-3 bg-red-50 border border-red-200 rounded-lg p-3">
            <div className="flex items-center gap-2">
              <span className="text-red-600">⚠️</span>
              <div className="text-sm text-red-800">{errorMessage}</div>
            </div>
          </div>
        )}

        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <div
                key={attachment.id}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                  attachment.status === 'scrubbed' ? 'bg-green-100 text-green-800' :
                  attachment.status === 'parsed' ? 'bg-blue-100 text-blue-800' :
                  attachment.status === 'failed' ? 'bg-red-100 text-red-800' :
                  'bg-gray-100 text-gray-800'
                }`}
              >
                <span>📎</span>
                <span className="truncate max-w-xs">{attachment.name}</span>
                <span className="text-gray-500">({formatFileSize(attachment.size)})</span>
                <span className="text-xs">
                  {attachment.status === 'scrubbed' && attachment.extractResult ? 
                    `${attachment.extractResult.extractedChars} chars scrubbed` : 
                    attachment.status === 'parsed' && attachment.extractResult ?
                    `${attachment.extractResult.extractedChars} chars` :
                    attachment.status
                  }
                </span>
                <button
                  onClick={() => removeAttachment(attachment.id)}
                  className="text-red-500 hover:text-red-700"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex gap-3">
          <div className="flex-1 relative">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type your message..."
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows={1}
              disabled={isSubmitting}
            />
          </div>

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
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              disabled={isSubmitting || isExtracting}
              title="Attach files"
            >
              📎
            </button>
            <button
              type="button"
              onClick={handleReopenPreview}
              disabled={isSubmitting || isExtracting}
              className="px-4 py-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Scrub message for privacy (click to review or re-scrub)"
            >
              🧹
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isExtracting || (!inputValue.trim() && attachments.length === 0)}
              className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isSubmitting ? 'Sending...' : isExtracting ? 'Processing...' : 'Send'}
            </button>
          </div>
        </form>
      </div>
      
      {/* Privacy Preview Modal */}
      <PrivacyPreviewModal 
        isOpen={showPreview}
        originalText={originalText}
        scrubberResult={scrubberResult}
        onConfirm={handleConfirmSend}
        onCancel={cancelSend}
        onEdit={handleEditMessage}
      />
    </div>
  );
};
