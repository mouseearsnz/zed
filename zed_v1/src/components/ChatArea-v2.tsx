import React, { useState, useRef, useEffect } from 'react';
import { useChatContext } from '../contexts/ChatContext';
import { useApiKeys } from '../hooks/useApiKeys';
import { usePrivacyScrubber } from '../hooks/usePrivacyScrubber';
import { privacyScrubber } from '../privacy/scrubber';
import { ModelProvider } from '../types';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { PrivacyPreviewModal } from './privacy/PrivacyPreviewModal';
import { MessageContextButton } from './privacy/MessageContextButton';
import { ScrubberResult } from '../privacy/types';
import { Attachment, AttachmentStatus, isSupportedFileType, MAX_FILE_SIZE, AttachmentExtractResult } from '../types/attachments';
import { ExtractorRegistry } from '../services/ExtractorRegistry';
import { AttachmentStorage, AttachmentSettings } from '../storage/attachment-storage';
import { isDefaultName, generateThreadTitle } from '../services/ThreadAutoNamer';

export const ChatAreaV2: React.FC = () => {
  const { currentChat, addMessage, createNewChat, selectChat, updateChatTitle, isLoading, chats } = useChatContext();
  const { isConfigured, getApiKey } = useApiKeys();
  const {
    isScrubbing,
    scrubberResult,
    showPreview,
    originalText,
    error: scrubberError,
    autoScrubEnabled,
    scrubText,
    confirmSend,
    cancelSend,
    editMessage,
    reopenPreview,
    clearScrubberResult,
    setAutoScrubEnabled
  } = usePrivacyScrubber();

  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [attachmentSettings, setAttachmentSettings] = useState<AttachmentSettings | null>(null);
  const [currentScrubberAttachmentId, setCurrentScrubberAttachmentId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extractorRegistry = new ExtractorRegistry();

  // Load attachment settings on mount
  useEffect(() => {
    AttachmentStorage.getSettings().then(setAttachmentSettings);
  }, []);

  // Listen for privacy settings changes to re-scrub attachments
  useEffect(() => {
    const handlePrivacySettingsChange = async () => {
      console.log('🔄 Privacy settings changed, checking attachments for re-scrubbing');
      
      // Re-scrub all scrubbed attachments
      const attachmentsToReScrub = attachments.filter(att => 
        att.status === 'scrubbed' && att.extractResult?.originalText
      );
      
      if (attachmentsToReScrub.length > 0) {
        console.log(`🧹 Re-scrubbing ${attachmentsToReScrub.length} attachments with new settings`);
        
        for (const attachment of attachmentsToReScrub) {
          try {
            if (attachment.extractResult?.originalText) {
              const scrubResult = await privacyScrubber.scrub(attachment.extractResult.originalText);
              if (scrubResult) {
                const updatedAttachment = {
                  ...attachment,
                  scrubResult: scrubResult.sanitised,
                  status: scrubResult.spans.length > 0 ? 'scrubbed' as AttachmentStatus : 'parsed' as AttachmentStatus
                };
                
                setAttachments(prev => prev.map(a => 
                  a.id === attachment.id ? updatedAttachment : a
                ));
                
                console.log(`✅ Re-scrubbed attachment: ${attachment.name}`, {
                  redactionsFound: scrubResult.spans.length,
                  newStatus: updatedAttachment.status
                });
              }
            }
          } catch (error) {
            console.error(`❌ Failed to re-scrub attachment ${attachment.name}:`, error);
          }
        }
      }
    };

    window.addEventListener('privacy-settings-changed', handlePrivacySettingsChange);
    return () => window.removeEventListener('privacy-settings-changed', handlePrivacySettingsChange);
  }, [attachments, scrubText]);

  // Clear scrubber state, attachments, and tracking when chat changes
  useEffect(() => {
    clearScrubberResult();
    setAttachments([]);
    setCurrentScrubberAttachmentId(null);
    setInputValue('');
    setErrorMessage('');
  }, [currentChat?.id]);

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentChat?.messages]);

  // Auto-create new chat if none exists (only after loading is complete)
  useEffect(() => {
    if (!isLoading && !currentChat && chats.length === 0) {
      console.log('🆕 Creating new chat - no existing chats found');
      const newChat = createNewChat('openai', 'gpt-3.5-turbo');
      selectChat(newChat.id);
    } else if (!isLoading && !currentChat && chats.length > 0) {
      console.log('📂 Selecting most recent chat - existing chats found');
      // Select the most recent chat if no current chat is set
      const mostRecentChat = chats[0]; // Assuming chats are sorted by most recent
      selectChat(mostRecentChat.id);
    }
  }, [currentChat, isLoading, chats, createNewChat, selectChat]);

  const getProviderDisplayName = (provider: ModelProvider): string => {
    switch (provider) {
      case 'openai': return 'OpenAI';
      case 'anthropic': return 'Anthropic';
      case 'google': return 'Google';
      case 'deepseek': return 'DeepSeek';
      case 'openrouter': return 'OpenRouter';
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

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    console.log('=== FILE UPLOAD DETECTED ===');
    console.log('📁 Files selected:', files.length);
    
    const newAttachments: Attachment[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Check file size
      if (file.size > MAX_FILE_SIZE) {
        setErrorMessage(`File "${file.name}" is too large. Maximum size is 5MB.`);
        setTimeout(() => setErrorMessage(''), 5000);
        continue;
      }

      // Check file type
      if (!isSupportedFileType(file)) {
        setErrorMessage(`File "${file.name}" is not supported. Supported types: .txt, .md, .csv, .json, .log`);
        setTimeout(() => setErrorMessage(''), 5000);
        continue;
      }

      console.log('✅ File accepted:', {
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        fileIndex: i + 1
      });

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
      console.log('📎 Adding attachments to queue:', newAttachments.length);
      setAttachments(prev => [...prev, ...newAttachments]);
      
      // Clear any stale scrubber result — new attachments invalidate previous scrub
      clearScrubberResult();
      setCurrentScrubberAttachmentId(null);
      
      // Start extraction for new attachments
      extractAttachments(newAttachments);
    } else {
      console.log('⚠️ No valid attachments to process');
    }

    // Clear the input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const getRedactionCategories = (spans: any[]): Record<string, number> => {
    const categories: Record<string, number> = {};
    spans.forEach(span => {
      const type = span.type || 'UNKNOWN';
      categories[type] = (categories[type] || 0) + 1;
    });
    return categories;
  };

  const extractAttachments = async (attachmentList: Attachment[]) => {
    setIsExtracting(true);
    
    console.log('=== STARTING ATTACHMENT EXTRACTION ===');
    console.log('🔧 Extraction queue:', attachmentList.length, 'attachments');
    
    for (const attachment of attachmentList) {
      try {
        console.log('🔄 Extracting attachment:', {
          id: attachment.id,
          fileName: attachment.name,
          fileSize: attachment.size,
          mimeType: attachment.type,
          currentStatus: attachment.status
        });
        
        // Start extraction
        const extractResult = await extractorRegistry.extract(attachment);
        
        // Update attachment with extraction result
        const updatedAttachment = {
          ...attachment,
          status: ((extractResult.status === 'success' || extractResult.status === 'partial') ? 'parsed' : 'failed') as AttachmentStatus,
          extractResult
        };
        
        setAttachments(prev => prev.map(a => 
          a.id === attachment.id ? updatedAttachment : a
        ));
        
        console.log('✅ Extraction completed:', {
          fileName: attachment.name,
          status: extractResult.status,
          extractedChars: extractResult.extractedChars,
          lineCount: extractResult.metadata.lineCount
        });
        
        // Save extracted text if enabled
        if ((extractResult.status === 'success' || extractResult.status === 'partial') && attachmentSettings?.persistExtractedText) {
          await AttachmentStorage.saveExtractedText(attachment.id, extractResult);
        }

        // Auto-scrub after successful extraction
        if ((extractResult.status === 'success' || extractResult.status === 'partial') && extractResult.originalText) {
          console.log('🔒 Auto-scrubbing attachment:', attachment.name);
          const scrubResult = await scrubText(extractResult.originalText);
          if (scrubResult) {
            console.log('🧹 Auto-scrubbing results:', {
              fileName: attachment.name,
              characterCountBefore: extractResult.originalText.length,
              characterCountAfter: scrubResult.sanitised.length,
              redactionsDetected: scrubResult.spans.length,
              redactionCategories: getRedactionCategories(scrubResult.spans)
            });
            
            // Track which attachment this scrubber result came from
            setCurrentScrubberAttachmentId(attachment.id);
            
            // Always show preview for attachments, regardless of settings
            if (scrubResult.spans.length > 0) {
              console.log('📋 Opening preview for attachment with redactions');
              reopenPreview();
            }
            
            const scrubbedAttachment = {
              ...updatedAttachment,
              scrubResult: scrubResult.sanitised,
              status: 'scrubbed' as AttachmentStatus
            };
            
            setAttachments(prev => prev.map(a => 
              a.id === attachment.id ? scrubbedAttachment : a
            ));
          }
        }
      } catch (error) {
        console.error('❌ Extraction failed for attachment:', {
          fileName: attachment.name,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
        
        const failedAttachment = {
          ...attachment,
          status: 'failed' as AttachmentStatus,
          extractResult: {
            id: crypto.randomUUID(),
            status: 'fail' as const,
            error: error instanceof Error ? error.message : 'Unknown error',
            extractedChars: 0,
            metadata: { extractionTime: 0 }
          }
        };
        
        setAttachments(prev => prev.map(a => 
          a.id === attachment.id ? failedAttachment : a
        ));
      }
    }
    
    console.log('=== ATTACHMENT EXTRACTION COMPLETE ===');
    setIsExtracting(false);
  };

  const removeAttachment = (id: string) => {
    // If this attachment generated the current scrubber result, clear the preview completely
    if (currentScrubberAttachmentId === id) {
      console.log('🗑️ Clearing scrubber preview for removed attachment');
      clearScrubberResult();
      setCurrentScrubberAttachmentId(null);
    }
    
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

  // Scrubs text before send when Auto-scrub is on; otherwise passes it through
  // unchanged so Send only redacts what the user already scrubbed manually.
  const scrubForSend = async (text: string): Promise<ScrubberResult | null> => {
    if (!autoScrubEnabled) {
      return { original: text, sanitised: text, spans: [], redactionMap: {} };
    }
    return scrubText(text);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!inputValue.trim() || !currentChat || isSubmitting || isScrubbing || isExtracting) {
      return;
    }

    // Clear input immediately to provide instant feedback
    const messageToSend = inputValue.trim();
    setInputValue('');

    // Check if current provider is configured
    if (!isConfigured(currentChat.modelProvider)) {
      setErrorMessage('API key is not configured. Please configure it in settings.');
      setTimeout(() => setErrorMessage(''), 5000);
      setInputValue(messageToSend); // Restore input if there's an error
      return;
    }

    // TODO: Process attachments in Slice 2
    if (attachments.length > 0) {
      console.log('Attachments detected:', attachments);
      
      // Check if all attachments are extracted
      const failedAttachments = attachments.filter(a => a.status === 'failed');
      const pendingAttachments = attachments.filter(a => a.status === 'pending');
      
      if (pendingAttachments.length > 0) {
        setErrorMessage('Please wait for attachments to finish processing...');
        setTimeout(() => setErrorMessage(''), 3000);
        setIsSubmitting(false);
        return;
      }
      
      if (failedAttachments.length > 0) {
        setErrorMessage(`Some attachments failed to process: ${failedAttachments.map(a => a.name).join(', ')}`);
        setTimeout(() => setErrorMessage(''), 5000);
        // Don't return - allow sending with successful attachments
      }
      
      // Extract and scrub all attachments
      const attachmentResults = [];
      const scrubbedAttachmentTexts = [];
      
      console.log('=== PROCESSING ATTACHMENTS ===');
      console.log('📎 Total attachments detected:', attachments.length);
      
      for (const attachment of attachments) {
        if (attachment.status === 'parsed' && attachment.extractResult?.originalText) {
          console.log('🔄 Processing attachment:', {
            id: attachment.id,
            fileName: attachment.name,
            fileSize: attachment.size,
            mimeType: attachment.type,
            status: attachment.status
          });
          
          const result = await extractorRegistry.extractAndScrub(attachment, async (text) => {
            const scrubbed = await scrubText(text);
            return scrubbed ?? {
              original: text,
              sanitised: text,
              spans: [],
              redactionMap: {}
            };
          });
          attachmentResults.push(result);
          
          if (result.scrubResult?.sanitised) {
            scrubbedAttachmentTexts.push(result.scrubResult.sanitised);
          }
          
          // Update attachment status
          setAttachments(prev => prev.map((a: Attachment) => 
            a.id === attachment.id ? { 
              ...a, 
              extractResult: result.extractResult,
              scrubResult: result.scrubResult?.sanitised,
              status: 'scrubbed' 
            } : a
          ));
        }
      }
      
      console.log('✅ Attachment processing complete:', {
        totalAttachments: attachments.length,
        processedAttachments: attachmentResults.length,
        scrubbedTextsGenerated: scrubbedAttachmentTexts.length
      });
      
      // Combine user prompt with scrubbed attachment texts
      const extractedTexts = attachmentResults
        .filter(r => r.scrubResult?.sanitised)
        .map((r: { extractResult: AttachmentExtractResult; scrubResult: ScrubberResult | null }) => `\n\n--- Attachment: ${attachments.find((a: Attachment) => a.id === r.extractResult.id)?.name} ---\n${r.scrubResult?.sanitised}`)
        .join('');
      
      const combinedMessage = messageToSend + extractedTexts;
      
      console.log('📝 Combined message created:', {
        userPromptLength: messageToSend.length,
        attachmentTextsLength: extractedTexts.length,
        combinedMessageLength: combinedMessage.length
      });
      
      // Process combined message through scrubber (skipped when Auto-scrub is off)
      console.log('🔒 Scrubbing combined message (user prompt + attachments)');
      const result = await scrubForSend(combinedMessage);

      if (!result) {
        console.log('❌ Combined message scrubbing failed');
        setErrorMessage(scrubberError || 'Failed to process message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      console.log('🧹 Final scrubbing results:', {
        characterCountBefore: combinedMessage.length,
        characterCountAfter: result.sanitised.length,
        redactionCategories: getRedactionCategories(result.spans)
      });
      
      // Continue with sending the scrubbed message
      await sendSanitizedMessage(result);
    } else {
      // No attachments, scrub the user input if Auto-scrub is enabled
      const result = await scrubForSend(messageToSend);

      if (!result) {
        console.log('❌ Message scrubbing failed');
        setErrorMessage(scrubberError || 'Failed to process message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setInputValue(messageToSend); // Restore input if there's an error
        setIsSubmitting(false);
        return;
      }
      
      await sendSanitizedMessage(result);
    }
    
    setIsSubmitting(false);
  };

  const sendSanitizedMessage = async (scrubberResult: ScrubberResult) => {
    if (!currentChat) return;
    
    try {
      const client = ModelFactoryV2.createClient(
        currentChat.modelProvider,
        getApiKey(currentChat.modelProvider)
      );
      
      // Add user message
      addMessage(currentChat.id, {
        role: 'user',
        content: scrubberResult.sanitised,
        modelProvider: currentChat.modelProvider,
        modelName: currentChat.modelName
      });
      
      // Get AI response
      const messages = [
        ...currentChat.messages,
        {
          role: 'user',
          content: scrubberResult.sanitised
        }
      ];
      
      const response = await client.sendMessage(messages, getApiKey(currentChat.modelProvider));
      
      // Add the AI response directly (no temporary message)
      addMessage(currentChat.id, {
        role: 'assistant',
        content: response,
        modelProvider: currentChat.modelProvider,
        modelName: currentChat.modelName
      });
      
      setErrorMessage('');
      // Clear attachment tracking since message was sent
      setCurrentScrubberAttachmentId(null);

      // Auto-name chat after the first assistant reply if it still has a default title
      if (currentChat && isDefaultName(currentChat.title) && currentChat.messages.length === 0) {
        const apiKey = getApiKey(currentChat.modelProvider);
        generateThreadTitle(scrubberResult.sanitised, response, currentChat.modelProvider, apiKey, currentChat.modelName)
          .then((title) => {
            if (title) {
              console.log('[AutoName] Renaming chat to:', title);
              updateChatTitle(currentChat.id, title);
            }
          })
          .catch((err) => console.warn('[AutoName] Failed to generate chat title:', err));
      }
    } catch (error) {
      console.error('Error sending message:', error);
      setErrorMessage('Failed to send message. Please try again.');
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  const handlePreviewConfirm = async () => {
    if (!scrubberResult) return;
    
    // Log for development/testing (never log original, unredacted text)
    console.log('=== SEND MESSAGE (WITH CUSTOM PHRASES) ===');
    console.log('Sanitized text:', scrubberResult.sanitised);
    console.log('Redactions:', scrubberResult.spans.length);
    console.log('==================================');
    
    await sendSanitizedMessage(scrubberResult);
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
    const hasText = !!inputValue.trim();
    const hasAttachments = attachments.length > 0;
    const scrubbedAttachments = attachments.filter(
      a => (a.status === 'scrubbed' || a.status === 'parsed') && a.extractResult?.originalText
    );
    const hasScrubbableAttachments = scrubbedAttachments.length > 0;

    console.log('🔍 handleScrubDraft called', {
      hasScrubberResult: !!scrubberResult,
      hasText,
      hasAttachments,
      hasScrubbableAttachments,
      isSubmitting,
      isScrubbing,
      isProviderConfigured,
      showPreview
    });

    if (isSubmitting || isScrubbing || !isProviderConfigured) {
      console.log('❌ Early return from handleScrubDraft - busy or not configured');
      return;
    }

    // Nothing to scrub
    if (!hasText && !hasScrubbableAttachments) {
      // If we have a previous result, allow reopening the preview
      if (scrubberResult) {
        console.log('🔄 Reopening preview with existing result');
        reopenPreview();
        return;
      }
      console.log('❌ Early return from handleScrubDraft - nothing to scrub');
      return;
    }

    // Build the full content to scrub (text + attachment content)
    let contentToScrub = inputValue.trim();

    if (hasScrubbableAttachments) {
      const attachmentTexts = scrubbedAttachments
        .map(a => `\n\n--- Attachment: ${a.name} ---\n${a.extractResult!.originalText}`)
        .join('');
      contentToScrub = contentToScrub + attachmentTexts;
    }

    // If we already have a scrubber result for exactly this content, reopen the preview
    if (scrubberResult && scrubberResult.original === contentToScrub) {
      console.log('🔄 Reopening preview for matching content');
      reopenPreview();
      return;
    }

    // Clear attachment tracking since we're doing a fresh scrub
    setCurrentScrubberAttachmentId(null);

    setIsSubmitting(true);
    setErrorMessage('Scrubbing message...');
    
    try {
      const result = await scrubText(contentToScrub);
      
      if (!result) {
        setErrorMessage('Failed to scrub message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        setIsSubmitting(false);
        return;
      }

      // Replace the text input with only the text portion of the scrubbed result
      // (strip attachment sections back out for display in the input box)
      if (hasText && hasScrubbableAttachments) {
        // The scrubbed text before the first attachment separator is the user prompt
        const separatorIdx = result.sanitised.indexOf('\n\n--- Attachment:');
        const scrubbedPrompt = separatorIdx >= 0 ? result.sanitised.substring(0, separatorIdx) : result.sanitised;
        setInputValue(scrubbedPrompt);
      } else if (hasText) {
        setInputValue(result.sanitised);
      }
      // If attachment-only, leave inputValue as-is (empty)

      // Update attachment scrub results too
      if (hasScrubbableAttachments) {
        for (const att of scrubbedAttachments) {
          const attHeader = `--- Attachment: ${att.name} ---\n`;
          const headerIdx = result.sanitised.indexOf(attHeader);
          if (headerIdx >= 0) {
            const startIdx = headerIdx + attHeader.length;
            const nextSep = result.sanitised.indexOf('\n\n--- Attachment:', startIdx);
            const scrubbedAttText = nextSep >= 0
              ? result.sanitised.substring(startIdx, nextSep)
              : result.sanitised.substring(startIdx);
            setAttachments(prev => prev.map(a =>
              a.id === att.id ? { ...a, scrubResult: scrubbedAttText, status: 'scrubbed' as AttachmentStatus } : a
            ));
          }
        }
      }

      setErrorMessage('');
      
      // Show success message briefly
      setTimeout(() => {
        setErrorMessage('Message scrubbed successfully');
        setTimeout(() => setErrorMessage(''), 2000);
      }, 100);
      
    } catch (error) {
      console.error('Error scrubbing draft:', error);
      setErrorMessage('Error scrubbing message. Please try again.');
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
            <h2 className="text-xl font-medium text-slate-600 mb-2">Welcome to Xed</h2>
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

  const isProviderConfigured = isConfigured(currentChat.modelProvider);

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
              <div key={message.id || index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-2xl ${message.role === 'user' ? 'order-2' : 'order-1'}`}>
                  <div className={`rounded-lg p-4 ${
                    message.role === 'user' 
                      ? 'bg-blue-600 text-white' 
                      : 'bg-gray-100 text-gray-900 border border-gray-200'
                  }`}>
                    <div className="whitespace-pre-wrap">
                      {message.content === '...' && isSubmitting ? (
                        <div className="flex items-center space-x-2">
                          <div className={`w-2 h-2 rounded-full animate-bounce ${message.role === 'user' ? 'bg-blue-200' : 'bg-slate-400'}`}></div>
                          <div className={`w-2 h-2 rounded-full animate-bounce ${message.role === 'user' ? 'bg-blue-200' : 'bg-slate-400'}`} style={{ animationDelay: '0.1s' }}></div>
                          <div className={`w-2 h-2 rounded-full animate-bounce ${message.role === 'user' ? 'bg-blue-200' : 'bg-slate-400'}`} style={{ animationDelay: '0.2s' }}></div>
                          <span className={message.role === 'user' ? 'text-blue-100 ml-2' : 'text-slate-400 ml-2'}>Thinking...</span>
                        </div>
                      ) : (
                        message.content
                      )}
                    </div>
                  </div>
                  {/* Context button for scrubbed messages */}
                  <MessageContextButton message={message} />
                  <p className={`text-xs mt-1 ${message.role === 'user' ? 'text-right text-blue-600' : 'text-left text-slate-400'}`}>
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

          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="mb-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium text-slate-600">Attachments</div>
                {isExtracting && (
                  <div className="flex items-center text-xs text-blue-600">
                    <div className="w-3 h-3 border border-blue-600 border-t-transparent rounded-full animate-spin mr-1"></div>
                    Processing...
                  </div>
                )}
              </div>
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
                      {attachment.status === 'parsed' && attachment.extractResult ? 
                        `${attachment.extractResult.extractedChars} chars` : 
                        attachment.status
                      }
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

          {/* Composer Container */}
          <form onSubmit={handleSubmit}>
            <div className="flex items-start gap-3">
              {/* Scrub control + Auto-scrub toggle, to the left of the textbox */}
              <div className="flex flex-col items-stretch gap-2">
                <button
                  type="button"
                  onClick={handleScrubDraft}
                  disabled={(!inputValue.trim() && !scrubberResult && !attachments.some(a => (a.status === 'scrubbed' || a.status === 'parsed') && a.extractResult?.originalText)) || isSubmitting || !isProviderConfigured}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 transition-colors ${
                    !isProviderConfigured
                      ? 'bg-white text-slate-400 cursor-not-allowed border border-slate-200'
                      : (inputValue.trim() || scrubberResult || attachments.some(a => (a.status === 'scrubbed' || a.status === 'parsed') && a.extractResult?.originalText)) && !isSubmitting && !isScrubbing
                        ? 'text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-700'
                        : 'bg-white text-slate-400 cursor-not-allowed border border-slate-200'
                  }`}
                  title="Scrub message for privacy"
                >
                  {isSubmitting || isScrubbing ? (
                    <div className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                  )}
                  Scrub
                </button>

                {/* Auto-scrub toggle */}
                <button
                  type="button"
                  onClick={() => setAutoScrubEnabled(!autoScrubEnabled)}
                  aria-pressed={autoScrubEnabled}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 ${
                    autoScrubEnabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50'
                  }`}
                  title={
                    autoScrubEnabled
                      ? 'Auto-scrub is on: Send will scrub the message automatically first'
                      : 'Auto-scrub is off: press Scrub manually before sending to redact this message'
                  }
                >
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${autoScrubEnabled ? 'bg-emerald-500' : 'bg-slate-300'}`}></span>
                  Auto-scrub: {autoScrubEnabled ? 'On' : 'Off'}
                </button>
              </div>

              {/* Main Composer Card */}
              <div className="relative flex-1 bg-white border border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-slate-400 focus-within:border-transparent">
              {/* Textarea with embedded send button */}
              <div className="relative">
                <textarea
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    !isProviderConfigured 
                      ? `Configure ${getProviderDisplayName(currentChat.modelProvider)} API key to start chatting...`
                      : "Type your message here..."
                  } 
                  className={`w-full px-4 py-3 bg-transparent border-0 rounded-lg text-slate-600 placeholder-slate-400 resize-none focus:outline-none ${
                    !isProviderConfigured 
                      ? 'bg-amber-50 text-amber-900' 
                      : ''
                  }`}
                  style={{
                    paddingRight: '4.5rem', // Space for larger send button
                    paddingBottom: '1.5rem', // Space for larger send button
                  }}
                  rows={3}
                  disabled={isSubmitting || isScrubbing || !isProviderConfigured}
                />
                
                {/* Embedded Send Button */}
                <button 
                  type="submit"
                  disabled={!inputValue.trim() || isSubmitting || isScrubbing || !isProviderConfigured}
                  className={`absolute bottom-2.5 right-2.5 p-2.5 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 ${
                    !isProviderConfigured
                      ? 'bg-amber-500 hover:bg-amber-600 focus:ring-amber-400 text-white shadow-sm'
                      : inputValue.trim() && !isSubmitting && !isScrubbing
                        ? 'bg-slate-800 hover:bg-slate-700 text-white focus:ring-slate-500 shadow-sm'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                  title="Send message"
                  aria-label="Send message"
                >
                  {isSubmitting || isScrubbing ? (
                    <div className="w-4.5 h-4.5 border-2 border-current border-t-transparent rounded-full animate-spin" style={{ width: '1.125rem', height: '1.125rem' }}></div>
                  ) : !isProviderConfigured ? (
                    <svg className="w-4.5 h-4.5" style={{ width: '1.125rem', height: '1.125rem' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                    </svg>
                  ) : (
                    <svg className="w-4.5 h-4.5" style={{ width: '1.125rem', height: '1.125rem' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  )}
                </button>
              </div>
              </div>
            </div>
          </form>

          {/* Secondary Actions Row */}
          <div className="flex items-center justify-between mt-3 text-xs text-slate-500">
            {/* Left: Attachment button */}
            <div className="flex items-center space-x-3">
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg shadow-sm hover:bg-slate-50 hover:border-slate-400 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 transition-colors"
                title="Attach files"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
                Attach
                {attachments.length > 0 && (
                  <span className="bg-slate-700 text-white px-1.5 py-0.5 rounded-full text-xs font-semibold ml-0.5 min-w-[1.25rem] text-center">
                    {attachments.length}
                  </span>
                )}
              </button>
            </div>

            {/* Right: Status and help */}
            <div className="flex items-center space-x-3">
              <span className="text-slate-400">Press Enter to send, Shift+Enter for new line</span>
              <div className="flex items-center space-x-2">
                <div className={`w-2 h-2 rounded-full ${
                  isSubmitting ? 'bg-yellow-500' : 
                  isScrubbing ? 'bg-blue-500' :
                  !isProviderConfigured ? 'bg-amber-500' : 'bg-green-500'
                }`}></div>
                <span className="text-slate-500">
                  {isSubmitting ? 'Sending...' : 
                   isScrubbing ? 'Scrubbing...' :
                   !isProviderConfigured ? 'API Key Required' : 'Ready'}
                </span>
              </div>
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
