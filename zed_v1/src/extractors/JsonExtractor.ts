import { BaseFileExtractor } from './FileExtractor';

export class JsonExtractor extends BaseFileExtractor {
  supports(mimeType: string): boolean {
    return mimeType === 'application/json';
  }

  async extract(file: File): Promise<string> {
    try {
      const content = await this.readFileAsText(file);
      
      // Validate content is not empty
      if (!content || content.trim().length === 0) {
        throw new Error(`JSON file is empty: ${file.name}`);
      }
      
      // Check for reasonable size
      if (content.length > 10_000_000) {
        throw new Error(`JSON file too large for processing: ${file.name} (${content.length} characters)`);
      }
      
      // Validate and parse JSON
      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch (parseError) {
        throw new Error(`Invalid JSON format in ${file.name}: ${parseError instanceof Error ? parseError.message : parseError}`);
      }
      
      // Validate parsed JSON is not null
      if (parsed === null) {
        throw new Error(`JSON file contains only null: ${file.name}`);
      }
      
      // Format JSON nicely
      let formattedContent: string;
      try {
        formattedContent = JSON.stringify(parsed, null, 2);
      } catch (stringifyError) {
        // If formatting fails, return original content
        console.warn(`Could not format JSON in ${file.name}, returning original`);
        formattedContent = content;
      }
      
      // Validate formatted content is reasonable
      if (formattedContent.length > 20_000_000) { // Allow more space for formatted JSON
        throw new Error(`Formatted JSON is too large: ${file.name} (${formattedContent.length} characters)`);
      }
      
      return formattedContent;
      
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract JSON from ${file.name}: ${error}`);
    }
  }
}
