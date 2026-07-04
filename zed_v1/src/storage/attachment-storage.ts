import { Attachment, AttachmentExtractResult } from '../types/attachments';
import { SecureStorage } from './secure-storage';

/**
 * Attachment storage settings
 */
export interface AttachmentSettings {
  persistExtractedText: boolean;
  persistSanitizedText: boolean;
  maxCacheSize: number; // Maximum number of cached attachments
  cacheExpiryDays: number; // Days to keep cached content
}

/**
 * Storage for attachment metadata and extracted content
 * Follows the same patterns as BrowserStorage and SecureStorage
 */
export class AttachmentStorage {
  private static readonly ATTACHMENTS_KEY = 'zed_attachments';
  private static readonly ATTACHMENT_CACHE_KEY = 'zed_attachment_cache';
  private static readonly SETTINGS_KEY = 'zed_attachment_settings';

  /**
   * UTF-8 safe base64 encoding helpers
   * btoa() fails on Unicode characters - these helpers work with all UTF-8 characters
   */
  private static base64EncodeUtf8(str: string): string {
    try {
      // Use TextEncoder for proper UTF-8 encoding
      const encoder = new TextEncoder();
      const data = encoder.encode(str);
      return btoa(String.fromCharCode(...data));
    } catch (error) {
      console.error('Base64 encoding failed:', error);
      // Fallback to encodeURIComponent for problematic characters
      return btoa(encodeURIComponent(str));
    }
  }

