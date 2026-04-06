import {
  Attachment,
  AttachmentCategory,
  AttachmentExtractionState,
  AttachmentPreviewState,
  StoredMessageAttachment,
} from '../types/attachments';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'json', 'log', 'xml', 'html', 'htm',
]);

const CODE_EXTENSIONS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'c', 'cpp', 'h', 'hpp', 'cs',
  'php', 'swift', 'sh', 'bash', 'zsh', 'ps1', 'sql', 'css', 'scss', 'less', 'vue', 'svelte',
]);

const CONFIG_EXTENSIONS = new Set([
  'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'env', 'gitignore', 'editorconfig',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'webm', 'aac', 'flac']);
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'docx']);

const MESSAGE_PREFIX = '__XED_MESSAGE_V1__:';

export interface AttachmentDescriptor {
  category: AttachmentCategory;
  extension: string;
  textExtractable: boolean;
  previewState: AttachmentPreviewState;
  extractionState: AttachmentExtractionState;
  fallbackReason?: string;
}

export interface ParsedMessageContent {
  text: string;
  attachments: StoredMessageAttachment[];
}

function getNormalizedExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function inferCategory(extension: string, mimeType: string): AttachmentCategory {
  const lowerMime = mimeType.toLowerCase();

  if (IMAGE_EXTENSIONS.has(extension) || lowerMime.startsWith('image/')) {
    return 'image';
  }

  if (AUDIO_EXTENSIONS.has(extension) || lowerMime.startsWith('audio/')) {
    return 'audio';
  }

  if (DOCUMENT_EXTENSIONS.has(extension) || lowerMime === 'application/pdf' || lowerMime.includes('wordprocessingml')) {
    return 'document';
  }

  if (TEXT_EXTENSIONS.has(extension)) {
    return extension === 'xml' || extension === 'html' || extension === 'htm' ? 'markup' : extension === 'csv' || extension === 'json' ? 'data' : 'text';
  }

  if (CODE_EXTENSIONS.has(extension)) {
    return 'code';
  }

  if (CONFIG_EXTENSIONS.has(extension)) {
    return 'config';
  }

  if (lowerMime === 'application/json' || lowerMime === 'text/csv') {
    return 'data';
  }

  if (lowerMime === 'application/xml' || lowerMime === 'text/xml' || lowerMime === 'text/html') {
    return 'markup';
  }

  if (lowerMime.startsWith('text/')) {
    return 'text';
  }

  return 'unsupported';
}

export function categorizeAttachment(name: string, mimeType: string): AttachmentDescriptor {
  const extension = getNormalizedExtension(name);
  const category = inferCategory(extension, mimeType);

  if (category === 'image') {
    return {
      category,
      extension,
      textExtractable: false,
      previewState: 'image',
      extractionState: 'none',
      fallbackReason: 'Images are previewed locally but are not included as model-readable content.',
    };
  }

  if (category === 'audio') {
    return {
      category,
      extension,
      textExtractable: false,
      previewState: 'audio',
      extractionState: 'none',
      fallbackReason: 'Audio files are attached locally but are not transcribed in this app.',
    };
  }

  if (category === 'document') {
    return {
      category,
      extension,
      textExtractable: true,
      previewState: 'document_fallback',
      extractionState: 'partial',
      fallbackReason: 'Document text extraction may be incomplete or noisy depending on file structure.',
    };
  }

  if (category === 'unsupported') {
    return {
      category,
      extension,
      textExtractable: false,
      previewState: 'metadata',
      extractionState: 'none',
      fallbackReason: 'This file type is stored as an attachment only.',
    };
  }

  return {
    category,
    extension,
    textExtractable: true,
    previewState: 'text',
    extractionState: 'full',
  };
}

export function createAttachmentFromFile(file: File): Attachment {
  const descriptor = categorizeAttachment(file.name, file.type || '');
  const previewUrl = descriptor.category === 'image' || descriptor.category === 'audio'
    ? URL.createObjectURL(file)
    : undefined;

  return {
    id: crypto.randomUUID(),
    name: file.name,
    size: file.size,
    type: file.type,
    status: 'pending',
    file,
    category: descriptor.category,
    extension: descriptor.extension,
    text_extractable: descriptor.textExtractable,
    preview_state: descriptor.previewState,
    extraction_state: descriptor.extractionState,
    preview_url: previewUrl,
    fallback_reason: descriptor.fallbackReason,
  };
}

