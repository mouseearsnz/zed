use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::backup;
use crate::encryption;
use crate::export;
use crate::key_management;
use crate::paths::AppPaths;
use crate::rate_limiter::RateLimiter;
use crate::storage::{attachments, messages, projects, threads};

// ── Managed state ──

pub struct AppState {
    pub db: Mutex<Connection>,
    pub paths: AppPaths,
    pub dek: [u8; 32],
    pub rate_limiter: RateLimiter,
}

// ── Serializable response types ──

#[derive(Serialize)]
pub struct AppPathsResponse {
    pub data_dir: String,
    pub config_dir: String,
    pub cache_dir: String,
    pub db_path: String,
    pub attachments_dir: String,
}

// ── Commands ──

#[tauri::command]
pub fn get_app_paths(state: State<'_, AppState>) -> Result<AppPathsResponse, String> {
    let p = &state.paths;
    Ok(AppPathsResponse {
        data_dir: p.data_dir.to_string_lossy().into_owned(),
        config_dir: p.config_dir.to_string_lossy().into_owned(),
        cache_dir: p.cache_dir.to_string_lossy().into_owned(),
        db_path: p.db_path().to_string_lossy().into_owned(),
        attachments_dir: p.attachments_dir().to_string_lossy().into_owned(),
    })
}

// ── API key commands (OS keychain) ──

