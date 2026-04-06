import { BaseFileExtractor } from './FileExtractor';
import { isTextExtractableFile } from '../types/attachments';
import { extractTextLikeFile } from '../utils/attachment-utils';

export class GenericTextExtractor extends BaseFileExtractor {
  supports(_mimeType: string, file?: File): boolean {
    return file ? isTextExtractableFile(file) : false;
  }

  async extract(file: File): Promise<string> {
    try {
      return await extractTextLikeFile(file);
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to extract text from ${file.name}: ${error}`);
    }
  }
}
