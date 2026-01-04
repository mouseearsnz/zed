import React, { useState, useRef, useEffect } from 'react';
import { useChatContext } from '../contexts/ChatContext';
import { useApiKeys } from '../hooks/useApiKeys';
import { usePrivacyScrubber } from '../hooks/usePrivacyScrubber';
import { ModelProvider } from '../types';
import { OpenAIClientReal } from '../services/model-clients/openai-client-real';
import { PrivacyPreviewModal } from './privacy/PrivacyPreviewModal';
import { MessageContextButton } from './privacy/MessageContextButton';
import { ScrubberResult } from '../privacy/types';

export const ChatAreaV2: React.FC = () => {
  const { currentChat, addMessage, createNewChat, selectChat } = useChatContext();
  const { isConfigured, getApiKey } = useApiKeys();
  const {
    isScrubbing,
    scrubberResult,
    showPreview,
    originalText,
    error: scrubberError,
    scrubText,
    confirmSend,
    cancelSend,
    editMessage
  } = usePrivacyScrubber();

  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentChat?.messages]);

  // Auto-create new chat if none exists
  useEffect(() => {
    if (!currentChat) {
      const newChat = createNewChat('openai', 'gpt-3.5-turbo');
      selectChat(newChat.id);
    }
  }, [currentChat, createNewChat, selectChat]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!inputValue.trim() || !currentChat || isSubmitting || isScrubbing) {
      return;
    }

    // Check if OpenAI is configured (only OpenAI supported for now)
    if (currentChat.modelProvider !== 'openai' || !isConfigured('openai')) {
      setErrorMessage('OpenAI API key is not configured. Please configure it in settings.');
      setTimeout(() => setErrorMessage(''), 5000);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    
    try {
      // Step 1: Scrub the user input
      const result = await scrubText(inputValue.trim());
      
      if (!result) {
        // Scrubbing failed
        setErrorMessage(scrubberError || 'Failed to process message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      // Step 2: If preview is enabled and there are redactions, show preview modal
      if (showPreview && result.spans.length > 0) {
        setIsSubmitting(false);
        return; // Wait for user confirmation in the preview modal
      }

      // Step 3: Proceed with sending the sanitized message
      console.log('=== SEND MESSAGE (NO PREVIEW) ===');
      console.log('Original text:', result.original);
      console.log('Sanitized text:', result.sanitised);
      console.log('Redactions:', result.spans);
      console.log('Number of redactions:', result.spans.length);
      console.log('==================================');
      
      await sendSanitizedMessage(result);
      
    } catch (error) {
      console.error('Failed to send message:', error);
      setErrorMessage('Failed to send message. Please try again.');
      setTimeout(() => setErrorMessage(''), 5000);
      setIsSubmitting(false);
    }
  };

  const sendSanitizedMessage = async (scrubberResult: ScrubberResult) => {
    if (!currentChat) return;

    try {
      // Add user message with sanitized content (for local display and API consistency)
      await addMessage(currentChat.id, {
        role: 'user',
        content: scrubberResult.sanitised,
        modelProvider: currentChat.modelProvider,
        modelName: currentChat.modelName,
        // Privacy metadata
        originalContent: scrubberResult.original,
        hasRedactions: scrubberResult.spans.length > 0,
        redactionSpans: scrubberResult.spans.length > 0 ? scrubberResult.spans : undefined
      });

      const sanitizedMessage = scrubberResult.sanitised;
      setInputValue('');

      // Get API key and create client
      const apiKey = getApiKey('openai');
      const client = new OpenAIClientReal(apiKey);

      // Add loading message
      await addMessage(currentChat.id, {
        role: 'assistant',
        content: '...',
        modelProvider: currentChat.modelProvider,
        modelName: currentChat.modelName,
      });

      try {
        // Call real OpenAI API with message history (already sanitized)
        const messageHistory = currentChat.messages.map(msg => ({
          role: msg.role,
          content: msg.content
        })).concat([{ role: 'user', content: sanitizedMessage }]);

        const response = await client.sendMessage(
          messageHistory,
          apiKey,
          { model: currentChat.modelName }
        );

        // Update loading message with actual response
        await addMessage(currentChat.id, {
          role: 'assistant',
          content: response,
          modelProvider: currentChat.modelProvider,
          modelName: currentChat.modelName,
        });
      } catch (error) {
        // Replace loading message with error
        await addMessage(currentChat.id, {
          role: 'assistant',
          content: `Error: ${error instanceof Error ? error.message : 'Unknown error occurred'}`,
          modelProvider: currentChat.modelProvider,
          modelName: currentChat.modelName,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePreviewConfirm = async () => {
    if (!scrubberResult) return;
    
    // Log for development/testing
    console.log('=== SEND SANITIZED MESSAGE ===');
    console.log('Original text:', scrubberResult.original);
    console.log('Sanitized text:', scrubberResult.sanitised);
    console.log('Redactions:', scrubberResult.spans);
    console.log('Number of redactions:', scrubberResult.spans.length);
    console.log('================================');
    
    // Close the modal immediately for snappy UX
    confirmSend();
    setErrorMessage('');
    
    // Send the message in the background
    setIsSubmitting(true);
    await sendSanitizedMessage(scrubberResult);
    setIsSubmitting(false);
  };

  const handleScrubDraft = async () => {
    if (!inputValue.trim() || isSubmitting || isScrubbing || !isProviderConfigured) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('Scrubbing message...');
    
    try {
      // Step 1: Scrub the current draft
      const result = await scrubText(inputValue.trim());
      
      if (!result) {
        setErrorMessage('Failed to scrub message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      // Step 2: Replace the draft with scrubbed version
      setInputValue(result.sanitised);
      setErrorMessage('');
      
      // Show success message briefly
      setTimeout(() => {
        setErrorMessage('Message scrubbed successfully');
        setTimeout(() => setErrorMessage(''), 2000);
      }, 100);
      
    } catch (error) {
      console.error('Failed to scrub message:', error);
      setErrorMessage('Failed to scrub message. Please try again.');
      setTimeout(() => setErrorMessage(''), 5000);
    } finally {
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

  const isProviderConfigured = currentChat.modelProvider === 'openai' ? isConfigured('openai') : false;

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
            {!isProviderConfigured && (
              <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg max-w-md mx-auto">
                <div className="flex items-center space-x-2 text-amber-700">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 15.5c-.77.833.192 2.5 1.732 2.5z" />
                  </svg>
                  <span className="text-sm font-medium">
                    {getProviderDisplayName(currentChat.modelProvider)} API key not configured
                  </span>
                </div>
                <p className="text-sm text-amber-600 mt-1">
                  Configure your API key in settings to start chatting
                </p>
              </div>
            )}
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
                    <div className="text-slate-600 whitespace-pre-wrap">
                      {message.content === '...' && isSubmitting ? (
                        <div className="flex items-center space-x-2">
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div>
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                          <span className="text-slate-400 ml-2">Thinking...</span>
                        </div>
                      ) : (
                        message.content
                      )}
                    </div>
                  </div>
                  {/* Context button for scrubbed messages */}
                  <MessageContextButton message={message} />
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
          {/* Error Message */}
          {errorMessage && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-center space-x-2 text-red-700">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="text-sm">{errorMessage}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end space-x-3">
            <div className="flex-1">
              <textarea 
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  !isProviderConfigured 
                    ? `Configure ${getProviderDisplayName(currentChat.modelProvider)} API key to start chatting...`
                    : "Type your message here..."
                } 
                className={`w-full px-4 py-3 bg-white border rounded-lg text-slate-600 placeholder-slate-400 resize-none focus:outline-none focus:ring-2 focus:border-transparent ${
                  !isProviderConfigured 
                    ? 'border-amber-300 bg-amber-50' 
                    : 'border-gray-300 focus:ring-slate-400'
                }`}
                rows={3}
                disabled={isSubmitting || isScrubbing || !isProviderConfigured}
              />
            </div>
            <div className="flex items-end space-x-3">
              {/* Scrub Button */}
              <button
                type="button"
                onClick={handleScrubDraft}
                disabled={!inputValue.trim() || isSubmitting || !isProviderConfigured}
                className={`px-3 py-1 text-sm rounded-md transition-colors mr-2 ${
                  !isProviderConfigured
                    ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    : 'bg-blue-50 text-blue-600 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
                }`}
              >
                {isSubmitting || isScrubbing ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                )}
                <span>Scrub</span>
              </button>
              
              {/* Send Button */}
              <button 
                type="submit"
                disabled={!inputValue.trim() || isSubmitting || isScrubbing || !isProviderConfigured}
                className={`px-6 py-3 text-white rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                  !isProviderConfigured
                    ? 'bg-amber-500 hover:bg-amber-600 focus:ring-amber-400'
                    : 'bg-slate-600 hover:bg-slate-700 focus:ring-slate-400 disabled:bg-slate-400 disabled:cursor-not-allowed'
                }`}
              >
                {isSubmitting || isScrubbing ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : !isProviderConfigured ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                )}
              </button>
            </div>
          </form>
          
          {/* Input Status Bar */}
          <div className="flex items-center justify-between mt-2 text-xs text-slate-400">
            <div className="flex items-center space-x-4">
              <span>Press Enter to send, Shift+Enter for new line</span>
              <span>•</span>
              <span>{inputValue.length} / 4000 characters</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className={`w-2 h-2 rounded-full ${
                isSubmitting ? 'bg-yellow-500' : 
                isScrubbing ? 'bg-blue-500' :
                !isProviderConfigured ? 'bg-amber-500' : 'bg-green-500'
              }`}></div>
              <span>
                {isSubmitting ? 'Sending...' : 
                 isScrubbing ? 'Scrubbing...' :
                 !isProviderConfigured ? 'API Key Required' : 'Ready'}
              </span>
            </div>
          </div>
        </div>
      </div>
      
      {/* Privacy Preview Modal */}
      <PrivacyPreviewModal 
        isOpen={showPreview}
        originalText={originalText}
        scrubberResult={scrubberResult}
        onConfirm={handlePreviewConfirm}
        onCancel={cancelSend}
        onEdit={() => {
          // When editing, close the modal and restore the original text to input
          editMessage();
          setInputValue(originalText);
          setErrorMessage('');
          setIsSubmitting(false);
        }}
      />
    </div>
  );
};
