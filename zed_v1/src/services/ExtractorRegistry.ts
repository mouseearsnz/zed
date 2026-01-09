import { FileExtractor } from '../extractors/FileExtractor';
import { TextExtractor } from '../extractors/TextExtractor';
import { MarkdownExtractor } from '../extractors/MarkdownExtractor';
import { CsvExtractor } from '../extractors/CsvExtractor';
import { JsonExtractor } from '../extractors/JsonExtractor';
import { LogExtractor } from '../extractors/LogExtractor';
import { Attachment, AttachmentExtractResult } from '../types/attachments';
import { ScrubberResult } from '../privacy/types';

export class ExtractorRegistry {
  private extractors: FileExtractor[] = [];
  private cache = new Map<string, AttachmentExtractResult>();

  constructor() {
    // Register all extractors
    this.extractors.push(new TextExtractor());
    this.extractors.push(new MarkdownExtractor());
    this.extractors.push(new CsvExtractor());
    this.extractors.push(new JsonExtractor());
    this.extractors.push(new LogExtractor());
  }

  async extract(attachment: Attachment): Promise<AttachmentExtractResult> {
    const startTime = Date.now();
    
    try {
      // Check cache first
      const cached = this.cache.get(attachment.id);
      if (cached) {
        return cached;
      }

      if (!attachment.file) {
        throw new Error('No file object available for extraction');
      }

      // Find appropriate extractor
      const extractor = this.extractors.find(e => e.supports(attachment.type));
      if (!extractor) {
        throw new Error(`No extractor found for file type: ${attachment.type}`);
      }

      // Extract content
      const originalText = await extractor.extract(attachment.file);
      const extractionTime = Date.now() - startTime;

      const result: AttachmentExtractResult = {
        id: crypto.randomUUID(),
        status: 'success',
        originalText,
        extractedChars: originalText.length,
        metadata: {
          extractionTime,
          lineCount: originalText.split('\n').length,
        }
      };

      // Cache the result
      this.cache.set(attachment.id, result);
      
      return result;

    } catch (error) {
      const extractionTime = Date.now() - startTime;
      
      const result: AttachmentExtractResult = {
        id: crypto.randomUUID(),
        status: 'fail',
        error: error instanceof Error ? error.message : 'Unknown extraction error',
        extractedChars: 0,
        metadata: {
          extractionTime,
        }
      };

      // Don't cache failed results
      return result;
    }
  }

  async extractAndScrub(attachment: Attachment, scrubFunction: (text: string) => Promise<ScrubberResult>): Promise<{extractResult: AttachmentExtractResult, scrubResult: ScrubberResult | null}> {
    const extractResult = await this.extract(attachment);
    
    if (extractResult.status !== 'success' || !extractResult.originalText) {
      return {
        extractResult,
        scrubResult: {
          original: '',
          sanitised: '',
          spans: []
        }
      };
    }

    // Scrub the extracted text
    const scrubResult = await scrubFunction(extractResult.originalText);
    
    return {
      extractResult,
      scrubResult
    };
  }

  getCachedResult(attachmentId: string): AttachmentExtractResult | null {
    return this.cache.get(attachmentId) || null;
  }

  invalidateCache(attachmentId: string): void {
    this.cache.delete(attachmentId);
  }

  clearCache(): void {
    this.cache.clear();
  }
}
