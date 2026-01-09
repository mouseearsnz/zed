import { BaseFileExtractor } from './FileExtractor';

export class MarkdownExtractor extends BaseFileExtractor {
  supports(mimeType: string): boolean {
    return mimeType === 'text/markdown' || mimeType === 'text/x-markdown';
  }

  async extract(file: File): Promise<string> {
    try {
      const content = await this.readFileAsText(file);
      
      // Validate content is not empty
      if (!content || content.trim().length === 0) {
        throw new Error(`Markdown file is empty: ${file.name}`);
      }
      
      // Check for reasonable size
      if (content.length > 10_000_000) {
        throw new Error(`Markdown file too large for processing: ${file.name} (${content.length} characters)`);
      }
      
      // Basic markdown validation - check for common markdown patterns
      const hasMarkdownContent = /^#{1,6}\s+/m.test(content) || // Headers
                                /\*\*.*?\*\*/.test(content) || // Bold
                                /\*.*?\*/.test(content) || // Italic
                                /\[.*?\]\(.*?\)/.test(content) || // Links
                                /```[\s\S]*?```/.test(content) || // Code blocks
                                /^[-*+]\s+/m.test(content) || // Lists
                                /^\d+\.\s+/m.test(content); // Numbered lists
      
      // If no markdown patterns found, still return content (might be plain text)
      console.log(`Markdown validation for ${file.name}: ${hasMarkdownContent ? 'has markdown patterns' : 'no markdown patterns detected'}`);
      return content;
      
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract markdown from ${file.name}: ${error}`);
    }
  }
}
