use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub id: String,
    pub project_id: String,
    pub thread_id: Option<String>,
    pub attachment_id: Option<String>,
    pub filename: String,
    pub filetype: String,
    pub extracted_text: Option<String>,
    pub char_count: i64,
    pub token_count: i64,
    pub embedding_status: String,
    pub pinned: bool,
    pub watched: bool,
    pub created_at: i64,
    pub indexed_at: Option<i64>,
}

/// Create a new document record.
pub fn create_document(
    conn: &Connection,
    project_id: &str,
    thread_id: Option<&str>,
    attachment_id: Option<&str>,
    filename: &str,
    filetype: &str,
    extracted_text: Option<&str>,
    char_count: i64,
    token_count: i64,
) -> Result<Document, DbError> {
    let id = format!("doc_{}", uuid::Uuid::new_v4());
    let now = chrono::Utc::now().timestamp_millis();

    conn.execute(
        "INSERT INTO documents (id, project_id, thread_id, attachment_id, filename, filetype,
         extracted_text, char_count, token_count, embedding_status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending', ?10)",
        params![
            id,
            project_id,
            thread_id,
            attachment_id,
            filename,
            filetype,
            extracted_text,
            char_count,
            token_count,
            now,
        ],
    )?;

    Ok(Document {
        id,
        project_id: project_id.to_string(),
        thread_id: thread_id.map(String::from),
        attachment_id: attachment_id.map(String::from),
        filename: filename.to_string(),
        filetype: filetype.to_string(),
        extracted_text: extracted_text.map(String::from),
        char_count,
        token_count,
        embedding_status: "pending".to_string(),
        pinned: false,
        watched: false,
        created_at: now,
        indexed_at: None,
    })
}

/// List all documents for a project.
pub fn list_documents(conn: &Connection, project_id: &str) -> Result<Vec<Document>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, project_id, thread_id, attachment_id, filename, filetype,
                extracted_text, char_count, token_count, embedding_status,
                pinned, watched, created_at, indexed_at
         FROM documents WHERE project_id = ?1
         ORDER BY created_at DESC",
    )?;

    let rows = stmt.query_map(params![project_id], |row| {
        Ok(Document {
            id: row.get(0)?,
            project_id: row.get(1)?,
            thread_id: row.get(2)?,
            attachment_id: row.get(3)?,
            filename: row.get(4)?,
            filetype: row.get(5)?,
            extracted_text: row.get(6)?,
            char_count: row.get(7)?,
            token_count: row.get(8)?,
            embedding_status: row.get(9)?,
            pinned: row.get::<_, i64>(10)? != 0,
            watched: row.get::<_, i64>(11)? != 0,
            created_at: row.get(12)?,
            indexed_at: row.get(13)?,
        })
    })?;

    let mut docs = Vec::new();
    for row in rows {
        docs.push(row?);
    }
    Ok(docs)
}

/// Get a single document by ID.
pub fn get_document(conn: &Connection, document_id: &str) -> Result<Option<Document>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, project_id, thread_id, attachment_id, filename, filetype,
                extracted_text, char_count, token_count, embedding_status,
                pinned, watched, created_at, indexed_at
         FROM documents WHERE id = ?1",
    )?;

    let mut rows = stmt.query_map(params![document_id], |row| {
        Ok(Document {
            id: row.get(0)?,
            project_id: row.get(1)?,
            thread_id: row.get(2)?,
            attachment_id: row.get(3)?,
            filename: row.get(4)?,
            filetype: row.get(5)?,
            extracted_text: row.get(6)?,
            char_count: row.get(7)?,
            token_count: row.get(8)?,
            embedding_status: row.get(9)?,
            pinned: row.get::<_, i64>(10)? != 0,
            watched: row.get::<_, i64>(11)? != 0,
            created_at: row.get(12)?,
            indexed_at: row.get(13)?,
        })
    })?;

    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

/// Update a document's embedding status.
pub fn update_embedding_status(
    conn: &Connection,
    document_id: &str,
    status: &str,
) -> Result<(), DbError> {
    let indexed_at = if status == "indexed" {
        Some(chrono::Utc::now().timestamp_millis())
    } else {
        None
    };

    conn.execute(
        "UPDATE documents SET embedding_status = ?1, indexed_at = ?2 WHERE id = ?3",
        params![status, indexed_at, document_id],
    )?;
    Ok(())
}

/// Update a document's pinned status.
pub fn set_document_pinned(
    conn: &Connection,
    document_id: &str,
    pinned: bool,
) -> Result<(), DbError> {
    conn.execute(
        "UPDATE documents SET pinned = ?1 WHERE id = ?2",
        params![pinned as i64, document_id],
    )?;
    Ok(())
}

/// Update a document's watched status.
pub fn set_document_watched(
    conn: &Connection,
    document_id: &str,
    watched: bool,
) -> Result<(), DbError> {
    conn.execute(
        "UPDATE documents SET watched = ?1 WHERE id = ?2",
        params![watched as i64, document_id],
    )?;
    Ok(())
}

/// Delete a document and its chunks (cascade).
pub fn delete_document(conn: &Connection, document_id: &str) -> Result<(), DbError> {
    conn.execute("DELETE FROM documents WHERE id = ?1", params![document_id])?;
    Ok(())
}

/// Delete all documents for a project.
pub fn delete_project_documents(conn: &Connection, project_id: &str) -> Result<(), DbError> {
    conn.execute(
        "DELETE FROM documents WHERE project_id = ?1",
        params![project_id],
    )?;
    Ok(())
}
