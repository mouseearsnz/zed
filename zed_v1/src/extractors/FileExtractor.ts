// Base file extractor interface
export interface FileExtractor {
  extract(file: File): Promise<string>;
  supports(mimeType: string, file?: File): boolean;
}

// Base extractor implementation
export abstract class BaseFileExtractor implements FileExtractor {
  abstract extract(file: File): Promise<string>;
  abstract supports(mimeType: string, file?: File): boolean;

  protected async readFileAsText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        
        // Validate UTF-8 and handle encoding issues
        if (!this.isValidUTF8(result)) {
          reject(new Error(`File contains invalid UTF-8 characters: ${file.name}`));
          return;
        }
        
        // Normalize line endings
        const normalized = this.normalizeLineEndings(result);
        resolve(normalized);
      };
      reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
      reader.readAsText(file, 'UTF-8');
    });
  }

  private isValidUTF8(str: string): boolean {
    // Check for invalid UTF-8 sequences
    try {
      // Encode and decode to test validity
      const encoder = new TextEncoder();
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const bytes = encoder.encode(str);
      decoder.decode(bytes);
      return true;
    } catch {
      return false;
    }
  }

  private normalizeLineEndings(text: string): string {
    // Convert all line endings to \n
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
}
