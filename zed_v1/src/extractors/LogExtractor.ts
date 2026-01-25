import { BaseFileExtractor } from './FileExtractor';

export class LogExtractor extends BaseFileExtractor {
  supports(mimeType: string): boolean {
    return mimeType === 'text/log' || mimeType === 'text/x-log';
  }

  async extract(file: File): Promise<string> {
    try {
      const content = await this.readFileAsText(file);
      
      // Validate content is not empty
      if (!content || content.trim().length === 0) {
        throw new Error(`Log file is empty: ${file.name}`);
      }
      
      // Check for reasonable size
      if (content.length > 10_000_000) {
        throw new Error(`Log file too large for processing: ${file.name} (${content.length} characters)`);
      }
      
      // Basic log validation - check for common log patterns
      const lines = content.split('\n');
      const nonEmptyLines = lines.filter(line => line.trim().length > 0);
      
      if (nonEmptyLines.length === 0) {
        throw new Error(`Log file contains no valid log entries: ${file.name}`);
      }
      
      // Check for common log patterns (timestamps, log levels, etc.)
      const hasLogPatterns = /\d{4}-\d{2}-\d{2}/.test(content) || // ISO dates
                            /\d{2}:\d{2}:\d{2}/.test(content) || // Times
                            /\b(ERROR|WARN|INFO|DEBUG|TRACE|FATAL)\b/i.test(content) || // Log levels
                            /\[\d{4}-\d{2}-\d{2}/.test(content) || // Bracketed timestamps
                            /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/m.test(content); // Standard log format
      
      if (!hasLogPatterns && nonEmptyLines.length > 1) {
        // Might not be a log file, but still process it
        console.warn(`File ${file.name} may not be a standard log format`);
      }
      
      // Limit number of lines to prevent memory issues
      const maxLines = 10000;
      const processedLines = lines.slice(0, maxLines);
      
      if (lines.length > maxLines) {
        console.warn(`Log file ${file.name} truncated to ${maxLines} lines`);
      }
      
      // Return processed content
      return processedLines.join('\n');
      
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract log from ${file.name}: ${error}`);
    }
  }
}
