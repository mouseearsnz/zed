import sqlite3 from 'sqlite3';
import { Database } from 'sqlite3';
import { ChatHistory } from '../types';

export class ChatDatabase {
  private db: Database;

  constructor(dbPath: string = './chat_history.db') {
    this.db = new sqlite3.Database(dbPath);
    this.initializeTables();
  }

  private initializeTables(): void {
    this.db.serialize(() => {
      // Chat histories table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS chat_histories (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          created_at DATETIME NOT NULL,
          updated_at DATETIME NOT NULL,
          model_provider TEXT NOT NULL,
          model_name TEXT NOT NULL
        )
      `);

      // Chat messages table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          chat_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          timestamp DATETIME NOT NULL,
          model_provider TEXT NOT NULL,
          model_name TEXT NOT NULL,
          FOREIGN KEY (chat_id) REFERENCES chat_histories (id) ON DELETE CASCADE
        )
      `);

      // Create indexes for better search performance
      this.db.run('CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON chat_messages(chat_id)');
      this.db.run('CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON chat_messages(timestamp)');
    });
  }

  async saveChatHistory(chatHistory: ChatHistory): Promise<void> {
    return new Promise((resolve) => {
      this.db.serialize(() => {
        // Save chat history
        this.db.run(`
          INSERT OR REPLACE INTO chat_histories 
          (id, title, created_at, updated_at, model_provider, model_name)
          VALUES (?, ?, ?, ?, ?, ?)
        `, [
          chatHistory.id,
          chatHistory.title,
          chatHistory.createdAt.toISOString(),
          chatHistory.updatedAt.toISOString(),
          chatHistory.modelProvider,
          chatHistory.modelName
        ]);

        // Delete existing messages for this chat
        this.db.run('DELETE FROM chat_messages WHERE chat_id = ?', [chatHistory.id]);

        // Save all messages
        const stmt = this.db.prepare(`
          INSERT INTO chat_messages 
          (id, chat_id, role, content, timestamp, model_provider, model_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        chatHistory.messages.forEach(message => {
          stmt.run([
            message.id,
            chatHistory.id,
            message.role,
            message.content,
            message.timestamp.toISOString(),
            message.modelProvider,
            message.modelName
          ]);
        });

        stmt.finalize();
        resolve();
      });
    });
  }

  async getChatHistory(id: string): Promise<ChatHistory | null> {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT * FROM chat_histories WHERE id = ?',
        [id],
        (err, row: any) => {
          if (err) {
            reject(err);
            return;
          }
          
          if (!row) {
            resolve(null);
            return;
          }

          this.db.all(
            'SELECT * FROM chat_messages WHERE chat_id = ? ORDER BY timestamp',
            [id],
            (msgErr, messages: any[]) => {
              if (msgErr) {
                reject(msgErr);
                return;
              }

              const chatHistory: ChatHistory = {
                id: row.id,
                title: row.title,
                createdAt: new Date(row.created_at),
                updatedAt: new Date(row.updated_at),
                modelProvider: row.model_provider,
                modelName: row.model_name,
                messages: messages.map(msg => ({
                  id: msg.id,
                  role: msg.role,
                  content: msg.content,
                  timestamp: new Date(msg.timestamp),
                  modelProvider: msg.model_provider,
                  modelName: msg.model_name
                }))
              };

              resolve(chatHistory);
            }
          );
        }
      );
    });
  }

  async getAllChatHistories(): Promise<ChatHistory[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM chat_histories ORDER BY updated_at DESC',
        [],
        (err, rows: any[]) => {
          if (err) {
            reject(err);
            return;
          }

          const histories = rows.map(row => ({
            id: row.id,
            title: row.title,
            createdAt: new Date(row.created_at),
            updatedAt: new Date(row.updated_at),
            modelProvider: row.model_provider,
            modelName: row.model_name,
            messages: [] // Messages loaded on demand
          }));

          resolve(histories);
        }
      );
    });
  }

  async searchChatHistories(query: string): Promise<ChatHistory[]> {
    return new Promise((resolve, reject) => {
      this.db.all(`
        SELECT DISTINCT ch.* FROM chat_histories ch
        LEFT JOIN chat_messages cm ON ch.id = cm.chat_id
        WHERE ch.title LIKE ? OR cm.content LIKE ?
        ORDER BY ch.updated_at DESC
      `, [`%${query}%`, `%${query}%`], (err, rows: any[]) => {
        if (err) {
          reject(err);
          return;
        }

        const histories = rows.map(row => ({
          id: row.id,
          title: row.title,
          createdAt: new Date(row.created_at),
          updatedAt: new Date(row.updated_at),
          modelProvider: row.model_provider,
          modelName: row.model_name,
          messages: []
        }));

        resolve(histories);
      });
    });
  }

  async deleteChatHistory(id: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM chat_histories WHERE id = ?', [id], (err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }

  close(): void {
    this.db.close();
  }
}