export function buildAttachmentAcceptAttribute(): string {
  return '';
}

export function getAttachmentTypeLabel(attachment: Pick<Attachment, 'category' | 'extension'>): string {
  if (attachment.category === 'code' || attachment.category === 'config') {
    return attachment.extension ? attachment.extension.toUpperCase() : attachment.category;
  }

  switch (attachment.category) {
    case 'text':
      return 'Text';
    case 'data':
      return 'Data';
    case 'markup':
      return 'Markup';
    case 'document':
      return 'Document';
    case 'image':
      return 'Image';
    case 'audio':
      return 'Audio';
    default:
      return 'File';
  }
}

export async function extractTextLikeFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const decoded = new TextDecoder('utf-8').decode(buffer);
  const normalized = decoded.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.trim()) {
    throw new Error(`File is empty: ${file.name}`);
  }
  if (normalized.length > 10_000_000) {
    throw new Error(`File too large for processing: ${file.name} (${normalized.length} characters)`);
  }
  return normalized;
}

export function toStoredMessageAttachment(attachment: Attachment): StoredMessageAttachment {
  return {
    id: attachment.id,
    name: attachment.name,
    size: attachment.size,
    type: attachment.type,
    status: attachment.status,
    category: attachment.category,
    extension: attachment.extension,
    text_extractable: attachment.text_extractable,
    preview_state: attachment.preview_state,
    extraction_state: attachment.extraction_state,
    preview_url: attachment.preview_url,
    fallback_reason: attachment.fallback_reason,
    extracted_chars: attachment.extractResult?.extractedChars,
    error: attachment.extractResult?.error,
  };
}

export function serializeMessageContent(text: string, attachments: StoredMessageAttachment[]): string {
  if (attachments.length === 0) {
    return text;
  }

  return `${MESSAGE_PREFIX}${JSON.stringify({ text, attachments })}`;
}

export function parseMessageContent(content: string): ParsedMessageContent {
  if (!content.startsWith(MESSAGE_PREFIX)) {
    return { text: content, attachments: [] };
  }

  try {
    const parsed = JSON.parse(content.slice(MESSAGE_PREFIX.length));
    return {
      text: typeof parsed?.text === 'string' ? parsed.text : '',
      attachments: Array.isArray(parsed?.attachments) ? parsed.attachments : [],
    };
  } catch {
    return { text: content, attachments: [] };
  }
}

export function getAttachmentContextText(attachment: Attachment): string | null {
  if (!attachment.text_extractable) {
    return null;
  }

  if (attachment.scrubResult?.trim()) {
    return attachment.scrubResult;
  }

  if ((attachment.extractResult?.status === 'success' || attachment.extractResult?.status === 'partial') && attachment.extractResult.originalText?.trim()) {
    return attachment.extractResult.originalText;
  }

  return null;
}

export function buildContextAttachmentBlocks(attachments: Attachment[]): string[] {
  return attachments
    .map(attachment => {
      const text = getAttachmentContextText(attachment);
      if (!text) {
        return null;
      }

      return `Attachment: ${attachment.name}\n${text}`;
    })
    .filter((value): value is string => Boolean(value));
}

export function buildAttachmentOnlyNotice(attachments: Attachment[]): string | null {
  const names = attachments
    .filter(attachment => {
      if (!attachment.text_extractable) {
        return true;
      }

      return !getAttachmentContextText(attachment);
    })
    .map(attachment => attachment.name);

  if (names.length === 0) {
    return null;
  }

  return `Attached files not included in model-readable context: ${names.join(', ')}. Do not assume their contents are available; ask the user to describe them if needed.`;
}

export function releaseAttachmentPreview(attachment: Pick<Attachment, 'preview_url'>): void {
  if (attachment.preview_url?.startsWith('blob:')) {
    URL.revokeObjectURL(attachment.preview_url);
  }
}
