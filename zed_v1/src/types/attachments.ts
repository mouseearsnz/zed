// Attachment types for Zed v1 MVP

export type AttachmentStatus = 'pending' | 'parsed' | 'failed' | 'scrubbed' | 'not_scrubbed';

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
  file?: File; // Original file object (kept for processing)
  extractResult?: AttachmentExtractResult; // Extraction result
  scrubResult?: string; // Scrubbed text content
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
} as const;

export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export function isSupportedFileType(file: File): boolean {
  return Object.keys(SUPPORTED_MIME_TYPES).includes(file.type) || 
         Object.values(SUPPORTED_MIME_TYPES).some(ext => file.name.toLowerCase().endsWith(ext));
}

export function getFileExtension(mimeType: string): string {
  return SUPPORTED_MIME_TYPES[mimeType as keyof typeof SUPPORTED_MIME_TYPES] || '';
}
