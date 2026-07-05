import React, { useState, useEffect, useRef } from 'react';
import { ModelProvider } from '../types';
import { useProjectStorageContext } from '../contexts/ProjectStorageContext';
import { useApiKeys } from '../hooks/useApiKeys';
import { usePrivacyScrubber } from '../hooks/usePrivacyScrubber';
import { Attachment, StoredMessageAttachment, MAX_FILE_SIZE } from '../types/attachments';
import { ExtractorRegistry } from '../services/ExtractorRegistry';
import { ModelFactoryV2 } from '../services/model-factory-v2';
import { AgenticRAGService } from '../services/AgenticRAGService';
import { ConversationMemoryService } from '../services/ConversationMemoryService';
import { isDefaultName, generateThreadTitle } from '../services/ThreadAutoNamer';
import { PrivacyPreviewModal } from './privacy/PrivacyPreviewModal';
import { RehydrateToggle } from './privacy/RehydrateToggle';
import { rehydrateText, hasRehydratablePlaceholders } from '../privacy/rehydrate';
import { VoiceInputButton } from './VoiceInputButton';
import { logger } from '../utils/logger';
import { isTauri, exportThreadCsv, exportProjectCsv } from '../services/tauri-backend';
import { useEntitlement } from '../contexts/EntitlementContext';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import {
  buildAttachmentAcceptAttribute,
  buildAttachmentOnlyNotice,
  buildContextAttachmentBlocks,
  createAttachmentFromFile,
  getAttachmentTypeLabel,
  parseMessageContent,
  releaseAttachmentPreview,
  serializeMessageContent,
  toStoredMessageAttachment,
} from '../utils/attachment-utils';

