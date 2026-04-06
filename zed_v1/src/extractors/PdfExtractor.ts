import { BaseFileExtractor } from './FileExtractor';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString();

export class PdfExtractor extends BaseFileExtractor {
  supports(mimeType: string, file?: File): boolean {
    return mimeType === 'application/pdf' || file?.name.toLowerCase().endsWith('.pdf') === true;
  }

  async extract(file: File): Promise<string> {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await getDocument({ data: bytes }).promise;
      const pages: string[] = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items
          .map(item => ('str' in item ? item.str?.trim() ?? '' : ''))
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (pageText) {
          pages.push(pageText);
        }
      }

      const extracted = pages.join('\n\n').trim();
      if (!extracted) {
        throw new Error(`No readable text found in PDF: ${file.name}`);
      }

      return extracted;
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to extract PDF text from ${file.name}: ${error.message}`);
      }
      throw new Error(`Failed to extract PDF text from ${file.name}`);
    }
  }
}
