use std::sync::Mutex;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::backup;
use crate::chunking;
use crate::embeddings::EmbeddingModel;
use crate::encryption;
use crate::export;
use crate::key_management;
use crate::paths::AppPaths;
use crate::rate_limiter::RateLimiter;
use crate::storage::{attachments, chunks, documents, messages, projects, threads};
use crate::transcription::TranscriptionModel;

// ── Managed state ──

pub struct AppState {
    pub db: Mutex<Connection>,
    pub paths: AppPaths,
    pub dek: [u8; 32],
    pub rate_limiter: RateLimiter,
    pub embedding_model: Mutex<Option<EmbeddingModel>>,
    pub transcription_model: TranscriptionModel,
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

// ── Document commands ──

#[tauri::command]
pub fn create_document(
    state: State<'_, AppState>,
    project_id: String,
    thread_id: Option<String>,
    attachment_id: Option<String>,
    filename: String,
    filetype: String,
    extracted_text: Option<String>,
    char_count: Option<i64>,
    token_count: Option<i64>,
) -> Result<documents::Document, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let chars = char_count.unwrap_or_else(|| {
        extracted_text.as_ref().map(|t| t.len() as i64).unwrap_or(0)
    });
    documents::create_document(
        &conn,
        &project_id,
        thread_id.as_deref(),
        attachment_id.as_deref(),
        &filename,
        &filetype,
        extracted_text.as_deref(),
        chars,
        token_count.unwrap_or(0),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_documents(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<documents::Document>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::list_documents(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_document(
    state: State<'_, AppState>,
    document_id: String,
) -> Result<Option<documents::Document>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::get_document(&conn, &document_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_document_status(
    state: State<'_, AppState>,
    document_id: String,
    status: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::update_embedding_status(&conn, &document_id, &status)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_doc_pinned(
    state: State<'_, AppState>,
    document_id: String,
    pinned: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::set_document_pinned(&conn, &document_id, pinned)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_doc_watched(
    state: State<'_, AppState>,
    document_id: String,
    watched: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::set_document_watched(&conn, &document_id, watched)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_document(
    state: State<'_, AppState>,
    document_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    documents::delete_document(&conn, &document_id).map_err(|e| e.to_string())
}

// ── Chunk commands ──

#[tauri::command]
pub fn search_chunks(
    state: State<'_, AppState>,
    project_id: String,
    query_embedding: Vec<f32>,
    top_k: Option<usize>,
    threshold: Option<f32>,
) -> Result<Vec<chunks::ScoredChunk>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    chunks::search_chunks(
        &conn,
        &project_id,
        &query_embedding,
        top_k.unwrap_or(5),
        threshold.unwrap_or(0.3),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn hybrid_search_chunks(
    state: State<'_, AppState>,
    project_id: String,
    query_text: String,
    query_embedding: Vec<f32>,
    top_k: Option<usize>,
    threshold: Option<f32>,
    semantic_weight: Option<f32>,
) -> Result<Vec<chunks::ScoredChunk>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    chunks::hybrid_search_chunks(
        &conn,
        &project_id,
        &query_text,
        &query_embedding,
        top_k.unwrap_or(5),
        threshold.unwrap_or(0.2),
        semantic_weight.unwrap_or(0.6),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn count_project_chunks(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<i64, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    chunks::count_chunks(&conn, &project_id).map_err(|e| e.to_string())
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

// ── Embedding / RAG commands ──

/// Lazily load the embedding model from the models directory.
/// Returns the model directory path used.
fn ensure_model_loaded(state: &AppState) -> Result<(), String> {
    let mut model_guard = state.embedding_model.lock().map_err(|e| e.to_string())?;
    if model_guard.is_some() {
        return Ok(());
    }

    // Search order:
    // 1. <data_dir>/models/... (user-installed)
    // 2. <exe_dir>/models/... (Tauri bundled resources in production)
    // 3. <CARGO_MANIFEST_DIR>/models/... (dev fallback)
    let mut candidates = vec![
        state.paths.data_dir.join("models/all-MiniLM-L6-v2"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            candidates.push(exe_dir.join("models/all-MiniLM-L6-v2"));
        }
    }
    candidates.push(
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("models/all-MiniLM-L6-v2"),
    );

    for dir in &candidates {
        if dir.join("model.onnx").exists() && dir.join("tokenizer.json").exists() {
            let model = EmbeddingModel::load(dir).map_err(|e| e.to_string())?;
            log::info!("Embedding model loaded from {}", dir.display());
            *model_guard = Some(model);
            return Ok(());
        }
    }

    Err(format!(
        "Embedding model not found. Searched: {:?}",
        candidates.iter().map(|p| p.display().to_string()).collect::<Vec<_>>()
    ))
}

#[tauri::command]
pub fn embed_query(
    state: State<'_, AppState>,
    text: String,
) -> Result<Vec<f32>, String> {
    ensure_model_loaded(&state)?;
    let model_guard = state.embedding_model.lock().map_err(|e| e.to_string())?;
    let model = model_guard.as_ref().ok_or("Model not loaded")?;
    model.embed_text(&text).map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct IndexResult {
    pub document_id: String,
    pub chunks_created: usize,
    pub chunks_embedded: usize,
}

/// Full indexing pipeline: chunk text → embed each chunk → store in DB.
/// Creates or updates a document record and its chunks.
#[tauri::command]
pub fn index_document(
    state: State<'_, AppState>,
    project_id: String,
    filename: String,
    content: String,
    doc_type: Option<String>,
) -> Result<IndexResult, String> {
    // 1. Ensure embedding model is loaded
    ensure_model_loaded(&state)?;

    // 2. Create or find the document
    let doc_id = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let doc = documents::create_document(
            &conn,
            &project_id,
            None,              // thread_id
            None,              // attachment_id
            &filename,
            doc_type.as_deref().unwrap_or("text"),
            Some(&content),    // extracted_text
            content.len() as i64,
            0,                 // token_count (will be updated after chunking)
        )
        .map_err(|e| e.to_string())?;
        doc.id
    };

    // 3. Chunk the content
    let config = chunking::ChunkConfig::default();
    let text_chunks = chunking::chunk_text(&content, &config);

    if text_chunks.is_empty() {
        // Update document status to "indexed" even if no chunks
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        documents::update_embedding_status(&conn, &doc_id, "indexed")
            .map_err(|e| e.to_string())?;
        return Ok(IndexResult {
            document_id: doc_id,
            chunks_created: 0,
            chunks_embedded: 0,
        });
    }

    // 4. Embed all chunks in one batch (single lock acquisition)
    let chunk_texts: Vec<&str> = text_chunks.iter().map(|tc| tc.content.as_str()).collect();
    let embeddings = {
        let model_guard = state.embedding_model.lock().map_err(|e| e.to_string())?;
        let model = model_guard.as_ref().ok_or("Model not loaded")?;
        model.embed_batch(&chunk_texts).map_err(|e| e.to_string())?
    }; // model lock released here

    let embedded_chunks: Vec<(String, Vec<u8>, usize, usize, usize, usize)> = text_chunks
        .iter()
        .zip(embeddings.iter())
        .map(|(tc, emb)| (
            tc.content.clone(),
            chunks::f32_to_bytes(emb),
            tc.index,
            tc.token_count,
            tc.start_offset,
            tc.end_offset,
        ))
        .collect();

    // 5. Store chunks in DB
    let conn = state.db.lock().map_err(|e| e.to_string())?;

    // Delete old chunks for this document first (re-indexing)
    chunks::delete_chunks_by_document(&conn, &doc_id).map_err(|e| e.to_string())?;

    let chunks_created = embedded_chunks.len();
    let mut chunks_embedded = 0;

    for (content_text, embedding_bytes, index, token_count, start_off, end_off) in &embedded_chunks {
        chunks::insert_chunk(
            &conn,
            &doc_id,
            &project_id,
            *index as i64,
            content_text,
            *token_count as i64,
            *start_off as i64,
            *end_off as i64,
            Some(embedding_bytes.as_slice()),
        )
        .map_err(|e| e.to_string())?;
        chunks_embedded += 1;
    }

    // 6. Update document status
    documents::update_embedding_status(&conn, &doc_id, "indexed")
        .map_err(|e| e.to_string())?;

    log::info!(
        "Indexed document '{}': {} chunks created, {} embedded",
        filename,
        chunks_created,
        chunks_embedded
    );

    Ok(IndexResult {
        document_id: doc_id,
        chunks_created,
        chunks_embedded,
    })
}

/// Index a conversation summary into the RAG pipeline for cross-session memory.
/// The summary is stored as a special document with filetype "conversation_summary".
#[tauri::command]
pub fn index_conversation_summary(
    state: State<'_, AppState>,
    project_id: String,
    thread_id: String,
    summary: String,
) -> Result<IndexResult, String> {
    if summary.trim().len() < 20 {
        return Err("Summary too short to index".to_string());
    }

    // 1. Ensure embedding model is loaded
    ensure_model_loaded(&state)?;

    // 2. Create document record for the summary
    let filename = format!("conversation-summary-{}", &thread_id[..8.min(thread_id.len())]);
    let doc_id = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;

        // Delete any previous summary for this thread to avoid duplicates
        conn.execute(
            "DELETE FROM documents WHERE project_id = ?1 AND thread_id = ?2 AND filetype = 'conversation_summary'",
            rusqlite::params![project_id, thread_id],
        ).map_err(|e| e.to_string())?;

        let doc = documents::create_document(
            &conn,
            &project_id,
            Some(&thread_id),
            None,
            &filename,
            "conversation_summary",
            Some(&summary),
            summary.len() as i64,
            0,
        )
        .map_err(|e| e.to_string())?;
        doc.id
    };

    // 3. Chunk the summary
    let config = chunking::ChunkConfig::default();
    let text_chunks = chunking::chunk_text(&summary, &config);

    if text_chunks.is_empty() {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        documents::update_embedding_status(&conn, &doc_id, "indexed")
            .map_err(|e| e.to_string())?;
        return Ok(IndexResult {
            document_id: doc_id,
            chunks_created: 0,
            chunks_embedded: 0,
        });
    }

    // 4. Embed chunks
    let chunk_texts: Vec<&str> = text_chunks.iter().map(|tc| tc.content.as_str()).collect();
    let embeddings = {
        let model_guard = state.embedding_model.lock().map_err(|e| e.to_string())?;
        let model = model_guard.as_ref().ok_or("Model not loaded")?;
        model.embed_batch(&chunk_texts).map_err(|e| e.to_string())?
    };

    // 5. Store chunks
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    chunks::delete_chunks_by_document(&conn, &doc_id).map_err(|e| e.to_string())?;

    let chunks_created = text_chunks.len();
    let mut chunks_embedded = 0;

    for (tc, emb) in text_chunks.iter().zip(embeddings.iter()) {
        let emb_bytes = chunks::f32_to_bytes(emb);
        chunks::insert_chunk(
            &conn,
            &doc_id,
            &project_id,
            tc.index as i64,
            &tc.content,
            tc.token_count as i64,
            tc.start_offset as i64,
            tc.end_offset as i64,
            Some(emb_bytes.as_slice()),
        )
        .map_err(|e| e.to_string())?;
        chunks_embedded += 1;
    }

    documents::update_embedding_status(&conn, &doc_id, "indexed")
        .map_err(|e| e.to_string())?;

    log::info!(
        "Indexed conversation summary for thread '{}': {} chunks",
        thread_id,
        chunks_created
    );

    Ok(IndexResult {
        document_id: doc_id,
        chunks_created,
        chunks_embedded,
    })
}

// ── Voice transcription commands ──

#[derive(Serialize)]
pub struct TranscriptionResult {
    pub text: String,
    pub language: Option<String>,
    pub duration_seconds: Option<f64>,
}

/// Transcribe audio file to text using local Whisper model
#[tauri::command]
pub fn transcribe_audio(
    state: State<'_, AppState>,
    audio_file_path: String,
) -> Result<TranscriptionResult, String> {
    log::info!("Starting transcription for: {}", audio_file_path);
    
    // Transcribe using the Whisper model
    let transcript = state.transcription_model
        .transcribe_file(std::path::Path::new(&audio_file_path), &state.paths)?;
    
    // Clean up the temporary audio file
    if let Err(e) = crate::transcription::cleanup_temp_file(&audio_file_path) {
        log::warn!("Failed to clean up temp audio file: {}", e);
    }
    
    log::info!("Transcription complete: {} characters", transcript.len());
    
    Ok(TranscriptionResult {
        text: transcript,
        language: None,
        duration_seconds: None,
    })
}

