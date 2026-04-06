// Attachment types for Zed v1 MVP

export type AttachmentStatus = 'pending' | 'parsed' | 'failed' | 'scrubbed' | 'not_scrubbed';
export type AttachmentCategory = 'text' | 'data' | 'code' | 'config' | 'markup' | 'document' | 'image' | 'audio' | 'unsupported';
export type AttachmentPreviewState = 'text' | 'image' | 'audio' | 'document_fallback' | 'metadata';
export type AttachmentExtractionState = 'full' | 'partial' | 'none';

/**
 * Attachment storage settings
 */
export interface AttachmentSettings {
  persistExtractedText: boolean;
  persistSanitizedText: boolean;
  maxCacheSize: number; // Maximum number of cached attachments
  cacheExpiryDays: number; // Days to keep cached content
}

export interface Attachment {
  id: string;
  name: string;
  size: number; // in bytes
  type: string; // MIME type
  status: AttachmentStatus;
  category?: AttachmentCategory;
  extension?: string;
  text_extractable?: boolean;
  preview_state?: AttachmentPreviewState;
  extraction_state?: AttachmentExtractionState;
  preview_url?: string;
  fallback_reason?: string;
  file?: File; // Original file object (kept for processing)
  extractResult?: AttachmentExtractResult; // Extraction result
  scrubResult?: string; // Scrubbed text content
}

export interface StoredMessageAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  status: AttachmentStatus;
  category?: AttachmentCategory;
  extension?: string;
  text_extractable?: boolean;
  preview_state?: AttachmentPreviewState;
  extraction_state?: AttachmentExtractionState;
  preview_url?: string;
  fallback_reason?: string;
  extracted_chars?: number;
  error?: string;
}

// Result of file extraction (cached)
export interface AttachmentExtractResult {
  id: string;
  status: 'success' | 'partial' | 'fail';
  originalText?: string;
  extractedChars: number;
  error?: string;
  metadata: {
    extractionTime: number;
    lineCount?: number;
  };
}

// Scrubbing report with tier counts and per-attachment breakdown
export interface ScrubReport {
  id: string;
  totalTiers: {
    tier1: number; // Safe (no scrubbing needed)
    tier2: number; // Light scrubbing
    tier3: number; // Heavy scrubbing
    tier4: number; // Critical scrubbing
  };
  perAttachment: Array<{
    attachmentId: string;
    filename: string;
    tiers: {
      tier1: number;
      tier2: number; 
      tier3: number;
      tier4: number;
    };
    scrubbedPatterns: string[];
  }>;
  promptScrubbing: {
    attachmentId: string;
    filename: string;
    tiers: {
      tier1: number;
      tier2: number; 
      tier3: number;
      tier4: number;
    };
    scrubbedPatterns: string[];
  };
}

// Supported file types for Phase A
export const SUPPORTED_MIME_TYPES = {
  'text/plain': '.txt',
  'text/markdown': '.md',
  'text/csv': '.csv',
  'application/json': '.json',
  'text/log': '.log',
  'application/xml': '.xml',
  'text/xml': '.xml',
  'text/html': '.html',
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
} as const;

export const TEXT_LIKE_EXTENSIONS = [
  '.txt', '.md', '.csv', '.json', '.log', '.xml', '.html', '.htm',
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.py', '.rb', '.go', '.rs', '.java', '.kt', '.c', '.cpp', '.h', '.hpp', '.cs',
  '.php', '.swift', '.sh', '.bash', '.zsh', '.ps1', '.sql', '.css', '.scss', '.less', '.vue', '.svelte',
  '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf', '.env', '.gitignore', '.editorconfig',
];

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export function isSupportedFileType(file: File): boolean {
  return Boolean(file?.name);
}

export function getFileExtension(mimeType: string): string {
  return SUPPORTED_MIME_TYPES[mimeType as keyof typeof SUPPORTED_MIME_TYPES] || '';
}

export function isTextExtractableFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return file.type.startsWith('text/') ||
         file.type === 'application/json' ||
         file.type === 'application/xml' ||
         TEXT_LIKE_EXTENSIONS.some(ext => lowerName.endsWith(ext));
}
