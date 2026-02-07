import { BrowserStorage } from './browser-storage';
import { getProjectService } from '../services/ProjectService';

export class MigrationService {
  private projectService = getProjectService();

  async checkAndMigrate(): Promise<void> {
    console.log(' MigrationService.checkAndMigrate starting...');
    try {
      // Check if migration has already been done by looking for existing projects
      console.log(' Checking for existing projects...');
      const existingProjects = await this.projectService.listProjects();
      console.log(' Found existing projects:', existingProjects.length);
      
      if (existingProjects.length > 0) {
        console.log(' Projects already exist, skipping migration');
        return;
      }

      // Check if there are legacy chats to migrate
      console.log(' Checking for legacy chats...');
      const legacyChats = await BrowserStorage.getAllChatHistories();
      console.log(' Found legacy chats:', legacyChats.length);
      
      if (legacyChats.length === 0) {
        console.log(' No legacy chats found, creating default project');
        // Create a default project anyway
        console.log(' Creating default project...');
        await this.projectService.createProject('General');
        console.log(' Default project created');
        return;
      }

      console.log(` Found ${legacyChats.length} legacy chats, starting migration...`);
      
      // Perform the migration
      console.log(' Starting legacy chat migration...');
      await this.projectService.migrateLegacyChats(legacyChats);
      console.log(' Migration complete');
      
      // Mark migration as complete by storing a flag
      localStorage.setItem('zed_migration_complete', 'true');
      
      console.log('Migration completed successfully');
      
    } catch (error) {
      console.error(' Migration failed:', error);
      throw error;
    }
  }

  async isMigrationComplete(): Promise<boolean> {
    try {
      // Check localStorage flag first
      const migrationFlag = localStorage.getItem('zed_migration_complete');
      if (migrationFlag === 'true') {
        return true;
      }

      // Check if projects exist
      const projects = await this.projectService.listProjects();
      return projects.length > 0;
    } catch (error) {
      console.error('Error checking migration status:', error);
      return false;
    }
  }

  async clearLegacyData(): Promise<void> {
    try {
      // Only clear legacy data if migration is complete
      if (await this.isMigrationComplete()) {
        BrowserStorage.clearAllChats();
        localStorage.removeItem('zed_migration_complete');
        console.log('Legacy data cleared successfully');
      } else {
        console.warn('Cannot clear legacy data: migration not complete');
      }
    } catch (error) {
      console.error('Error clearing legacy data:', error);
      throw error;
    }
  }

  // Helper method to get migration statistics
  async getMigrationStats(): Promise<{
    legacyChatsCount: number;
    legacyMessagesCount: number;
    projectsCount: number;
    threadsCount: number;
    migratedMessagesCount: number;
  }> {
    try {
      const legacyChats = await BrowserStorage.getAllChatHistories();
      const legacyMessagesCount = legacyChats.reduce((total, chat) => total + chat.messages.length, 0);
      
      const projects = await this.projectService.listProjects();
      let threadsCount = 0;
      let migratedMessagesCount = 0;

      for (const project of projects) {
        const threads = await this.projectService.listThreads(project.id);
        threadsCount += threads.length;
        
        for (const thread of threads) {
          const messages = await this.projectService.listMessages(project.id, thread.id);
          migratedMessagesCount += messages.length;
        }
      }

      return {
        legacyChatsCount: legacyChats.length,
        legacyMessagesCount,
        projectsCount: projects.length,
        threadsCount,
        migratedMessagesCount
      };
    } catch (error) {
      console.error('Error getting migration stats:', error);
      throw error;
    }
  }
}

// Singleton instance
let migrationServiceInstance: MigrationService | null = null;

export function getMigrationService(): MigrationService {
  if (!migrationServiceInstance) {
    migrationServiceInstance = new MigrationService();
  }
  return migrationServiceInstance;
}
