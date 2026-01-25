import { useState, useEffect, useCallback } from 'react';
import { BrowserStorage } from '../storage/browser-storage';
import { ChatHistory, ChatMessage, ModelProvider } from '../types';

export interface ChatStorageState {
  chats: ChatHistory[];
  currentChat: ChatHistory | null;
  isLoading: boolean;
  searchResults: ChatHistory[];
  searchQuery: string;
}

export interface ChatStorageActions {
  createNewChat: (modelProvider: ModelProvider, modelName: string) => ChatHistory;
  selectChat: (chatId: string) => void;
  addMessage: (chatId: string, message: Omit<ChatMessage, 'id' | 'timestamp'>) => Promise<string>;
  updateMessage: (chatId: string, messageId: string, content: string) => Promise<void>;
  updateChatTitle: (chatId: string, title: string) => Promise<void>;
  updateModelProvider: (modelProvider: ModelProvider, modelName: string) => void;
  deleteChat: (chatId: string) => Promise<void>;
  searchChats: (query: string) => Promise<void>;
  clearSearch: () => void;
}

export function useChatStorage(): ChatStorageState & ChatStorageActions {
  const [state, setState] = useState<ChatStorageState>({
    chats: [],
    currentChat: null,
    isLoading: true,
    searchResults: [],
    searchQuery: '',
  });
  const [hasInitialized, setHasInitialized] = useState(false);

  const createNewChat = useCallback((modelProvider: ModelProvider, modelName: string): ChatHistory => {
    const newChat: ChatHistory = {
      id: `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title: 'New Chat',
      createdAt: new Date(),
      updatedAt: new Date(),
      modelProvider,
      modelName,
      messages: [],
    };

    setState(prev => ({
      ...prev,
      chats: [newChat, ...prev.chats],
      currentChat: newChat,
    }));

    // Save to storage asynchronously
    BrowserStorage.saveChatHistory(newChat).catch(console.error);

    return newChat;
  }, []);

  // Load initial chat history and auto-select chat
  useEffect(() => {
    loadChatsAndInitialize();
  }, []);

  const loadChatsAndInitialize = async () => {
    // Prevent duplicate initialization
    if (hasInitialized) return;
    
    try {
      const chats = await BrowserStorage.getAllChatHistories();
      setState(prev => ({ ...prev, chats, isLoading: false }));
      
      // Auto-select chat logic
      if (chats.length > 0) {
        // Select most recent chat (sorted by updatedAt)
        const mostRecentChat = chats.sort((a, b) => 
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )[0];
        
        console.log('Auto-selecting most recent chat:', mostRecentChat.id);
        setState(prev => ({ ...prev, currentChat: mostRecentChat }));
      } else {
        // Create new chat if none exist
        console.log('No chats found, creating new chat');
        const newChat = createNewChat('openai', 'gpt-3.5-turbo');
        setState(prev => ({ ...prev, currentChat: newChat }));
      }
      
      setHasInitialized(true);
    } catch (error) {
      console.error('Failed to load chats:', error);
      setState(prev => ({ ...prev, isLoading: false }));
      setHasInitialized(true);
    }
  };

  const selectChat = useCallback(async (chatId: string) => {
    try {
      const chat = await BrowserStorage.getChatHistory(chatId);
      if (chat) {
        setState(prev => ({ ...prev, currentChat: chat }));
      }
    } catch (error) {
      console.error('Failed to load chat:', error);
    }
  }, []);

  const addMessage = useCallback(async (chatId: string, messageData: Omit<ChatMessage, 'id' | 'timestamp'>): Promise<string> => {
    const message: ChatMessage = {
      ...messageData,
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date(),
    };

    setState(prev => {
      const updatedChats = prev.chats.map(chat => {
        if (chat.id === chatId) {
          const updatedChat = {
            ...chat,
            messages: [...chat.messages, message],
            updatedAt: new Date(),
          };
          
          // Update current chat if it's the one being modified
          if (prev.currentChat?.id === chatId) {
            return updatedChat;
          }
          
          return updatedChat;
        }
        return chat;
      });

      // Update current chat with new message
      const updatedCurrentChat = prev.currentChat?.id === chatId 
        ? { ...prev.currentChat, messages: [...prev.currentChat.messages, message], updatedAt: new Date() }
        : prev.currentChat;

      // Save to storage asynchronously
      const chatToSave = updatedCurrentChat || updatedChats.find(c => c.id === chatId);
      if (chatToSave) {
        BrowserStorage.saveChatHistory(chatToSave).catch(console.error);
      }

      return {
        ...prev,
        chats: updatedChats,
        currentChat: updatedCurrentChat,
      };
    });

    return message.id;
  }, []);

  const updateMessage = useCallback(async (chatId: string, messageId: string, content: string) => {
    setState(prev => {
      const updatedChats = prev.chats.map(chat => {
        if (chat.id === chatId) {
          const updatedChat = {
            ...chat,
            messages: chat.messages.map(msg =>
              msg.id === messageId ? { ...msg, content } : msg
            ),
            updatedAt: new Date(),
          };
          
          // Update current chat if it's the one being modified
          if (prev.currentChat?.id === chatId) {
            return updatedChat;
          }
          
          return updatedChat;
        }
        return chat;
      });

      // Update current chat with updated message
      const updatedCurrentChat = prev.currentChat?.id === chatId 
        ? { 
            ...prev.currentChat, 
            messages: prev.currentChat.messages.map(msg =>
              msg.id === messageId ? { ...msg, content } : msg
            ), 
            updatedAt: new Date() 
          }
        : prev.currentChat;

      // Save to storage asynchronously
      const chatToSave = updatedCurrentChat || updatedChats.find(c => c.id === chatId);
      if (chatToSave) {
        BrowserStorage.saveChatHistory(chatToSave).catch(console.error);
      }

      return {
        ...prev,
        chats: updatedChats,
        currentChat: updatedCurrentChat,
      };
    });
  }, []);

  const updateChatTitle = useCallback(async (chatId: string, title: string) => {
    setState(prev => ({
      ...prev,
      chats: prev.chats.map(chat =>
        chat.id === chatId ? { ...chat, title, updatedAt: new Date() } : chat
      ),
      currentChat: prev.currentChat?.id === chatId 
        ? { ...prev.currentChat, title, updatedAt: new Date() }
        : prev.currentChat,
    }));

    try {
      const chat = await BrowserStorage.getChatHistory(chatId);
      if (chat) {
        chat.title = title;
        chat.updatedAt = new Date();
        await BrowserStorage.saveChatHistory(chat);
      }
    } catch (error) {
      console.error('Failed to update chat title:', error);
    }
  }, []);

  const deleteChat = useCallback(async (chatId: string) => {
    setState(prev => ({
      ...prev,
      chats: prev.chats.filter(chat => chat.id !== chatId),
      currentChat: prev.currentChat?.id === chatId ? null : prev.currentChat,
    }));

    try {
      await BrowserStorage.deleteChatHistory(chatId);
    } catch (error) {
      console.error('Failed to delete chat:', error);
    }
  }, []);

  const searchChats = useCallback(async (query: string) => {
    setState(prev => ({ ...prev, searchQuery: query }));

    if (!query.trim()) {
      setState(prev => ({ ...prev, searchResults: [] }));
      return;
    }

    try {
      const results = await BrowserStorage.searchChatHistories(query);
      setState(prev => ({ ...prev, searchResults: results }));
    } catch (error) {
      console.error('Failed to search chats:', error);
    }
  }, []);

  const clearSearch = useCallback(() => {
    setState(prev => ({ ...prev, searchQuery: '', searchResults: [] }));
  }, []);

  const updateModelProvider = useCallback((modelProvider: ModelProvider, modelName: string) => {
    if (!state.currentChat) {
      // If no current chat, create a new one with the selected provider
      createNewChat(modelProvider, modelName);
      return;
    }

    // Update current chat's model provider
    const updatedChat = {
      ...state.currentChat,
      modelProvider,
      modelName,
      updatedAt: new Date(),
    };

    setState(prev => ({
      ...prev,
      currentChat: updatedChat,
    }));

    // Save to storage asynchronously
    BrowserStorage.saveChatHistory(updatedChat).catch(console.error);
  }, [state.currentChat, createNewChat]);

  return {
    ...state,
    createNewChat,
    selectChat,
    addMessage,
    updateMessage,
    updateChatTitle,
    updateModelProvider,
    deleteChat,
    searchChats,
    clearSearch,
  };
}
