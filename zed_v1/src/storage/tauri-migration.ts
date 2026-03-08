/**
 * Tauri Migration Utility
 *
 * One-time migration from localStorage → Rust backend (SQLite + OS keychain).
 * Reads all existing data from the browser storage keys, pushes it into the
 * Tauri commands, then clears the localStorage keys.
 *
 * This runs at app startup when:
 *   1. We are inside the Tauri shell, AND
 *   2. The migration flag has not been set yet.
 */

import * as backend from '../services/tauri-backend';
import { isTauri } from '../services/tauri-backend';

const MIGRATION_FLAG = 'zed_tauri_migration_complete';

// localStorage keys used by the old MVP
const LS_KEYS = {
  projects: 'zed_projects',
  threads: 'zed_project_threads',
  messages: 'zed_project_messages',
  documents: 'zed_project_documents',
  chats: 'zed_chats',
  apiKeysV2: 'zed_api_keys_v2',
  apiKeysV1: 'zed_api_keys',
  attachments: 'zed_attachments',
  attachmentCache: 'zed_attachment_cache',
  attachmentSettings: 'zed_attachment_settings',
  migrationComplete: 'zed_migration_complete',
};

export interface MigrationResult {
  migrated: boolean;
  projectsCount: number;
  threadsCount: number;
  messagesCount: number;
  apiKeysMigrated: string[];
  errors: string[];
}

/**
 * Check if migration is needed and run it if so.
 * Safe to call multiple times — it's idempotent.
 */
export async function runTauriMigrationIfNeeded(): Promise<MigrationResult> {
  const result: MigrationResult = {
    migrated: false,
    projectsCount: 0,
    threadsCount: 0,
    messagesCount: 0,
    apiKeysMigrated: [],
    errors: [],
  };

  if (!isTauri()) {
    return result; // Not in Tauri — nothing to do
  }

  // Check if already migrated
  if (localStorage.getItem(MIGRATION_FLAG) === 'true') {
    return result;
  }

  // Check if the Rust backend already has data (e.g. from a previous partial migration)
  try {
    const existingProjects = await backend.listProjects();
    if (existingProjects.length > 0) {
      console.log('[TauriMigration] Backend already has data, marking migration complete');
      localStorage.setItem(MIGRATION_FLAG, 'true');
      return result;
    }
  } catch (err) {
    result.errors.push(`Failed to check existing projects: ${err}`);
    return result;
  }

  console.log('[TauriMigration] Starting migration from localStorage to Tauri backend...');

  // ── 1. Migrate API keys ──
  await migrateApiKeys(result);

  // ── 2. Migrate projects + threads + messages ──
  await migrateProjectData(result);

  // ── 3. Mark migration complete ──
  if (result.errors.length === 0) {
    localStorage.setItem(MIGRATION_FLAG, 'true');
    result.migrated = true;
    console.log('[TauriMigration] Migration complete:', result);
  } else {
    console.warn('[TauriMigration] Migration completed with errors:', result.errors);
    // Still mark as complete to avoid re-running on every startup
    localStorage.setItem(MIGRATION_FLAG, 'true');
    result.migrated = true;
  }

  return result;
}

// ── API key migration ──

async function migrateApiKeys(result: MigrationResult): Promise<void> {
  try {
    // Try V2 format first (base64-encoded JSON)
    const v2Data = localStorage.getItem(LS_KEYS.apiKeysV2);
    if (v2Data) {
      try {
        const decoded = JSON.parse(atob(v2Data));
        for (const provider of ['openai', 'anthropic', 'google'] as const) {
          const config = decoded[provider];
          if (config?.key && config.key.length > 0) {
            await backend.setApiKey(provider, config.key);
            result.apiKeysMigrated.push(provider);
            console.log(`[TauriMigration] Migrated API key for ${provider}`);
          }
        }
      } catch (err) {
        result.errors.push(`Failed to parse V2 API keys: ${err}`);
      }
    }

    // Try V1 format (also base64-encoded JSON, different structure)
    const v1Data = localStorage.getItem(LS_KEYS.apiKeysV1);
    if (v1Data && result.apiKeysMigrated.length === 0) {
      try {
        const decoded = JSON.parse(atob(v1Data));
        for (const [provider, key] of Object.entries(decoded)) {
          if (
            typeof key === 'string' &&
            key.length > 0 &&
            !provider.startsWith('attachment_cache_')
          ) {
            await backend.setApiKey(provider, key);
            result.apiKeysMigrated.push(provider);
            console.log(`[TauriMigration] Migrated V1 API key for ${provider}`);
          }
        }
      } catch (err) {
        result.errors.push(`Failed to parse V1 API keys: ${err}`);
      }
    }
  } catch (err) {
    result.errors.push(`API key migration failed: ${err}`);
  }
}

// ── Project data migration ──

