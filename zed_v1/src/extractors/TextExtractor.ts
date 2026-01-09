import { BaseFileExtractor } from './FileExtractor';

export class TextExtractor extends BaseFileExtractor {
  supports(mimeType: string): boolean {
    return mimeType === 'text/plain';
  }

  async extract(file: File): Promise<string> {
    try {
      const content = await this.readFileAsText(file);
      
      // Validate content is not empty
      if (!content || content.trim().length === 0) {
        throw new Error(`File is empty: ${file.name}`);
      }
      
      // Check for reasonable size (prevent memory issues)
      if (content.length > 10_000_000) { // 10MB text limit
        throw new Error(`File too large for processing: ${file.name} (${content.length} characters)`);
      }
      
      return content;
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract text from ${file.name}: ${error}`);
    }
  }
}
