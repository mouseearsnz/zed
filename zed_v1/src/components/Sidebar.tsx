import React, { useState } from 'react';
import { useChatContext } from '../contexts/ChatContext';
import { useChatGrouping } from '../hooks/useChatGrouping';
import { ModelProvider } from '../types';

export const Sidebar: React.FC = () => {
  const {
    chats,
    currentChat,
    isLoading,
    searchResults,
    searchQuery,
    selectChat,
    createNewChat,
    deleteChat,
    searchChats,
    clearSearch,
  } = useChatContext();

  const [searchInput, setSearchInput] = useState('');

  // Determine which chats to display
  const displayChats = searchQuery ? searchResults : chats;
  const chatGroups = useChatGrouping(displayChats, searchQuery);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchInput(query);
    searchChats(query);
  };

  const handleNewChat = () => {
    console.log('New chat button clicked!');
    try {
      console.log('About to call createNewChat...');
      // Default to OpenAI for new chats (can be made configurable)
      const newChat = createNewChat('openai', 'gpt-3.5-turbo');
      console.log('New chat created:', newChat);
      console.log('About to call selectChat...');
      selectChat(newChat.id);
      console.log('selectChat called');
    } catch (error) {
      console.error('Error creating new chat:', error);
      alert('Error: ' + (error as Error).message);
    }
  };

  const handleSelectChat = (chatId: string) => {
    console.log('Selecting chat:', chatId);
    selectChat(chatId);
    clearSearch();
    setSearchInput('');
  };

  const handleDeleteChat = (e: React.MouseEvent, chatId: string) => {
    e.stopPropagation();
    if (confirm('Delete this chat?')) {
      deleteChat(chatId);
    }
  };

  const getProviderDisplayName = (provider: ModelProvider): string => {
    switch (provider) {
      case 'openai': return 'OpenAI';
      case 'anthropic': return 'Anthropic';
      case 'google': return 'Google';
      default: return 'Unknown';
    }
  };

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(date).getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    
    if (hours < 1) return 'Just now';
    if (hours < 24) return `${hours}h ago`;
    if (hours < 48) return 'Yesterday';
    return new Date(date).toLocaleDateString();
  };

  const getChatPreview = (chat: any) => {
    if (chat.messages && chat.messages.length > 0) {
      const lastMessage = chat.messages[chat.messages.length - 1];
      return lastMessage.content.length > 50 
        ? lastMessage.content.substring(0, 50) + '...'
        : lastMessage.content;
    }
    return 'No messages yet';
  };

  if (isLoading) {
    return (
      <div className="w-80 bg-slate-50 border-r border-gray-200 flex flex-col">
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium text-slate-600">Chat History</h2>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-slate-500">Loading chats...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-80 bg-slate-50 border-r border-gray-200 flex flex-col">
      {/* Sidebar Header */}
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium text-slate-600">Chat History</h2>
          <button 
            onClick={handleNewChat}
            className="flex items-center space-x-2 px-3 py-2 bg-slate-600 text-white text-sm font-medium rounded-md hover:bg-slate-700 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-1"
            title="New chat"
            aria-label="Create new chat"
            type="button"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>New chat</span>
          </button>
        </div>
        
        {/* Search Bar */}
        <div className="mt-3">
          <input 
            type="text" 
            placeholder="Search conversations..." 
            value={searchInput}
            onChange={handleSearch}
            className="w-full px-3 py-2 text-sm bg-white border border-gray-300 rounded-md text-slate-600 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent"
          />
        </div>
      </div>
      
      {/* Chat List */}
      <div className="flex-1 overflow-y-auto">
        {chatGroups.length === 0 ? (
          <div className="p-4 text-center text-slate-500">
            {searchQuery ? 'No chats found' : 'No chats yet. Start a new conversation!'}
          </div>
        ) : (
          chatGroups.map((group) => (
            <div key={group.title} className="mb-4">
              {/* Group Header */}
              <div className="px-4 py-2 text-xs font-medium text-slate-400 uppercase tracking-wider">
                {group.title}
              </div>
              
              {/* Chat Items */}
              {group.chats.map((chat) => (
                <div
                  key={chat.id}
                  onClick={() => handleSelectChat(chat.id)}
                  className={`mx-2 mb-1 p-3 border rounded-md cursor-pointer transition-colors ${
                    currentChat?.id === chat.id
                      ? 'bg-slate-100 border-slate-300'
                      : 'bg-white border-gray-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-medium text-slate-600 truncate">
                        {chat.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 truncate">
                        {getChatPreview(chat)}
                      </p>
                      <p className="text-xs text-slate-400 mt-2">
                        {formatTime(chat.updatedAt)} • {getProviderDisplayName(chat.modelProvider)}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handleDeleteChat(e, chat.id)}
                      className="p-1 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Delete chat"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
      
      {/* Sidebar Footer */}
      <div className="p-4 border-t border-gray-200">
        <div className="text-xs text-slate-400 text-center">
          <p>{chats.length} conversations</p>
          <p className="mt-1">Local storage only</p>
        </div>
      </div>
    </div>
  );
};
