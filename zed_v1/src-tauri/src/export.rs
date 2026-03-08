use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::path::Path;

use crate::db::DbError;
use crate::storage::{messages, projects, threads};

/// CSV export helper
fn escape_csv_field(field: &str) -> String {
    if field.contains(',') || field.contains('"') || field.contains('\n') {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_string()
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportedThread {
    pub thread: threads::Thread,
    pub messages: Vec<messages::Message>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExportedProject {
    pub project: projects::Project,
    pub threads: Vec<ExportedThread>,
}

/// Export a single thread with all its messages
pub fn export_thread(conn: &Connection, thread_id: &str) -> Result<ExportedThread, DbError> {
    // Get thread metadata
    let thread = conn.query_row(
        "SELECT id, project_id, name, slug, created_at, updated_at FROM threads WHERE id = ?1",
        [thread_id],
        |row| {
            Ok(threads::Thread {
                id: row.get(0)?,
                project_id: row.get(1)?,
                name: row.get(2)?,
                slug: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )?;

    // Get all messages in the thread
    let messages = messages::list_messages(conn, thread_id)?;

    Ok(ExportedThread { thread, messages })
}

/// Export all threads in a project
pub fn export_project(conn: &Connection, project_id: &str) -> Result<ExportedProject, DbError> {
    // Get project metadata
    let project = projects::get_project(conn, project_id)?
        .ok_or_else(|| rusqlite::Error::QueryReturnedNoRows)?;

    // Get all threads in the project
    let thread_list = threads::list_threads(conn, project_id)?;

    // Export each thread with its messages
    let mut exported_threads = Vec::new();
    for thread in thread_list {
        let messages = messages::list_messages(conn, &thread.id)?;
        exported_threads.push(ExportedThread {
            thread,
            messages,
        });
    }

    Ok(ExportedProject {
        project,
        threads: exported_threads,
    })
}

/// Export thread to JSON file
pub fn export_thread_to_file(
    conn: &Connection,
    thread_id: &str,
    output_path: &Path,
) -> Result<(), DbError> {
    let exported = export_thread(conn, thread_id)?;
    let json = serde_json::to_string_pretty(&exported)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    
    std::fs::write(output_path, json)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    
    Ok(())
}

/// Export project to JSON file
pub fn export_project_to_file(
    conn: &Connection,
    project_id: &str,
    output_path: &Path,
) -> Result<(), DbError> {
    let exported = export_project(conn, project_id)?;
    let json = serde_json::to_string_pretty(&exported)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    
    std::fs::write(output_path, json)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    
    Ok(())
}

/// Export thread to CSV format
pub fn export_thread_csv(conn: &Connection, thread_id: &str) -> Result<String, DbError> {
    let exported = export_thread(conn, thread_id)?;
    
    let mut csv = String::new();
    // CSV Header
    csv.push_str("Thread Name,Message ID,Role,Content,Timestamp\n");
    
    // CSV Rows
    for msg in &exported.messages {
        let timestamp = chrono::DateTime::from_timestamp_millis(msg.created_at)
            .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
            .unwrap_or_else(|| msg.created_at.to_string());
        
        csv.push_str(&format!(
            "{},{},{},{},{}\n",
            escape_csv_field(&exported.thread.name),
            escape_csv_field(&msg.id),
            escape_csv_field(&msg.role),
            escape_csv_field(&msg.content),
            escape_csv_field(&timestamp)
        ));
    }
    
    Ok(csv)
}

/// Export project to CSV format (all threads and messages)
pub fn export_project_csv(conn: &Connection, project_id: &str) -> Result<String, DbError> {
    let exported = export_project(conn, project_id)?;
    
    let mut csv = String::new();
    // CSV Header
    csv.push_str("Project Name,Thread Name,Message ID,Role,Content,Timestamp\n");
    
    // CSV Rows
    for thread_data in &exported.threads {
        for msg in &thread_data.messages {
            let timestamp = chrono::DateTime::from_timestamp_millis(msg.created_at)
                .map(|dt| dt.format("%Y-%m-%d %H:%M:%S").to_string())
                .unwrap_or_else(|| msg.created_at.to_string());
            
            csv.push_str(&format!(
                "{},{},{},{},{},{}\n",
                escape_csv_field(&exported.project.name),
                escape_csv_field(&thread_data.thread.name),
                escape_csv_field(&msg.id),
                escape_csv_field(&msg.role),
                escape_csv_field(&msg.content),
                escape_csv_field(&timestamp)
            ));
        }
    }
    
    Ok(csv)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn setup_test_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
        db::migrate(&conn).unwrap();
        conn
    }

    #[test]
    fn test_export_thread() {
        let conn = setup_test_db();
        
        // Create test data
        let project = projects::create_project(&conn, "Test Project").unwrap();
        let thread = threads::create_thread(&conn, &project.id, "Test Thread").unwrap();
        messages::save_message(&conn, &project.id, Some(&thread.id), "user", "Hello", true).unwrap();
        messages::save_message(&conn, &project.id, Some(&thread.id), "assistant", "Hi there", true).unwrap();

        // Export
        let exported = export_thread(&conn, &thread.id).unwrap();
        
        assert_eq!(exported.thread.id, thread.id);
        assert_eq!(exported.messages.len(), 2);
        assert_eq!(exported.messages[0].content, "Hello");
        assert_eq!(exported.messages[1].content, "Hi there");
    }

    #[test]
    fn test_export_project() {
        let conn = setup_test_db();
        
        // Create test data
        let project = projects::create_project(&conn, "Test Project").unwrap();
        let thread1 = threads::create_thread(&conn, &project.id, "Thread 1").unwrap();
        let thread2 = threads::create_thread(&conn, &project.id, "Thread 2").unwrap();
        messages::save_message(&conn, &project.id, Some(&thread1.id), "user", "Message 1", true).unwrap();
        messages::save_message(&conn, &project.id, Some(&thread2.id), "user", "Message 2", true).unwrap();

        // Export
        let exported = export_project(&conn, &project.id).unwrap();
        
        assert_eq!(exported.project.id, project.id);
        assert_eq!(exported.threads.len(), 2);
        assert_eq!(exported.threads[0].messages.len(), 1);
        assert_eq!(exported.threads[1].messages.len(), 1);
    }

    #[test]
    fn test_export_thread_csv() {
        let conn = setup_test_db();
        
        let project = projects::create_project(&conn, "Test Project").unwrap();
        let thread = threads::create_thread(&conn, &project.id, "Test Thread").unwrap();
        messages::save_message(&conn, &project.id, Some(&thread.id), "user", "Hello, world!", true).unwrap();
        messages::save_message(&conn, &project.id, Some(&thread.id), "assistant", "Hi there!", true).unwrap();

        let csv = export_thread_csv(&conn, &thread.id).unwrap();
        
        assert!(csv.contains("Thread Name,Message ID,Role,Content,Timestamp"));
        assert!(csv.contains("Test Thread"));
        assert!(csv.contains("user"));
        assert!(csv.contains("assistant"));
        assert!(csv.contains("Hello, world!"));
        assert!(csv.contains("Hi there!"));
    }

    #[test]
    fn test_export_project_csv() {
        let conn = setup_test_db();
        
        let project = projects::create_project(&conn, "My Project").unwrap();
        let thread1 = threads::create_thread(&conn, &project.id, "Thread 1").unwrap();
        let thread2 = threads::create_thread(&conn, &project.id, "Thread 2").unwrap();
        messages::save_message(&conn, &project.id, Some(&thread1.id), "user", "Message 1", true).unwrap();
        messages::save_message(&conn, &project.id, Some(&thread2.id), "user", "Message 2", true).unwrap();

        let csv = export_project_csv(&conn, &project.id).unwrap();
        
        assert!(csv.contains("Project Name,Thread Name,Message ID,Role,Content,Timestamp"));
        assert!(csv.contains("My Project"));
        assert!(csv.contains("Thread 1"));
        assert!(csv.contains("Thread 2"));
        assert!(csv.contains("Message 1"));
        assert!(csv.contains("Message 2"));
    }

    #[test]
    fn test_csv_escaping() {
        let field_with_comma = "Hello, world";
        let field_with_quotes = "She said \"hello\"";
        let field_with_newline = "Line 1\nLine 2";
        
        assert_eq!(escape_csv_field(field_with_comma), "\"Hello, world\"");
        assert_eq!(escape_csv_field(field_with_quotes), "\"She said \"\"hello\"\"\"");
        assert_eq!(escape_csv_field(field_with_newline), "\"Line 1\nLine 2\"");
    }
}
