use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Thread {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub slug: String,
    pub created_at: i64,
    pub updated_at: i64,
}

fn generate_slug(name: &str) -> String {
    let base: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect::<String>();
    let base = base.trim_matches('-').to_string();
    let ts = chrono::Utc::now().timestamp_millis();
    format!("{}-{}", base, ts)
}

pub fn create_thread(conn: &Connection, project_id: &str, name: &str) -> Result<Thread, DbError> {
    let id = format!("thread_{}", uuid::Uuid::new_v4());
    let slug = generate_slug(name);
    let now = chrono::Utc::now().timestamp_millis();

    conn.execute(
        "INSERT INTO threads (id, project_id, name, slug, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, project_id, name, slug, now, now],
    )?;

    Ok(Thread {
        id,
        project_id: project_id.to_string(),
        name: name.to_string(),
        slug,
        created_at: now,
        updated_at: now,
    })
}

pub fn list_threads(conn: &Connection, project_id: &str) -> Result<Vec<Thread>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, project_id, name, slug, created_at, updated_at
         FROM threads WHERE project_id = ?1 ORDER BY updated_at DESC",
    )?;

    let rows = stmt.query_map(params![project_id], |row| {
        Ok(Thread {
            id: row.get(0)?,
            project_id: row.get(1)?,
            name: row.get(2)?,
            slug: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;

    let mut threads = Vec::new();
    for row in rows {
        threads.push(row?);
    }
    Ok(threads)
}

pub fn rename_thread(conn: &Connection, thread_id: &str, new_name: &str) -> Result<(), DbError> {
    let now = chrono::Utc::now().timestamp_millis();
    let new_slug = generate_slug(new_name);
    
    conn.execute(
        "UPDATE threads SET name = ?1, slug = ?2, updated_at = ?3 WHERE id = ?4",
        params![new_name, new_slug, now, thread_id],
    )?;
    Ok(())
}

pub fn delete_thread(conn: &Connection, thread_id: &str) -> Result<(), DbError> {
    conn.execute("DELETE FROM threads WHERE id = ?1", params![thread_id])?;
    Ok(())
}
