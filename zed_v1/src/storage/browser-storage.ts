import { ChatHistory, ChatMessage } from '../types';

/**
 * Browser-compatible storage using localStorage
 * This replaces SQLite for the browser environment
 */
export class BrowserStorage {
  private static readonly CHATS_KEY = 'zed_chats';

  /**
   * Save chat history to localStorage
   */
  static async saveChatHistory(chatHistory: ChatHistory): Promise<void> {
    try {
      const allChats = this.getAllChatHistoriesSync();
      const existingIndex = allChats.findIndex(chat => chat.id === chatHistory.id);
      
      if (existingIndex >= 0) {
        allChats[existingIndex] = chatHistory;
      } else {
        allChats.push(chatHistory);
      }

      localStorage.setItem(this.CHATS_KEY, JSON.stringify(allChats));
    } catch (error) {
      console.error('Failed to save chat history:', error);
      throw new Error('Failed to save chat history');
    }
  }

  /**
   * Get chat history by ID
   */
  static async getChatHistory(id: string): Promise<ChatHistory | null> {
    try {
      const allChats = this.getAllChatHistoriesSync();
      return allChats.find(chat => chat.id === id) || null;
    } catch (error) {
      console.error('Failed to get chat history:', error);
      return null;
    }
  }

  /**
   * Get all chat histories
   */
  static async getAllChatHistories(): Promise<ChatHistory[]> {
    return this.getAllChatHistoriesSync();
  }

  /**
   * Synchronous version for internal use
   */
  private static getAllChatHistoriesSync(): ChatHistory[] {
    try {
      const data = localStorage.getItem(this.CHATS_KEY);
      if (!data) {
        return [];
      }

      const chats = JSON.parse(data);
      return chats.map((chat: any) => ({
        ...chat,
        createdAt: new Date(chat.createdAt),
        updatedAt: new Date(chat.updatedAt),
        messages: chat.messages.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp),
          // Preserve privacy metadata if present
          originalContent: msg.originalContent,
          hasRedactions: msg.hasRedactions,
          redactionSpans: msg.redactionSpans
        }))
      }));
    } catch (error) {
      console.error('Failed to load chats:', error);
      return [];
    }
  }

  /**
   * Search chat histories
   */
  static async searchChatHistories(query: string): Promise<ChatHistory[]> {
    try {
      const allChats = this.getAllChatHistoriesSync();
      const lowerQuery = query.toLowerCase();
      
      return allChats.filter(chat => 
        chat.title.toLowerCase().includes(lowerQuery) ||
        chat.messages.some(msg => msg.content.toLowerCase().includes(lowerQuery))
      );
    } catch (error) {
      console.error('Failed to search chats:', error);
      return [];
    }
  }

  /**
   * Delete chat history
   */
  static async deleteChatHistory(id: string): Promise<void> {
    try {
      const allChats = this.getAllChatHistoriesSync();
      const filteredChats = allChats.filter(chat => chat.id !== id);
      localStorage.setItem(this.CHATS_KEY, JSON.stringify(filteredChats));
    } catch (error) {
      console.error('Failed to delete chat history:', error);
      throw new Error('Failed to delete chat history');
    }
  }

  /**
   * Clear all chat histories
   */
  static clearAllChats(): void {
    localStorage.removeItem(this.CHATS_KEY);
  }
}
