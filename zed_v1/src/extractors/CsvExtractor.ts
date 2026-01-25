import { BaseFileExtractor } from './FileExtractor';

export class CsvExtractor extends BaseFileExtractor {
  supports(mimeType: string): boolean {
    return mimeType === 'text/csv' || mimeType === 'application/csv';
  }

  async extract(file: File): Promise<string> {
    try {
      const content = await this.readFileAsText(file);
      
      // Validate content is not empty
      if (!content || content.trim().length === 0) {
        throw new Error(`CSV file is empty: ${file.name}`);
      }
      
      // Check for reasonable size
      if (content.length > 10_000_000) {
        throw new Error(`CSV file too large for processing: ${file.name} (${content.length} characters)`);
      }
      
      // Basic CSV validation
      const lines = content.split('\n').filter(line => line.trim().length > 0);
      
      if (lines.length === 0) {
        throw new Error(`CSV file contains no valid data rows: ${file.name}`);
      }
      
      // Check if it looks like CSV (has comma separators or consistent column counts)
      const firstLine = lines[0];
      const hasCommas = firstLine.includes(',');
      const hasTabs = firstLine.includes('\t');
      const hasSemicolons = firstLine.includes(';');
      
      if (!hasCommas && !hasTabs && !hasSemicolons && lines.length > 1) {
        // Might be a different format, but still try to process
        console.warn(`CSV file ${file.name} may not use standard delimiters`);
      }
      
      // Validate each line has reasonable content
      const maxLines = 1000; // Limit to prevent memory issues
      const processedLines = lines.slice(0, maxLines);
      
      for (let i = 0; i < processedLines.length; i++) {
        const line = processedLines[i];
        if (line.length > 100_000) { // Very long line might indicate parsing issues
          throw new Error(`Line ${i + 1} in CSV file is too long: ${file.name}`);
        }
      }
      
      // Return processed content (limited lines if necessary)
      const finalContent = processedLines.join('\n');
      if (lines.length > maxLines) {
        console.warn(`CSV file ${file.name} truncated to ${maxLines} lines`);
      }
      
      return finalContent;
      
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract CSV from ${file.name}: ${error}`);
    }
  }
}
