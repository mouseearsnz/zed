import React, { createContext, useContext, ReactNode } from 'react';
import { useChatStorage, ChatStorageState, ChatStorageActions } from '../hooks/useChatStorage';

const ChatContext = createContext<ChatStorageState & ChatStorageActions | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const chatStorage = useChatStorage();
  
  return (
    <ChatContext.Provider value={chatStorage}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChatContext(): ChatStorageState & ChatStorageActions {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChatContext must be used within a ChatProvider');
  }
  return context;
}
