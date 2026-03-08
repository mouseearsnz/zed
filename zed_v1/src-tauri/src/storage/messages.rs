use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: String,
    pub project_id: String,
    pub thread_id: Option<String>,
    pub role: String,
    pub content: String,
    pub include_in_context: bool,
    pub created_at: i64,
}

pub fn save_message(
    conn: &Connection,
    project_id: &str,
    thread_id: Option<&str>,
    role: &str,
    content: &str,
    include_in_context: bool,
) -> Result<Message, DbError> {
    let id = format!("msg_{}", uuid::Uuid::new_v4());
    let now = chrono::Utc::now().timestamp_millis();

    conn.execute(
        "INSERT INTO messages (id, project_id, thread_id, role, content, include_in_context, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            id,
            project_id,
            thread_id,
            role,
            content,
            include_in_context as i32,
            now
        ],
    )?;

    // Touch the parent thread's updated_at
    if let Some(tid) = thread_id {
        conn.execute(
            "UPDATE threads SET updated_at = ?1 WHERE id = ?2",
            params![now, tid],
        )?;
    }

    Ok(Message {
        id,
        project_id: project_id.to_string(),
        thread_id: thread_id.map(|s| s.to_string()),
        role: role.to_string(),
        content: content.to_string(),
        include_in_context,
        created_at: now,
    })
}

pub fn list_messages(
    conn: &Connection,
    thread_id: &str,
) -> Result<Vec<Message>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, project_id, thread_id, role, content, include_in_context, created_at
         FROM messages WHERE thread_id = ?1 ORDER BY created_at ASC",
    )?;

    let rows = stmt.query_map(params![thread_id], |row| {
        Ok(Message {
            id: row.get(0)?,
            project_id: row.get(1)?,
            thread_id: row.get(2)?,
            role: row.get(3)?,
            content: row.get(4)?,
            include_in_context: row.get::<_, i32>(5)? != 0,
            created_at: row.get(6)?,
        })
    })?;

    let mut messages = Vec::new();
    for row in rows {
        messages.push(row?);
    }
    Ok(messages)
}

pub fn update_message_included(
    conn: &Connection,
    message_id: &str,
    include_in_context: bool,
) -> Result<(), DbError> {
    conn.execute(
        "UPDATE messages SET include_in_context = ?1 WHERE id = ?2",
        params![include_in_context as i32, message_id],
    )?;
    Ok(())
}

pub fn clear_thread_messages(conn: &Connection, thread_id: &str) -> Result<(), DbError> {
    conn.execute("DELETE FROM messages WHERE thread_id = ?1", params![thread_id])?;
    Ok(())
}

pub fn delete_message(conn: &Connection, message_id: &str) -> Result<(), DbError> {
    conn.execute("DELETE FROM messages WHERE id = ?1", params![message_id])?;
    Ok(())
}