const formatTime = (timestamp: number) => {
  return new Date(timestamp).toLocaleTimeString();
};

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export const ProjectChatArea: React.FC = () => {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const renderCount = useRef(0);
  const extractorRegistryRef = useRef(new ExtractorRegistry());
  const lastScrubInputRef = useRef<string | null>(null);

  const { currentProject, currentThread, messages, addMessage, renameThread, documents } = useProjectStorageContext();
  const { isConfigured, getApiKey } = useApiKeys();
  const { isReadOnly, canUseModels } = useEntitlement();
  
  // Log render summaries when messages change
  useEffect(() => {
    renderCount.current += 1;
    logger.renderSummary('ProjectChatArea', messages.length, messages[messages.length - 1]?.id);
  }, [messages]);
  
  // Function to scroll to bottom of chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };
  
  // Scroll to bottom when messages change or when switching threads/projects
  useEffect(() => {
    scrollToBottom();
  }, [messages, currentThread]);
  
  // Also scroll on initial load
  useEffect(() => {
    scrollToBottom();
  }, []);

  const [inputValue, setInputValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [ragContext, setRagContext] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [transcriptReview, setTranscriptReview] = useState<string | null>(null);

  // Redaction maps (placeholder -> original value) keyed by message id, and which
  // messages the user has toggled to a rehydrated view. Local-only, in-memory state:
  // never persisted with the message, never sent anywhere, and cleared on reload.
  // See src/privacy/rehydrate.ts.
  const [redactionMapsByMessageId, setRedactionMapsByMessageId] = useState<Record<string, Record<string, string>>>({});
  const [rehydratedMessageIds, setRehydratedMessageIds] = useState<Set<string>>(new Set());

  const toggleRehydrated = (messageId: string) => {
    setRehydratedMessageIds(prev => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  };

  // Privacy scrubber hook
  const {
    showPreview,
    scrubberResult,
    originalText,
    autoScrubEnabled,
    scrubText,
    cancelSend,
    reopenPreview,
    clearScrubberResult,
    getSettings,
    setAutoScrubEnabled
  } = usePrivacyScrubber();

  const attachmentSettings = {
    enabled: true,
    maxFileSize: MAX_FILE_SIZE,
    accept: buildAttachmentAcceptAttribute()
  };

  useEffect(() => {
    return () => {
      attachments.forEach(attachment => releaseAttachmentPreview(attachment));
    };
  }, [attachments]);

  const mergeAttachmentUpdates = (currentAttachments: Attachment[], updatedAttachments: Attachment[]) => {
    const updatedMap = new Map(updatedAttachments.map(attachment => [attachment.id, attachment]));
    return currentAttachments.map(attachment => updatedMap.get(attachment.id) || attachment);
  };

  const ensureAttachmentsReady = async (attachmentList: Attachment[]): Promise<Attachment[]> => {
    const pendingAttachments = attachmentList.filter(attachment => !attachment.extractResult);

    if (pendingAttachments.length === 0) {
      return attachmentList;
    }

    setIsExtracting(true);

    try {
      const preparedAttachments = await Promise.all(pendingAttachments.map(async (attachment) => {
        try {
          const extractResult = await extractorRegistryRef.current.extract(attachment);
          return {
            ...attachment,
            status: attachment.text_extractable ? ((extractResult.status === 'success' || extractResult.status === 'partial') ? 'parsed' : 'failed') : 'parsed',
            extractResult,
          } satisfies Attachment;
        } catch (error) {
          return {
            ...attachment,
            status: attachment.text_extractable ? 'failed' : 'parsed',
            extractResult: {
              id: crypto.randomUUID(),
              status: attachment.category === 'document' ? 'partial' as const : 'fail' as const,
              error: error instanceof Error ? error.message : 'Unknown attachment error',
              extractedChars: 0,
              metadata: { extractionTime: 0 },
            },
          } satisfies Attachment;
        }
      }));

      setAttachments(prev => mergeAttachmentUpdates(prev, preparedAttachments));
      return mergeAttachmentUpdates(attachmentList, preparedAttachments);
    } finally {
      setIsExtracting(false);
    }
  };

  const clearComposerAttachments = (attachmentList: Attachment[]) => {
    attachmentList.forEach(attachment => releaseAttachmentPreview(attachment));
    setAttachments([]);
  };

  const renderAttachmentChip = (attachment: Attachment | StoredMessageAttachment, removable: boolean = false) => {
    const extractResult = 'extractResult' in attachment ? attachment.extractResult : undefined;
    const extractedChars = extractResult?.extractedChars ?? ('extracted_chars' in attachment ? attachment.extracted_chars : undefined);
    const extractionError = extractResult?.error ?? ('error' in attachment ? attachment.error : undefined);
    const statusLabel = attachment.text_extractable
      ? extractedChars
        ? `${extractedChars} chars extracted`
        : extractionError || 'Text extraction unavailable'
      : attachment.fallback_reason || 'Attachment only';

    return (
      <div key={attachment.id} className="max-w-xs rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
        {(attachment.preview_state === 'image' && attachment.preview_url) && (
          <img src={attachment.preview_url} alt={attachment.name} className="mb-2 h-24 w-full rounded object-cover" />
        )}
        {(attachment.preview_state === 'audio' && attachment.preview_url) && (
          <audio controls src={attachment.preview_url} className="mb-2 w-full" />
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-gray-800">{attachment.name}</div>
            <div className="mt-1 text-xs text-gray-500">
              {getAttachmentTypeLabel(attachment as Attachment)} · {formatFileSize(attachment.size)}
            </div>
          </div>
          {removable && (
            <button
              onClick={() => removeAttachment(attachment.id)}
              className="shrink-0 text-gray-500 hover:text-red-500"
            >
              ×
            </button>
          )}
        </div>
        <div className="mt-2 text-xs text-gray-600">
          {statusLabel}
        </div>
      </div>
    );
  };

  // Handle file selection
  const handleFileSelect = async (files: FileList) => {
    const newAttachments: Attachment[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      
      // Check file size
      if (file.size > attachmentSettings.maxFileSize) {
        setErrorMessage(`File ${file.name} is too large. Maximum size is ${formatFileSize(attachmentSettings.maxFileSize)}.`);
        setTimeout(() => setErrorMessage(''), 5000);
        continue;
      }

      const attachment = createAttachmentFromFile(file);
      
      console.log('📎 Created attachment:', {
        id: attachment.id,
        name: attachment.name,
        size: attachment.size,
        type: attachment.type,
        hasFile: !!attachment.file,
        fileName: attachment.file?.name
      });

      newAttachments.push(attachment);
    }

    if (newAttachments.length === 0) {
      return;
    }

    setAttachments(prev => [...prev, ...newAttachments]);
    void ensureAttachmentsReady(newAttachments);
  };

  // Handle privacy scrubber confirmation
  const handleConfirmSend = async () => {
    if (!scrubberResult || !currentProject) return;

    const scrubbedText = scrubberResult.sanitised;
    // Capture the redaction map before clearing scrubber state - this is the ONLY
    // place original values exist, and it stays local (see sendMessage below).
    const redactionMap = scrubberResult.redactionMap;
    console.log('🔒 Sending scrubbed text:', scrubbedText);

    // Clear scrubber state and input before sending
    clearScrubberResult();
    setInputValue('');

    // Send the scrubbed content directly — bypasses inputValue to avoid async state race
    await sendMessage(scrubbedText, redactionMap);
  };

  const removeAttachment = (attachmentId: string) => {
    setAttachments(prev => {
      const found = prev.find(att => att.id === attachmentId);
      if (found) {
        releaseAttachmentPreview(found);
      }
      return prev.filter(att => att.id !== attachmentId);
    });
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
    const currentSnapshot = `${inputValue.trim()}|${attachments.map(a => a.id).sort().join(',')}`;
    console.log('🔄 Reopening preview with current state:', {
      hasScrubberResult: !!scrubberResult,
      hasOriginalText: !!originalText,
      currentInput: inputValue.trim(),
      hasAttachments: attachments.length > 0,
      attachmentCount: attachments.length
    });

    if (scrubberResult && originalText && lastScrubInputRef.current === currentSnapshot) {
      console.log('🔄 Reopening existing preview (input unchanged since last scrub)');
      reopenPreview();
    } else if (inputValue.trim() || attachments.length > 0) {
      console.log('🔄 Scrubbing new input to show preview');
      // If no existing result, scrub the current input
      handleScrubDraft();
    } else {
      console.log('❌ Cannot open preview - no text to scrub');
    }
  };

  // Handle voice transcript ready
  const handleTranscriptReady = (transcript: string) => {
    console.log('🎤 Voice transcript ready:', transcript);
    setTranscriptReview(transcript);
  };

  // Insert transcript into composer after review
  const handleInsertTranscript = () => {
    if (transcriptReview) {
      setInputValue(prev => prev ? `${prev}\n${transcriptReview}` : transcriptReview);
      setTranscriptReview(null);
    }
  };

  // Scrub and send transcript directly
  const handleScrubAndSendTranscript = async () => {
    if (!transcriptReview) return;
    const text = transcriptReview;
    setTranscriptReview(null);
    // Pass text directly to avoid stale-closure read of inputValue
    await handleScrubDraft(text);
  };

  // Discard transcript
  const handleDiscardTranscript = () => {
    setTranscriptReview(null);
  };

  const handleScrubDraft = async (textOverride?: string) => {
    const textToUse = textOverride !== undefined ? textOverride : inputValue;
    console.log('🔍 handleScrubDraft called:', {
      hasText: !!textToUse.trim(),
      textLength: textToUse.trim().length,
      hasAttachments: attachments.length > 0,
      attachmentCount: attachments.length,
      isSubmitting,
      attachments: attachments.map(a => ({ id: a.id, name: a.name, size: a.size }))
    });

    if ((!textToUse.trim() && attachments.length === 0) || isSubmitting) {
      console.log('❌ Early return - no content or already submitting');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('Scrubbing message...');

    // Record what's being scrubbed so a later "Scrub" click can tell whether the
    // composer input has changed since, rather than blindly reopening a stale result.
    lastScrubInputRef.current = textOverride !== undefined
      ? null
      : `${textToUse.trim()}|${attachments.map(a => a.id).sort().join(',')}`;

    try {
      // Combine text and attachment content for scrubbing
      let contentToScrub = textToUse.trim();
      const preparedAttachments = await ensureAttachmentsReady(attachments);
      
      const attachmentContents = buildContextAttachmentBlocks(preparedAttachments);
      if (attachmentContents.length > 0) {
        contentToScrub = contentToScrub ? 
          `${contentToScrub}\n\n${attachmentContents.join('\n\n')}` : 
          attachmentContents.join('\n\n');
      }

      if (!contentToScrub.trim()) {
        setErrorMessage('These attachments are attached successfully, but they do not contain locally extractable text to scrub.');
        setTimeout(() => setErrorMessage(''), 5000);
        return;
      }
      
      console.log('📝 Content to scrub:', contentToScrub);
      
      // Use the hook's scrubText function which handles the preview modal
      const result = await scrubText(contentToScrub);
      
      console.log('✅ Scrub result:', result);
      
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

        // Force show preview even if no redactions found.
        // reopenPreview() reads state via a setState updater, so it always sees the
        // just-committed result from scrubText() above rather than a stale closure.
        reopenPreview();
      }
      
    } catch (error) {
      console.error('❌ Scrub error:', error);
      setErrorMessage('Failed to scrub message for privacy protection.');
      setTimeout(() => setErrorMessage(''), 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendMessage = async (messageContent: string, redactionMap?: Record<string, string>) => {
    if (!currentProject || !currentThread || (!messageContent.trim() && attachments.length === 0)) return;

    if (!canUseModels) {
      setErrorMessage('Model calls are disabled in read-only mode. Subscribe to continue.');
      setTimeout(() => setErrorMessage(''), 5000);
      return;
    }

    let finalMessageContent = messageContent.trim();

    setIsSubmitting(true);
    setErrorMessage('');

    try {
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

      const preparedAttachments = await ensureAttachmentsReady(attachments);
      const storedAttachments = preparedAttachments.map(att => toStoredMessageAttachment(att));
      const attachmentContextBlocks = buildContextAttachmentBlocks(preparedAttachments);
      const attachmentOnlyNotice = buildAttachmentOnlyNotice(preparedAttachments);

      if (preparedAttachments.length > 0) {
        const attachmentInfo = preparedAttachments.map(att => 
          `[Attached: ${att.name} - ${getAttachmentTypeLabel(att)}${att.text_extractable && att.extractResult?.extractedChars ? ` (${att.extractResult.extractedChars} chars extracted)` : ''}${!att.text_extractable ? ' (attachment only)' : ''}]`
        ).join('\n');
        finalMessageContent = finalMessageContent ? `${finalMessageContent}\n\n${attachmentInfo}` : attachmentInfo;
      }

      const storedUserContent = serializeMessageContent(messageContent.trim(), storedAttachments);

      // Get RAG context if enabled (uses Agentic RAG for query decomposition)
      let ragContextText = '';
      
      if (currentProject.rag_enabled && documents.length > 0) {
        console.log('[RAG] Generating agentic RAG context...');
        
        // AgenticRAGService handles query classification, decomposition,
        // multi-pass retrieval, deduplication, and token-budget packing.
        // It delegates to TauriRAGService (Rust) or RAGService (browser) internally.
        const ragContext = await AgenticRAGService.createRAGContext(
          finalMessageContent,
          isTauri() ? currentProject.id : documents,
          currentProject
        );
        
        ragContextText = ragContext.context;
        setRagContext(ragContextText);
        
        if (ragContext.unavailable) {
          console.warn('[RAG] RAG unavailable:', ragContext.unavailableReason);
        } else {
          console.log(`[RAG] Context generated: ${ragContext.results.length} sources, ${ragContextText.length} chars`);
        }
      }

      // Create user message
      const userMessage = {
        id: crypto.randomUUID(),
        role: 'user' as const,
        content: storedUserContent,
        thread_id: currentThread!.id,
        include_in_context: true,
        created_at: Date.now(),
        attachments: storedAttachments
      };

      // Add user message
      console.log('📤 Adding user message:', userMessage);
      const userMessageId = await addMessage(userMessage.role, userMessage.content, userMessage.include_in_context);

      // Associate the redaction map with the stored user message id so a later
      // Rehydrate toggle can restore original values locally. The map itself is
      // never persisted with the message and never leaves this component's state.
      if (redactionMap && Object.keys(redactionMap).length > 0) {
        setRedactionMapsByMessageId(prev => ({ ...prev, [userMessageId]: redactionMap }));
      }

      // Get AI response
      const apiKey = getApiKey(provider);
      const chatClient = ModelFactoryV2.createClient(provider, apiKey);

      // Prepare messages for AI
      const chatMessages = [
        ...(currentProject.system_prompt ? [{
          role: 'system' as const,
          content: currentProject.system_prompt
        }] : []),
        ...(ragContextText ? [{
          role: 'system' as const,
          content: `Context from project documents:\n${ragContextText}`
        }] : []),
        ...(attachmentContextBlocks.length > 0 ? [{
          role: 'system' as const,
          content: `Text extracted from user attachments:\n\n${attachmentContextBlocks.join('\n\n---\n\n')}`
        }] : []),
        ...(attachmentOnlyNotice ? [{
          role: 'system' as const,
          content: attachmentOnlyNotice
        }] : []),
        {
          role: 'user' as const,
          content: finalMessageContent || 'Attached files included below.'
        }
      ];

      console.log('💬 [RAG] Final chat messages structure:');
      console.log('💬 [RAG] System prompt present:', !!currentProject.system_prompt);
      console.log('💬 [RAG] RAG context present:', !!ragContextText);
      console.log('💬 [RAG] Total messages in array:', chatMessages.length);
      if (ragContextText) {
        console.log('💬 [RAG] RAG context being sent to AI:', ragContextText);
      }

      // Add AI response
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
      const aiMessageId = await addMessage(aiMessage.role, aiMessage.content, aiMessage.include_in_context);

      // The model may echo placeholders (e.g. "[EMAIL_1]") back in its reply, so the
      // same local-only redaction map is attached to the assistant message too. The
      // assistant response itself was generated from - and remains stored as - the
      // redacted text; only the on-screen display can be locally rehydrated.
      if (redactionMap && Object.keys(redactionMap).length > 0) {
        setRedactionMapsByMessageId(prev => ({ ...prev, [aiMessageId]: redactionMap }));
      }

      // Auto-name thread after the first assistant reply if it still has a default name
      if (currentThread && isDefaultName(currentThread.name) && messages.length === 0) {
        const provider = currentProject.chat_provider as ModelProvider;
        const apiKey = getApiKey(provider);
        generateThreadTitle(finalMessageContent, aiMessage.content, provider, apiKey, currentProject.chat_model)
          .then((title) => {
            if (title) {
              console.log('[AutoName] Renaming thread to:', title);
              renameThread(currentThread.id, title);
            }
          })
          .catch((err) => console.warn('[AutoName] Failed to generate thread title:', err));
      }

      // P3: Cross-session memory — index conversation summary after enough messages
      if (currentProject.rag_enabled && currentThread) {
        try {
          const memMessages = [
            ...(messages || []).map((m: any) => ({ role: m.role, content: parseMessageContent(m.content).text })),
            { role: 'user' as const, content: finalMessageContent },
            { role: 'assistant' as const, content: aiMessage.content },
          ];
          if (ConversationMemoryService.shouldIndex(memMessages)) {
            // Fire-and-forget: don't block the UI
            ConversationMemoryService.indexConversationMemory(
              currentProject.id,
              currentThread.id,
              memMessages,
            ).catch((err: any) => console.warn('[ConversationMemory] Indexing failed:', err));
          }
        } catch (memErr) {
          console.warn('[ConversationMemory] Error checking/indexing:', memErr);
        }
      }

      // Clear attachments and RAG context
      clearComposerAttachments(preparedAttachments);
      setRagContext('');
    } catch (error) {
      console.error('Failed to send message:', error);
      setErrorMessage('Failed to send message. Please try again.');
      setTimeout(() => setErrorMessage(''), 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Auto-scrub: scrubs the draft (text + attachments) the same way the manual
  // "Scrub" button does, then sends immediately unless Privacy Settings'
  // "preview before send" wants the user to review redactions first - in that
  // case scrubText() has already opened the existing preview modal, whose
  // Confirm button (handleConfirmSend) takes over from there.
  const runAutoScrubAndSend = async (content: string) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      let contentToScrub = content;
      const preparedAttachments = await ensureAttachmentsReady(attachments);
      const attachmentContents = buildContextAttachmentBlocks(preparedAttachments);
      if (attachmentContents.length > 0) {
        contentToScrub = contentToScrub
          ? `${contentToScrub}\n\n${attachmentContents.join('\n\n')}`
          : attachmentContents.join('\n\n');
      }

      if (!contentToScrub.trim()) {
        // Nothing for the scrubber to look at (e.g. attachment-only message with
        // no extractable text) - send as-is.
        setInputValue('');
        await sendMessage(content);
        return;
      }

      const result = await scrubText(contentToScrub);

      if (!result) {
        setErrorMessage('Failed to scrub message for privacy protection.');
        setTimeout(() => setErrorMessage(''), 5000);
        return;
      }

      if (getSettings().previewBeforeSend && result.spans.length > 0) {
        // scrubText() already opened the preview modal; let the user confirm from there.
        return;
      }

      const redactionMap = result.redactionMap;
      clearScrubberResult();
      setInputValue('');
      await sendMessage(result.sanitised, redactionMap);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() && attachments.length === 0) return;
    const content = inputValue.trim();

    if (!autoScrubEnabled) {
      setInputValue('');
      await sendMessage(content);
      return;
    }

    await runAutoScrubAndSend(content);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e as any);
    }
  };

  const handleExportThread = async () => {
    console.log('🔽 Export thread clicked', { currentThread, isTauri: isTauri() });
    
    if (!currentThread) {
      console.log('❌ No current thread');
      return;
    }
    
    if (!isTauri()) {
      console.log('❌ Not in Tauri environment');
      setErrorMessage('Export is only available in the desktop app.');
      setTimeout(() => setErrorMessage(''), 5000);
      return;
    }
    
    try {
      console.log('📤 Calling exportThreadCsv with ID:', currentThread.id);
      const csv = await exportThreadCsv(currentThread.id);
      console.log('✅ Got CSV data, length:', csv.length);
      
      // Use Tauri's save dialog
      const defaultFilename = `${currentThread.name.replace(/[^a-z0-9]/gi, '_')}_chat.csv`;
      const filePath = await save({
        defaultPath: defaultFilename,
        filters: [{
          name: 'CSV',
          extensions: ['csv']
        }]
      });
      
      if (filePath) {
        await writeTextFile(filePath, csv);
        console.log('✅ Export complete, saved to:', filePath);
      } else {
        console.log('❌ User cancelled save dialog');
      }
    } catch (error) {
      console.error('❌ Failed to export thread:', error);
      setErrorMessage(`Failed to export chat: ${error}`);
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  const handleExportProject = async () => {
    console.log('🔽 Export project clicked', { currentProject, isTauri: isTauri() });
    
    if (!currentProject) {
      console.log('❌ No current project');
      return;
    }
    
    if (!isTauri()) {
      console.log('❌ Not in Tauri environment');
      setErrorMessage('Export is only available in the desktop app.');
      setTimeout(() => setErrorMessage(''), 5000);
      return;
    }
    
    try {
      console.log('📤 Calling exportProjectCsv with ID:', currentProject.id);
      const csv = await exportProjectCsv(currentProject.id);
      console.log('✅ Got CSV data, length:', csv.length);
      
      // Use Tauri's save dialog
      const defaultFilename = `${currentProject.name.replace(/[^a-z0-9]/gi, '_')}_project.csv`;
      const filePath = await save({
        defaultPath: defaultFilename,
        filters: [{
          name: 'CSV',
          extensions: ['csv']
        }]
      });
      
      if (filePath) {
        await writeTextFile(filePath, csv);
        console.log('✅ Export complete, saved to:', filePath);
      } else {
        console.log('❌ User cancelled save dialog');
      }
    } catch (error) {
      console.error('❌ Failed to export project:', error);
      setErrorMessage(`Failed to export project: ${error}`);
      setTimeout(() => setErrorMessage(''), 5000);
    }
  };

  if (!currentProject || !currentThread) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="text-gray-500 mb-4">
            {currentProject ? 'Select or create a thread to start chatting' : 'Select or create a project to start chatting'}
          </div>
        </div>
      </div>
    );
  }

  const hasRAGContext = !!ragContext;

  return (
    <div className="flex-1 flex flex-col bg-white">
      {/* Chat Header */}
      <div className="border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{currentProject.name}</h2>
            <p className="text-sm text-gray-500">{currentThread.name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportThread}
              className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              title="Export this chat to CSV"
            >
              <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Export Chat
            </button>
            <button
              onClick={handleExportProject}
              className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              title="Export entire project to CSV"
            >
              <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Export Project
            </button>
            {hasRAGContext && (
              <div className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                RAG Active
              </div>
            )}
            {isSubmitting && (
              <div className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded-full">
                Sending...
              </div>
            )}
            {isExtracting && (
              <div className="px-2 py-1 bg-slate-100 text-slate-700 text-xs rounded-full">
                Processing attachments...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {messages.length === 0 ? (
          <div className="text-center text-gray-500 mt-8">
            <p>No messages yet. Start a conversation!</p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message: any) => {
              const parsedMessage = parseMessageContent(message.content);

              // Rehydration is assistant-only, local-only, and opt-in: the canonical
              // stored message content always stays redacted (parsedMessage.text).
              // We only ever compute a rehydrated string for display, and only when
              // the user has explicitly toggled it on for this message.
              const messageRedactionMap = redactionMapsByMessageId[message.id];
              const canRehydrate = message.role === 'assistant'
                && hasRehydratablePlaceholders(parsedMessage.text, messageRedactionMap);
              const isRehydrated = canRehydrate && rehydratedMessageIds.has(message.id);
              const displayText = isRehydrated
                ? rehydrateText(parsedMessage.text, messageRedactionMap)
                : parsedMessage.text;

              return (
                <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-2xl ${message.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-900 border border-gray-200'} rounded-lg px-4 py-3 shadow-sm`}>
                    {parsedMessage.text && (
                      <div className="whitespace-pre-wrap text-sm leading-relaxed">{displayText}</div>
                    )}
                    {parsedMessage.attachments.length > 0 && (
                      <div className={`${parsedMessage.text ? 'mt-3' : ''} flex flex-wrap gap-2`}>
                        {parsedMessage.attachments.map((attachment) => renderAttachmentChip(attachment))}
                      </div>
                    )}
                    {canRehydrate && (
                      <div className="mt-2">
                        <RehydrateToggle
                          isRehydrated={isRehydrated}
                          onToggle={() => toggleRehydrated(message.id)}
                        />
                      </div>
                    )}
                    <div className={`text-xs mt-2 ${message.role === 'user' ? 'text-blue-100' : 'text-gray-500'}`}>
                      {formatTime(message.created_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Read-only overlay banner when user cannot send messages */}
      {isReadOnly && (
        <div className="border-t border-amber-200 bg-amber-50 px-6 py-3 text-center">
          <span className="text-sm text-amber-800">
            🔒 Read-only mode — upgrade your subscription to send messages
          </span>
        </div>
      )}

      {/* Input Area */}
      <div className={`border-t border-gray-200 px-6 py-4 ${isReadOnly ? 'opacity-50 pointer-events-none' : ''}`}>
        {/* Error Message */}
        {errorMessage && (
          <div className="mb-3 bg-red-50 border border-red-200 rounded-lg p-3">
            <div className="flex items-center gap-2">
              <span className="text-red-600">⚠️</span>
              <div className="text-sm text-red-800">{errorMessage}</div>
            </div>
          </div>
        )}

        {/* RAG Context Display */}
        {hasRAGContext && (
          <div className="mb-3 bg-green-50 border border-green-200 rounded-lg p-3">
            <div className="text-sm text-green-800">
              <div className="font-medium mb-1">📚 RAG Context:</div>
              <div className="text-xs">{ragContext}</div>
            </div>
          </div>
        )}

        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {attachments.map(att => renderAttachmentChip(att, true))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex gap-3 items-start">
          {/* Scrub control + Auto-scrub toggle, to the left of the textbox */}
          <div className="flex flex-col items-stretch gap-2">
            <button
              type="button"
              onClick={handleReopenPreview}
              disabled={isSubmitting || (!inputValue.trim() && attachments.length === 0)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg shadow-sm hover:bg-slate-50 hover:border-slate-400 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-300 transition-colors"
              title="Scrub for sensitive information"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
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

          <div className="flex-1 relative">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={isReadOnly ? 'Upgrade to send messages...' : 'Type your message...'}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows={3}
              disabled={isSubmitting || isReadOnly}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.multiple = true;
                input.accept = attachmentSettings.accept;
                input.onchange = (e) => {
                  const files = (e.target as HTMLInputElement).files;
                  if (files) {
                    handleFileSelect(files);
                  }
                };
                input.click();
              }}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg shadow-sm hover:bg-slate-50 hover:border-slate-400 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-300 transition-colors"
              title="Attach files"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
              Attach
            </button>

            <VoiceInputButton
              onTranscriptReady={handleTranscriptReady}
              disabled={isSubmitting || isReadOnly}
            />

            <button
              type="submit"
              disabled={isSubmitting || (!inputValue.trim() && attachments.length === 0)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-slate-800 border border-slate-800 rounded-lg shadow-sm hover:bg-slate-700 hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-800 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Sending
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                  Send
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Privacy Preview Modal */}
      {showPreview && scrubberResult && (
        <PrivacyPreviewModal
          isOpen={showPreview}
          originalText={originalText || ''}
          scrubberResult={scrubberResult}
          onConfirm={handleConfirmSend}
          onCancel={cancelSend}
          onEdit={handleEditMessage}
        />
      )}

      {/* Transcript Review Modal */}
      {transcriptReview && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[9999]">
          <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full mx-4 overflow-hidden">
            {/* Header */}
            <div className="border-b border-gray-200 px-6 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">🎤 Voice Transcript</h2>
                  <p className="text-sm text-gray-600 mt-1">Review and edit your transcript before sending</p>
                </div>
                <button
                  onClick={handleDiscardTranscript}
                  className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="px-6 py-4">
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <div className="text-sm text-gray-800 whitespace-pre-wrap">
                  {transcriptReview}
                </div>
              </div>
              
              <div className="mt-4 bg-blue-50 border border-blue-200 rounded-lg p-3">
                <div className="flex items-start gap-2">
                  <svg className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div className="text-sm text-blue-800">
                    <p className="font-medium">Privacy tip:</p>
                    <p className="mt-1">Use <strong>Scrub & Send</strong> to automatically detect and remove sensitive information before sending.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-gray-200 px-6 py-4 bg-gray-50">
              <div className="flex items-center justify-between">
                <button
                  onClick={handleDiscardTranscript}
                  className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                >
                  Discard
                </button>
                
                <div className="flex gap-3">
                  <button
                    onClick={handleInsertTranscript}
                    className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                  >
                    Insert into Composer
                  </button>
                  <button
                    onClick={handleScrubAndSendTranscript}
                    className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                  >
                    Scrub & Send
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
