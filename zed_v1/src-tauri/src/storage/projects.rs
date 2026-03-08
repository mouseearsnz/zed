use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub settings: Option<String>, // JSON blob
    pub created_at: i64,
    pub updated_at: i64,
}

/// Generate a URL-safe slug from a name, appending a timestamp for uniqueness.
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

pub fn create_project(conn: &Connection, name: &str) -> Result<Project, DbError> {
    let id = format!("proj_{}", uuid::Uuid::new_v4());
    let slug = generate_slug(name);
    let now = chrono::Utc::now().timestamp_millis();

    conn.execute(
        "INSERT INTO projects (id, name, slug, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, name, slug, now, now],
    )?;

    Ok(Project {
        id,
        name: name.to_string(),
        slug,
        settings: None,
        created_at: now,
        updated_at: now,
    })
}

pub fn list_projects(conn: &Connection) -> Result<Vec<Project>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, slug, settings, created_at, updated_at FROM projects ORDER BY updated_at DESC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(Project {
            id: row.get(0)?,
            name: row.get(1)?,
            slug: row.get(2)?,
            settings: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;

    let mut projects = Vec::new();
    for row in rows {
        projects.push(row?);
    }
    Ok(projects)
}

pub fn get_project(conn: &Connection, project_id: &str) -> Result<Option<Project>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, slug, settings, created_at, updated_at FROM projects WHERE id = ?1",
    )?;

    let mut rows = stmt.query_map(params![project_id], |row| {
        Ok(Project {
            id: row.get(0)?,
            name: row.get(1)?,
            slug: row.get(2)?,
            settings: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;

    match rows.next() {
        Some(Ok(p)) => Ok(Some(p)),
        Some(Err(e)) => Err(DbError::Sqlite(e)),
        None => Ok(None),
    }
}

pub fn update_project_settings(
    conn: &Connection,
    project_id: &str,
    name: Option<&str>,
    settings: Option<&str>,
) -> Result<(), DbError> {
    let now = chrono::Utc::now().timestamp_millis();

    if let Some(n) = name {
        conn.execute(
            "UPDATE projects SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![n, now, project_id],
        )?;
    }
    if let Some(s) = settings {
        conn.execute(
            "UPDATE projects SET settings = ?1, updated_at = ?2 WHERE id = ?3",
            params![s, now, project_id],
        )?;
    }
    // If neither was provided, just touch updated_at
    if name.is_none() && settings.is_none() {
        conn.execute(
            "UPDATE projects SET updated_at = ?1 WHERE id = ?2",
            params![now, project_id],
        )?;
    }

    Ok(())
}

pub fn delete_project(conn: &Connection, project_id: &str) -> Result<(), DbError> {
    conn.execute("DELETE FROM projects WHERE id = ?1", params![project_id])?;
    Ok(())
}
