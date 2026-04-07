mod backup;
mod chunking;
mod commands;
mod db;
mod embeddings;
mod encryption;
mod error_recovery;
mod export;
mod key_management;
mod logger;
mod paths;
mod rate_limiter;
mod storage;
mod transcription;

use commands::AppState;
use std::sync::Mutex;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Resolve canonical directories
    let app_paths = paths::AppPaths::resolve().expect("Failed to resolve app directories");
    app_paths.ensure_dirs().expect("Failed to create app directories");

    // Initialize logging
    logger::init_default_logger(&app_paths.data_dir)
        .expect("Failed to initialize logger");
    log::info!("Application starting...");

    // Perform startup health checks and recovery if needed
    if let Err(e) = error_recovery::startup_health_check(&app_paths.db_path()) {
        log::error!("Startup health check failed: {}", e);
        panic!("Critical: Database health check failed. Please restore from backup or contact support.");
    }

    // Open (or create) the SQLite database and run migrations
    let conn = db::open_and_migrate(&app_paths.db_path())
        .expect("Failed to open/migrate database");

    // Load or create the Data Encryption Key from the OS keychain
    let dek = match key_management::get_or_create_dek() {
        Ok(key) => key,
        Err(e) => {
            log::error!("Failed to access OS keychain: {}", e);
            error_recovery::keychain_fallback_warning();
            // Generate a session-only key as fallback (won't persist)
            let mut session_key = [0u8; 32];
            rand::RngCore::fill_bytes(&mut rand::rngs::OsRng, &mut session_key);
            log::warn!("Using session-only encryption key. Data will not be accessible after restart.");
            session_key
        }
    };

    let state = AppState {
        db: Mutex::new(conn),
        paths: app_paths,
        dek,
        rate_limiter: rate_limiter::RateLimiter::new(),
        embedding_model: Mutex::new(None),
        transcription_model: transcription::TranscriptionModel::new(),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_app_paths,
            commands::set_api_key,
            commands::get_api_key,
            commands::delete_api_key,
            commands::create_project,
            commands::list_projects,
            commands::get_project,
            commands::update_project,
            commands::delete_project,
            commands::create_thread,
            commands::list_threads,
            commands::rename_thread,
            commands::delete_thread,
            commands::save_message,
            commands::list_messages,
            commands::update_message_included,
            commands::clear_thread_messages,
            commands::save_attachment,
            commands::list_attachments,
            commands::read_attachment,
            commands::delete_attachment,
            commands::export_thread_json,
            commands::export_project_json,
            commands::export_thread_csv,
            commands::export_project_csv,
            commands::create_backup,
            commands::list_backups,
            commands::restore_backup,
            commands::cleanup_old_backups,
            commands::create_document,
            commands::list_documents,
            commands::get_document,
            commands::update_document_status,
            commands::set_doc_pinned,
            commands::set_doc_watched,
            commands::delete_document,
            commands::search_chunks,
            commands::hybrid_search_chunks,
            commands::count_project_chunks,
            commands::check_rate_limit,
            commands::embed_query,
            commands::index_document,
            commands::index_conversation_summary,
            commands::transcribe_audio,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
