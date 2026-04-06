import * as mammoth from 'mammoth';
import { BaseFileExtractor } from './FileExtractor';

export class DocxExtractor extends BaseFileExtractor {
  supports(mimeType: string, file?: File): boolean {
    return mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || file?.name.toLowerCase().endsWith('.docx') === true;
  }

  async extract(file: File): Promise<string> {
    try {
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      const text = result.value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

      if (!text) {
        throw new Error(`No readable text found in DOCX: ${file.name}`);
      }

      return text;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to extract DOCX text from ${file.name}: ${error.message}`);
      }
      throw new Error(`Failed to extract DOCX text from ${file.name}`);
    }
  }
}