#[tauri::command]
pub fn set_api_key(provider: String, key: String) -> Result<(), String> {
    key_management::set_api_key(&provider, &key).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_api_key(provider: String) -> Result<Option<String>, String> {
    key_management::get_api_key(&provider).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_api_key(provider: String) -> Result<(), String> {
    key_management::delete_api_key(&provider).map_err(|e| e.to_string())
}

// ── Project commands ──

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    name: String,
) -> Result<projects::Project, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let project = projects::create_project(&conn, &name).map_err(|e| e.to_string())?;

    // Create a default "Main" thread for the new project
    let _ = threads::create_thread(&conn, &project.id, "Main");

    Ok(project)
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<projects::Project>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    projects::list_projects(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_project(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Option<projects::Project>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    projects::get_project(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_project(
    state: State<'_, AppState>,
    project_id: String,
    name: Option<String>,
    settings: Option<String>,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    projects::update_project_settings(
        &conn,
        &project_id,
        name.as_deref(),
        settings.as_deref(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, project_id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;

    // Also clean up attachment files on disk
    if let Ok(atts) = attachments::list_attachments(&conn, &project_id) {
        for att in atts {
            let _ = attachments::delete_attachment(&conn, &state.paths, &att.id);
        }
    }

    projects::delete_project(&conn, &project_id).map_err(|e| e.to_string())
}

// ── Thread commands ──

#[tauri::command]
pub fn create_thread(
    state: State<'_, AppState>,
    project_id: String,
    name: String,
) -> Result<threads::Thread, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    threads::create_thread(&conn, &project_id, &name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_threads(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<threads::Thread>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    threads::list_threads(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rename_thread(
    state: State<'_, AppState>,
    thread_id: String,
    new_name: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    threads::rename_thread(&conn, &thread_id, &new_name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_thread(state: State<'_, AppState>, thread_id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    threads::delete_thread(&conn, &thread_id).map_err(|e| e.to_string())
}

// ── Message commands ──

#[tauri::command]
pub fn save_message(
    state: State<'_, AppState>,
    project_id: String,
    thread_id: Option<String>,
    role: String,
    content: String,
    include_in_context: Option<bool>,
    encrypt: Option<bool>,
) -> Result<messages::Message, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;

    // Optionally encrypt message content before storing
    let final_content = if encrypt.unwrap_or(false) {
        encryption::encrypt_string(&state.dek, &content).map_err(|e| e.to_string())?
    } else {
        content
    };

    messages::save_message(
        &conn,
        &project_id,
        thread_id.as_deref(),
        &role,
        &final_content,
        include_in_context.unwrap_or(true),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_messages(
    state: State<'_, AppState>,
    thread_id: String,
) -> Result<Vec<messages::Message>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    messages::list_messages(&conn, &thread_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_message_included(
    state: State<'_, AppState>,
    message_id: String,
    include_in_context: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    messages::update_message_included(&conn, &message_id, include_in_context)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_thread_messages(
    state: State<'_, AppState>,
    thread_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    messages::clear_thread_messages(&conn, &thread_id).map_err(|e| e.to_string())
}

// ── Attachment commands ──

#[tauri::command]
pub fn save_attachment(
    state: State<'_, AppState>,
    project_id: String,
    filename: String,
    mime_type: String,
    data: Vec<u8>,
    metadata_json: Option<String>,
) -> Result<attachments::AttachmentMeta, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    attachments::save_attachment(
        &conn,
        &state.paths,
        &state.dek,
        &project_id,
        &filename,
        &mime_type,
        &data,
        metadata_json.as_deref(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_attachments(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<attachments::AttachmentMeta>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    attachments::list_attachments(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_attachment(
    state: State<'_, AppState>,
    disk_path: String,
) -> Result<Vec<u8>, String> {
    attachments::read_attachment_data(&state.paths, &state.dek, &disk_path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_attachment(
    state: State<'_, AppState>,
    attachment_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    attachments::delete_attachment(&conn, &state.paths, &attachment_id)
        .map_err(|e| e.to_string())
}

// ── Export commands ──

#[tauri::command]
pub fn export_thread_json(
    state: State<'_, AppState>,
    thread_id: String,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let exported = export::export_thread(&conn, &thread_id).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&exported).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_project_json(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let exported = export::export_project(&conn, &project_id).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&exported).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_thread_csv(
    state: State<'_, AppState>,
    thread_id: String,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    export::export_thread_csv(&conn, &thread_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_project_csv(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    export::export_project_csv(&conn, &project_id).map_err(|e| e.to_string())
}

// ── Backup/Restore commands ──

#[tauri::command]
pub fn create_backup(state: State<'_, AppState>) -> Result<String, String> {
    let backup_dir = state.paths.data_dir.join("backups");
    let backup_path = backup::create_backup(&state.paths.db_path(), &backup_dir)
        .map_err(|e| e.to_string())?;
    
    log::info!("Backup created successfully");
    Ok(backup_path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let backup_dir = state.paths.data_dir.join("backups");
    let backups = backup::list_backups(&backup_dir).map_err(|e| e.to_string())?;
    
    Ok(backups
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

#[tauri::command]
pub fn restore_backup(
    state: State<'_, AppState>,
    backup_path: String,
) -> Result<(), String> {
    let backup_path = std::path::PathBuf::from(backup_path);
    backup::restore_backup(&backup_path, &state.paths.db_path())
        .map_err(|e| e.to_string())?;
    
    log::info!("Backup restored successfully");
    Ok(())
}

#[tauri::command]
pub fn cleanup_old_backups(
    state: State<'_, AppState>,
    keep_count: usize,
) -> Result<usize, String> {
    let backup_dir = state.paths.data_dir.join("backups");
    let deleted = backup::cleanup_old_backups(&backup_dir, keep_count)
        .map_err(|e| e.to_string())?;
    
    log::info!("Cleaned up {} old backups", deleted);
    Ok(deleted)
}

// ── Rate limiting command ──

#[tauri::command]
pub fn check_rate_limit(
    state: State<'_, AppState>,
    provider: String,
) -> Result<bool, String> {
    let allowed = state.rate_limiter.check_rate_limit(&provider);
    
    if !allowed {
        let wait_time = state.rate_limiter.time_until_available(&provider);
        log::warn!(
            "Rate limit exceeded for provider: {}. Wait {} seconds",
            provider,
            wait_time
        );
    }
    
    Ok(allowed)
}
