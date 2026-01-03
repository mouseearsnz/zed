import { useMemo } from 'react';
import { ChatHistory } from '../types';

export interface ChatGroup {
  title: string;
  chats: ChatHistory[];
}

export function useChatGrouping(chats: ChatHistory[], searchQuery: string): ChatGroup[] {
  const groups = useMemo(() => {
    const chatsToGroup = searchQuery ? chats : chats;
    
    if (chatsToGroup.length === 0) {
      return searchQuery ? [] : [{ title: 'No chats yet', chats: [] }];
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const grouped: { [key: string]: ChatHistory[] } = {};

    chatsToGroup.forEach(chat => {
      const chatDate = new Date(chat.updatedAt);
      let groupTitle: string;

      if (chatDate >= today) {
        groupTitle = 'Today';
      } else if (chatDate >= yesterday) {
        groupTitle = 'Yesterday';
      } else {
        groupTitle = 'Earlier';
      }

      if (!grouped[groupTitle]) {
        grouped[groupTitle] = [];
      }
      grouped[groupTitle].push(chat);
    });

    // Sort groups by date (Today, Yesterday, Earlier)
    const sortedGroups: ChatGroup[] = [];
    if (grouped['Today']) {
      sortedGroups.push({ title: 'Today', chats: grouped['Today'] });
    }
    if (grouped['Yesterday']) {
      sortedGroups.push({ title: 'Yesterday', chats: grouped['Yesterday'] });
    }
    if (grouped['Earlier']) {
      sortedGroups.push({ title: 'Earlier', chats: grouped['Earlier'] });
    }

    // Sort chats within each group by most recent
    sortedGroups.forEach(group => {
      group.chats.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    });

    return sortedGroups;
  }, [chats, searchQuery]);

  return groups;
}
