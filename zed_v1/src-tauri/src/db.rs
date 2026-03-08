use std::path::Path;

use rusqlite::{params, Connection};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum DbError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Migration failed at version {version}: {reason}")]
    Migration { version: u32, reason: String },
}

/// Current schema version. Bump this when adding new migrations.
const CURRENT_VERSION: u32 = 1;

/// Open (or create) the database at `path` and run any pending migrations.
pub fn open_and_migrate(path: &Path) -> Result<Connection, DbError> {
    let conn = Connection::open(path)?;

    // Enable WAL mode for better concurrent read performance
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;
    // Enable foreign keys
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;

    migrate(&conn)?;
    Ok(conn)
}

/// Run all pending migrations up to CURRENT_VERSION.
pub fn migrate(conn: &Connection) -> Result<(), DbError> {
    // Ensure the version tracking table exists
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_version (
            version  INTEGER PRIMARY KEY,
            applied_at INTEGER NOT NULL
        );"
    )?;

    let current: u32 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_version",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if current < 1 {
        apply_v1(conn)?;
    }

    // Future migrations:
    // if current < 2 { apply_v2(conn)?; }

    Ok(())
}

/// V1: Initial schema — projects, threads, messages, attachments.
fn apply_v1(conn: &Connection) -> Result<(), DbError> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS projects (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            slug        TEXT NOT NULL UNIQUE,
            settings    TEXT,
            created_at  INTEGER NOT NULL,
            updated_at  INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS threads (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            name        TEXT NOT NULL,
            slug        TEXT NOT NULL,
            created_at  INTEGER NOT NULL,
            updated_at  INTEGER NOT NULL,
            UNIQUE(project_id, slug)
        );

        CREATE TABLE IF NOT EXISTS messages (
            id                  TEXT PRIMARY KEY,
            project_id          TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            thread_id           TEXT REFERENCES threads(id) ON DELETE SET NULL,
            role                TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
            content             TEXT NOT NULL,
            include_in_context  INTEGER NOT NULL DEFAULT 1,
            created_at          INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS attachments (
            id          TEXT PRIMARY KEY,
            project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            filename    TEXT NOT NULL,
            mime_type   TEXT NOT NULL,
            size_bytes  INTEGER NOT NULL,
            disk_path   TEXT NOT NULL,
            metadata    TEXT,
            created_at  INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_threads_project
            ON threads(project_id, updated_at);
        CREATE INDEX IF NOT EXISTS idx_messages_project_thread
            ON messages(project_id, thread_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_attachments_project
            ON attachments(project_id);
        CREATE INDEX IF NOT EXISTS idx_projects_slug
            ON projects(slug);
        "
    )?;

    let now = chrono::Utc::now().timestamp();
    conn.execute(
        "INSERT INTO schema_version (version, applied_at) VALUES (?1, ?2)",
        params![1_i64, now],
    )?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn in_memory() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
        migrate(&conn).unwrap();
        conn
    }

    #[test]
    fn migration_creates_tables() {
        let conn = in_memory();

        // Verify all tables exist
        let tables: Vec<String> = conn
            .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .filter_map(|r| r.ok())
            .collect();

        assert!(tables.contains(&"projects".to_string()));
        assert!(tables.contains(&"threads".to_string()));
        assert!(tables.contains(&"messages".to_string()));
        assert!(tables.contains(&"attachments".to_string()));
        assert!(tables.contains(&"schema_version".to_string()));
    }

    #[test]
    fn migration_is_idempotent() {
        let conn = in_memory();
        // Running migrate again should not fail
        migrate(&conn).unwrap();

        let version: u32 = conn
            .query_row("SELECT MAX(version) FROM schema_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 1);
    }

    #[test]
    fn foreign_keys_enforced() {
        let conn = in_memory();

        let result = conn.execute(
            "INSERT INTO threads (id, project_id, name, slug, created_at, updated_at)
             VALUES ('t1', 'nonexistent', 'test', 'test', 0, 0)",
            [],
        );
        assert!(result.is_err(), "FK constraint should reject orphan thread");
    }

    #[test]
    fn cascade_delete_project() {
        let conn = in_memory();
        let now = 1000i64;

        conn.execute(
            "INSERT INTO projects (id, name, slug, created_at, updated_at) VALUES ('p1','Test','test',?1,?1)",
            params![now],
        ).unwrap();

        conn.execute(
            "INSERT INTO threads (id, project_id, name, slug, created_at, updated_at) VALUES ('t1','p1','Main','main',?1,?1)",
            params![now],
        ).unwrap();

        conn.execute(
            "INSERT INTO messages (id, project_id, thread_id, role, content, created_at) VALUES ('m1','p1','t1','user','hello',?1)",
            params![now],
        ).unwrap();

        conn.execute("DELETE FROM projects WHERE id='p1'", []).unwrap();

        let thread_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM threads", [], |r| r.get(0))
            .unwrap();
        assert_eq!(thread_count, 0);
    }
}
