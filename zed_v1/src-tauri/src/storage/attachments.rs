use std::fs;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;
use crate::encryption;
use crate::paths::AppPaths;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentMeta {
    pub id: String,
    pub project_id: String,
    pub filename: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub disk_path: String, // relative path under attachments/
    pub metadata: Option<String>, // JSON
    pub created_at: i64,
}

#[derive(thiserror::Error, Debug)]
pub enum AttachmentError {
    #[error("DB error: {0}")]
    Db(#[from] DbError),
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Encryption error: {0}")]
    Crypto(#[from] encryption::CryptoError),
}

/// Save an attachment: encrypt the file bytes to disk and record metadata in the DB.
pub fn save_attachment(
    conn: &Connection,
    paths: &AppPaths,
    dek: &[u8; 32],
    project_id: &str,
    filename: &str,
    mime_type: &str,
    data: &[u8],
    metadata_json: Option<&str>,
) -> Result<AttachmentMeta, AttachmentError> {
    let id = format!("att_{}", uuid::Uuid::new_v4());
    let now = chrono::Utc::now().timestamp_millis();

    // Encrypt the file content
    let encrypted = encryption::encrypt(dek, data)?;

    // Write to disk: attachments/{project_id}/{id}.enc
    let project_dir = paths.project_attachments_dir(project_id);
    fs::create_dir_all(&project_dir)?;

    let relative_path = format!("{}/{}.enc", project_id, id);
    let full_path = paths.attachments_dir().join(&relative_path);
    fs::write(&full_path, &encrypted)?;

    // Record metadata in DB
    conn.execute(
        "INSERT INTO attachments (id, project_id, filename, mime_type, size_bytes, disk_path, metadata, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id,
            project_id,
            filename,
            mime_type,
            data.len() as i64,
            relative_path,
            metadata_json,
            now,
        ],
    )?;

    Ok(AttachmentMeta {
        id,
        project_id: project_id.to_string(),
        filename: filename.to_string(),
        mime_type: mime_type.to_string(),
        size_bytes: data.len() as i64,
        disk_path: relative_path,
        metadata: metadata_json.map(|s| s.to_string()),
        created_at: now,
    })
}

/// List attachment metadata for a project.
pub fn list_attachments(
    conn: &Connection,
    project_id: &str,
) -> Result<Vec<AttachmentMeta>, AttachmentError> {
    let mut stmt = conn.prepare(
        "SELECT id, project_id, filename, mime_type, size_bytes, disk_path, metadata, created_at
         FROM attachments WHERE project_id = ?1 ORDER BY created_at DESC",
    )?;

    let rows = stmt.query_map(params![project_id], |row| {
        Ok(AttachmentMeta {
            id: row.get(0)?,
            project_id: row.get(1)?,
            filename: row.get(2)?,
            mime_type: row.get(3)?,
            size_bytes: row.get(4)?,
            disk_path: row.get(5)?,
            metadata: row.get(6)?,
            created_at: row.get(7)?,
        })
    })?;

    let mut attachments = Vec::new();
    for row in rows {
        attachments.push(row?);
    }
    Ok(attachments)
}

/// Read and decrypt an attachment's file content from disk.
pub fn read_attachment_data(
    paths: &AppPaths,
    dek: &[u8; 32],
    disk_path: &str,
) -> Result<Vec<u8>, AttachmentError> {
    let full_path = paths.attachments_dir().join(disk_path);
    let encrypted = fs::read(&full_path)?;
    let plaintext = encryption::decrypt(dek, &encrypted)?;
    Ok(plaintext)
}

/// Delete an attachment: remove the file from disk and the row from the DB.
pub fn delete_attachment(
    conn: &Connection,
    paths: &AppPaths,
    attachment_id: &str,
) -> Result<(), AttachmentError> {
    // Look up disk_path before deleting the row
    let disk_path: Option<String> = conn
        .query_row(
            "SELECT disk_path FROM attachments WHERE id = ?1",
            params![attachment_id],
            |row| row.get(0),
        )
        .ok();

    conn.execute(
        "DELETE FROM attachments WHERE id = ?1",
        params![attachment_id],
    )?;

    // Best-effort file removal
    if let Some(dp) = disk_path {
        let full_path = paths.attachments_dir().join(&dp);
        let _ = fs::remove_file(full_path);
    }

    Ok(())
}
