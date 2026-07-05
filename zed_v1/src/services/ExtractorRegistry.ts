import { FileExtractor } from '../extractors/FileExtractor';
import { TextExtractor } from '../extractors/TextExtractor';
import { MarkdownExtractor } from '../extractors/MarkdownExtractor';
import { CsvExtractor } from '../extractors/CsvExtractor';
import { JsonExtractor } from '../extractors/JsonExtractor';
import { LogExtractor } from '../extractors/LogExtractor';
import { GenericTextExtractor } from '../extractors/GenericTextExtractor';
import { PdfExtractor } from '../extractors/PdfExtractor';
import { DocxExtractor } from '../extractors/DocxExtractor';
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
    this.extractors.push(new PdfExtractor());
    this.extractors.push(new DocxExtractor());
    this.extractors.push(new GenericTextExtractor());
  }

  async extract(attachment: Attachment): Promise<AttachmentExtractResult> {
    const startTime = Date.now();
    
    console.log('=== ATTACHMENT EXTRACTION START ===');
    console.log('📎 Attachment detected:', {
      id: attachment.id,
      fileName: attachment.name,
      fileSize: attachment.size,
      mimeType: attachment.type,
      status: attachment.status
    });
    
    try {
      // Check cache first
      const cached = this.cache.get(attachment.id);
      if (cached) {
        console.log('✅ Using cached extraction result');
        return cached;
      }

      if (!attachment.file) {
        throw new Error('No file object available for extraction');
      }

      if (!attachment.text_extractable) {
        const result: AttachmentExtractResult = {
          id: crypto.randomUUID(),
          status: attachment.category === 'document' ? 'partial' : 'fail',
          error: attachment.fallback_reason,
          extractedChars: 0,
          metadata: {
            extractionTime: Date.now() - startTime,
          }
        };

        if (attachment.category === 'document') {
          this.cache.set(attachment.id, result);
        }

        return result;
      }

      // Find appropriate extractor
      const extractor = this.extractors.find(e => e.supports(attachment.type, attachment.file));
      if (!extractor) {
        throw new Error(`No extractor found for file type: ${attachment.type}`);
      }

      console.log('🔧 Using extractor:', extractor.constructor.name);

      // Extract content
      const originalText = await extractor.extract(attachment.file);
      const extractionTime = Date.now() - startTime;

      const result: AttachmentExtractResult = {
        id: crypto.randomUUID(),
        status: attachment.category === 'document' ? 'partial' : 'success',
        originalText,
        extractedChars: originalText.length,
        metadata: {
          extractionTime,
          lineCount: originalText.split('\n').length,
        }
      };

      console.log('📊 Extraction metadata:', {
        extractedChars: result.extractedChars,
        lineCount: result.metadata.lineCount,
        extractionTime: `${result.metadata.extractionTime}ms`,
        status: result.status
      });
      console.log('=== ATTACHMENT EXTRACTION COMPLETE ===');

      // Cache result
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

      console.log('❌ Extraction failed:', {
        error: result.error,
        extractionTime: `${result.metadata.extractionTime}ms`,
        status: result.status
      });
      console.log('=== ATTACHMENT EXTRACTION FAILED ===');

      // Don't cache failed results
      return result;
    }
  }

  async extractAndScrub(attachment: Attachment, scrubFunction: (text: string) => Promise<ScrubberResult>): Promise<{extractResult: AttachmentExtractResult, scrubResult: ScrubberResult | null}> {
    console.log('=== ATTACHMENT SCRUBBING START ===');
    console.log('🔒 Starting scrubbing for:', {
      fileName: attachment.name,
      mimeType: attachment.type
    });
    
    const extractResult = await this.extract(attachment);
    
    if ((extractResult.status !== 'success' && extractResult.status !== 'partial') || !extractResult.originalText) {
      console.log('⚠️ Skipping scrubbing due to extraction failure');
      return {
        extractResult,
        scrubResult: {
          original: '',
          sanitised: '',
          spans: [],
          redactionMap: {}
        }
      };
    }

    console.log('📝 Text before scrubbing:', {
      characterCount: extractResult.originalText.length
    });

    // Scrub extracted text
    const scrubResult = await scrubFunction(extractResult.originalText);
    
    console.log('🧹 Scrubbing results:', {
      characterCountBefore: extractResult.originalText.length,
      characterCountAfter: scrubResult.sanitised.length,
      redactionsDetected: scrubResult.spans.length,
      redactionCategories: this.getRedactionCategories(scrubResult.spans)
    });
    
    console.log('=== ATTACHMENT SCRUBBING COMPLETE ===');
    
    return {
      extractResult,
      scrubResult
    };
  }

  private getRedactionCategories(spans: any[]): Record<string, number> {
    const categories: Record<string, number> = {};
    spans.forEach(span => {
      const type = span.type || 'UNKNOWN';
      categories[type] = (categories[type] || 0) + 1;
    });
    return categories;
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