  private static base64DecodeUtf8(str: string): string {
    try {
      // Use TextDecoder for proper UTF-8 decoding
      const decoder = new TextDecoder();
      const binaryString = atob(str);
      const data = Uint8Array.from(binaryString, c => c.charCodeAt(0));
      return decoder.decode(data);
    } catch (error) {
      console.error('Base64 decoding failed:', error);
      // Fallback to decodeURIComponent for problematic characters
      return decodeURIComponent(atob(str).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    }
  }

  /**
   * Default settings for attachment storage
   */
  private static readonly DEFAULT_SETTINGS: AttachmentSettings = {
    persistExtractedText: true,
    persistSanitizedText: true,
    maxCacheSize: 100,
    cacheExpiryDays: 7
  };

  /**
   * Save attachment metadata (without sensitive content)
   */
  static async saveAttachment(attachment: Attachment): Promise<void> {
    try {
      const attachments = await AttachmentStorage.getAllAttachments();
      const existingIndex = attachments.findIndex(a => a.id === attachment.id);
      
      // Create safe version for storage (remove File object and sensitive content)
      const safeAttachment: Attachment = {
        id: attachment.id,
        name: attachment.name,
        size: attachment.size,
        type: attachment.type,
        status: attachment.status,
        extractResult: attachment.extractResult ? {
          id: attachment.extractResult.id,
          status: attachment.extractResult.status,
          extractedChars: attachment.extractResult.extractedChars,
          error: attachment.extractResult.error,
          metadata: attachment.extractResult.metadata
          // Note: originalText is NOT stored here for security
        } : undefined,
        scrubResult: attachment.scrubResult // This is already sanitized
      };

      if (existingIndex >= 0) {
        attachments[existingIndex] = safeAttachment;
      } else {
        attachments.push(safeAttachment);
      }

      localStorage.setItem(AttachmentStorage.ATTACHMENTS_KEY, JSON.stringify(attachments));
    } catch (error) {
      console.error('Failed to save attachment:', error);
      throw new Error('Failed to save attachment metadata');
    }
  }

  /**
   * Get attachment by ID
   */
  static async getAttachment(id: string): Promise<Attachment | null> {
    try {
      const attachments = await AttachmentStorage.getAllAttachments();
      return attachments.find(a => a.id === id) || null;
    } catch (error) {
      console.error('Failed to get attachment:', error);
      return null;
    }
  }

  /**
   * Get all attachments
   */
  static async getAllAttachments(): Promise<Attachment[]> {
    try {
      const data = localStorage.getItem(AttachmentStorage.ATTACHMENTS_KEY);
      if (!data) {
        return [];
      }

      const attachments = JSON.parse(data);
      return attachments.map((att: any) => ({
        ...att,
        extractResult: att.extractResult ? {
          ...att.extractResult,
          metadata: att.extractResult.metadata || {}
        } : undefined
      }));
    } catch (error) {
      console.error('Failed to load attachments:', error);
      return [];
    }
  }

  /**
   * Delete attachment by ID
   */
  static async deleteAttachment(id: string): Promise<void> {
    try {
      const attachments = await AttachmentStorage.getAllAttachments();
      const filteredAttachments = attachments.filter(a => a.id !== id);
      localStorage.setItem(AttachmentStorage.ATTACHMENTS_KEY, JSON.stringify(filteredAttachments));
      
      // Also remove from cache
      await AttachmentStorage.clearAttachmentCache(id);
    } catch (error) {
      console.error('Failed to delete attachment:', error);
      throw new Error('Failed to delete attachment');
    }
  }

  /**
   * Save extracted text to secure cache
   */
  static async saveExtractedText(attachmentId: string, extractResult: AttachmentExtractResult): Promise<void> {
    try {
      const settings = await AttachmentStorage.getSettings();
      if (!settings.persistExtractedText) {
        return; // Don't persist if disabled
      }

      const cache = await AttachmentStorage.getAttachmentCache();
      cache[attachmentId] = {
        extractResult,
        timestamp: new Date().toISOString()
      };

      // Clean old entries if cache is too large
      await AttachmentStorage.cleanCache(cache, settings);
      
      // Store in secure storage (encrypted)
      // btoa() fails on Unicode characters - use UTF-8 safe encoding
      const apiKeys = await SecureStorage.getApiKeys();
      await SecureStorage.storeApiKeys({
        ...apiKeys,
        [`attachment_cache_${attachmentId}`]: AttachmentStorage.base64EncodeUtf8(JSON.stringify(cache[attachmentId]))
      });
    } catch (error) {
      console.error('Failed to save extracted text:', error);
      throw new Error('Failed to save extracted text');
    }
  }

  /**
   * Get extracted text from secure cache
   */
  static async getExtractedText(attachmentId: string): Promise<AttachmentExtractResult | null> {
    try {
      const settings = await AttachmentStorage.getSettings();
      if (!settings.persistExtractedText) {
        return null;
      }

      const apiKeys = await SecureStorage.getApiKeys();
      const cachedData = (apiKeys as any)[`attachment_cache_${attachmentId}`];
      
      if (!cachedData) {
        return null;
      }

      // btoa() fails on Unicode characters - use UTF-8 safe decoding
      const parsed = JSON.parse(AttachmentStorage.base64DecodeUtf8(cachedData));
      
      // Check if expired
      const cacheAge = new Date().getTime() - new Date(parsed.timestamp).getTime();
      const maxAge = settings.cacheExpiryDays * 24 * 60 * 60 * 1000;
      
      if (cacheAge > maxAge) {
        await AttachmentStorage.clearAttachmentCache(attachmentId);
        return null;
      }

      return parsed.extractResult;
    } catch (error) {
      console.error('Failed to get extracted text:', error);
      return null;
    }
  }

  /**
   * Clear attachment cache for specific ID
   */
  static async clearAttachmentCache(attachmentId: string): Promise<void> {
    try {
      const apiKeys = await SecureStorage.getApiKeys();
      const cleanedKeys: any = {};
      for (const key in apiKeys) {
        if (key !== `attachment_cache_${attachmentId}`) {
          cleanedKeys[key] = apiKeys[key];
        }
      }
      await SecureStorage.storeApiKeys(cleanedKeys);
    } catch (error) {
      console.error('Failed to clear attachment cache:', error);
    }
  }

  /**
   * Get attachment cache
   */
  private static async getAttachmentCache(): Promise<Record<string, any>> {
    try {
      const data = localStorage.getItem(AttachmentStorage.ATTACHMENT_CACHE_KEY);
      return data ? JSON.parse(data) : {};
    } catch (error) {
      console.error('Failed to get attachment cache:', error);
      return {};
    }
  }

  /**
   * Clean old cache entries
   */
  private static async cleanCache(cache: Record<string, any>, settings: AttachmentSettings): Promise<void> {
    const entries = Object.entries(cache);
    
    // Sort by timestamp (oldest first)
    entries.sort(([, a], [, b]) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    // Remove old entries if cache is too large
    if (entries.length > settings.maxCacheSize) {
      const toRemove = entries.slice(0, entries.length - settings.maxCacheSize);
      for (const [id] of toRemove) {
        delete cache[id];
        await AttachmentStorage.clearAttachmentCache(id);
      }
    }

    // Remove expired entries
    const maxAge = settings.cacheExpiryDays * 24 * 60 * 60 * 1000;
    const now = new Date().getTime();
    
    for (const [id, data] of entries) {
      const age = now - new Date(data.timestamp).getTime();
      if (age > maxAge) {
        delete cache[id];
        await AttachmentStorage.clearAttachmentCache(id);
      }
    }
  }

  /**
   * Get attachment settings
   */
  static async getSettings(): Promise<AttachmentSettings> {
    try {
      const data = localStorage.getItem(AttachmentStorage.SETTINGS_KEY);
      if (!data) {
        return AttachmentStorage.DEFAULT_SETTINGS;
      }
      
      const settings = JSON.parse(data);
      return { ...AttachmentStorage.DEFAULT_SETTINGS, ...settings };
    } catch (error) {
      console.error('Failed to get attachment settings:', error);
      return AttachmentStorage.DEFAULT_SETTINGS;
    }
  }

  /**
   * Save attachment settings
   */
  static async saveSettings(settings: Partial<AttachmentSettings>): Promise<void> {
    try {
      const currentSettings = await AttachmentStorage.getSettings();
      const newSettings = { ...currentSettings, ...settings };
      localStorage.setItem(AttachmentStorage.SETTINGS_KEY, JSON.stringify(newSettings));
    } catch (error) {
      console.error('Failed to save attachment settings:', error);
      throw new Error('Failed to save attachment settings');
    }
  }

  /**
   * Clear all attachment data
   */
  static async clearAllAttachments(): Promise<void> {
    try {
      localStorage.removeItem(AttachmentStorage.ATTACHMENTS_KEY);
      localStorage.removeItem(AttachmentStorage.ATTACHMENT_CACHE_KEY);
      localStorage.removeItem(AttachmentStorage.SETTINGS_KEY);
      
      // Clear secure cache entries
      const apiKeys = await SecureStorage.getApiKeys();
      const cleanedApiKeys: any = {};
      for (const key in apiKeys) {
        if (!key.startsWith('attachment_cache_')) {
          cleanedApiKeys[key] = apiKeys[key];
        }
      }
      await SecureStorage.storeApiKeys(cleanedApiKeys);
    } catch (error) {
      console.error('Failed to clear all attachments:', error);
      throw new Error('Failed to clear all attachments');
    }
  }
}