async function migrateProjectData(result: MigrationResult): Promise<void> {
  try {
    // Read all localStorage data
    const projectsRaw = localStorage.getItem(LS_KEYS.projects);
    const threadsRaw = localStorage.getItem(LS_KEYS.threads);
    const messagesRaw = localStorage.getItem(LS_KEYS.messages);

    const lsProjects: any[] = projectsRaw ? JSON.parse(projectsRaw) : [];
    const lsThreads: any[] = threadsRaw ? JSON.parse(threadsRaw) : [];
    const lsMessages: any[] = messagesRaw ? JSON.parse(messagesRaw) : [];

    if (lsProjects.length === 0) {
      // No project data — check for legacy chats
      const chatsRaw = localStorage.getItem(LS_KEYS.chats);
      const legacyChats: any[] = chatsRaw ? JSON.parse(chatsRaw) : [];

      if (legacyChats.length > 0) {
        console.log(`[TauriMigration] Migrating ${legacyChats.length} legacy chats`);
        await migrateLegacyChats(legacyChats, result);
      } else {
        // No data at all — create a default project
        console.log('[TauriMigration] No existing data, creating default project');
        await backend.createProject('General');
        result.projectsCount = 1;
      }
      return;
    }

    // Map old project IDs → new project IDs
    const projectIdMap = new Map<string, string>();
    const threadIdMap = new Map<string, string>();

    // Migrate projects
    for (const lsProject of lsProjects) {
      try {
        const newProject = await backend.createProject(lsProject.name || 'Untitled');

        // Migrate project settings
        const settings: Record<string, any> = {};
        for (const key of [
          'chat_provider', 'chat_model', 'chat_temperature',
          'system_prompt', 'chat_mode', 'rag_enabled',
          'similarity_threshold', 'top_n', 'vector_search_mode',
        ]) {
          if (lsProject[key] !== undefined) {
            settings[key] = lsProject[key];
          }
        }
        if (Object.keys(settings).length > 0) {
          await backend.updateProject(newProject.id, undefined, JSON.stringify(settings));
        }

        projectIdMap.set(lsProject.id, newProject.id);
        result.projectsCount++;
      } catch (err) {
        result.errors.push(`Failed to migrate project '${lsProject.name}': ${err}`);
      }
    }

    // Migrate threads
    for (const lsThread of lsThreads) {
      const newProjectId = projectIdMap.get(lsThread.project_id);
      if (!newProjectId) continue;

      try {
        const newThread = await backend.createThread(newProjectId, lsThread.name || 'Main');
        threadIdMap.set(lsThread.id, newThread.id);
        result.threadsCount++;
      } catch (err) {
        result.errors.push(`Failed to migrate thread '${lsThread.name}': ${err}`);
      }
    }

    // Migrate messages (sorted by created_at to preserve order)
    const sortedMessages = [...lsMessages].sort(
      (a, b) => (a.created_at || 0) - (b.created_at || 0),
    );

    for (const lsMsg of sortedMessages) {
      const newProjectId = projectIdMap.get(lsMsg.project_id);
      if (!newProjectId) continue;

      const newThreadId = lsMsg.thread_id
        ? threadIdMap.get(lsMsg.thread_id)
        : undefined;

      try {
        await backend.saveMessage({
          project_id: newProjectId,
          thread_id: newThreadId,
          role: lsMsg.role || 'user',
          content: lsMsg.content || '',
          include_in_context: lsMsg.include_in_context !== false,
        });
        result.messagesCount++;
      } catch (err) {
        result.errors.push(`Failed to migrate message: ${err}`);
      }
    }
  } catch (err) {
    result.errors.push(`Project data migration failed: ${err}`);
  }
}

// ── Legacy chat migration (pre-project era) ──

async function migrateLegacyChats(
  chats: any[],
  result: MigrationResult,
): Promise<void> {
  try {
    const defaultProject = await backend.createProject('General');
    result.projectsCount++;

    // Get the default thread that was auto-created with the project
    const threads = await backend.listThreads(defaultProject.id);
    const defaultThread = threads[0];
    if (defaultThread) {
      result.threadsCount++;
    }

    for (const chat of chats) {
      for (const msg of chat.messages || []) {
        try {
          await backend.saveMessage({
            project_id: defaultProject.id,
            thread_id: defaultThread?.id,
            role: msg.role || 'user',
            content: msg.content || '',
            include_in_context: true,
          });
          result.messagesCount++;
        } catch (err) {
          result.errors.push(`Failed to migrate legacy message: ${err}`);
        }
      }
    }
  } catch (err) {
    result.errors.push(`Legacy chat migration failed: ${err}`);
  }
}

/**
 * Clear all legacy localStorage keys after successful migration.
 * Call this explicitly after confirming the migration was successful.
 */
export function clearLegacyLocalStorage(): void {
  for (const key of Object.values(LS_KEYS)) {
    if (key !== MIGRATION_FLAG) {
      localStorage.removeItem(key);
    }
  }
  console.log('[TauriMigration] Legacy localStorage data cleared');
}
