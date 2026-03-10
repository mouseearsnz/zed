use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::DbError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Chunk {
    pub id: String,
    pub document_id: String,
    pub project_id: String,
    pub chunk_index: i64,
    pub content: String,
    pub token_count: i64,
    pub start_offset: i64,
    pub end_offset: i64,
    #[serde(skip_serializing)]
    pub embedding: Option<Vec<u8>>,
    pub created_at: i64,
}

/// A search result: chunk plus its similarity score.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoredChunk {
    pub chunk: Chunk,
    pub score: f64,
    pub document_filename: String,
}

/// Insert a single chunk (embedding as raw bytes).
pub fn insert_chunk(
    conn: &Connection,
    document_id: &str,
    project_id: &str,
    chunk_index: i64,
    content: &str,
    token_count: i64,
    start_offset: i64,
    end_offset: i64,
    embedding: Option<&[u8]>,
) -> Result<Chunk, DbError> {
    let id = format!("chunk_{}", uuid::Uuid::new_v4());
    let now = chrono::Utc::now().timestamp_millis();

    conn.execute(
        "INSERT INTO chunks (id, document_id, project_id, chunk_index, content,
         token_count, start_offset, end_offset, embedding, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            document_id,
            project_id,
            chunk_index,
            content,
            token_count,
            start_offset,
            end_offset,
            embedding,
            now,
        ],
    )?;

    Ok(Chunk {
        id,
        document_id: document_id.to_string(),
        project_id: project_id.to_string(),
        chunk_index,
        content: content.to_string(),
        token_count,
        start_offset,
        end_offset,
        embedding: embedding.map(|e| e.to_vec()),
        created_at: now,
    })
}

/// Insert many chunks in a single transaction.
pub fn insert_chunks_batch(
    conn: &Connection,
    chunks: &[(
        &str,  // document_id
        &str,  // project_id
        i64,   // chunk_index
        &str,  // content
        i64,   // token_count
        i64,   // start_offset
        i64,   // end_offset
        Option<&[u8]>, // embedding
    )],
) -> Result<Vec<Chunk>, DbError> {
    let mut result = Vec::with_capacity(chunks.len());

    for &(document_id, project_id, chunk_index, content, token_count, start_offset, end_offset, embedding) in chunks {
        let chunk = insert_chunk(
            conn,
            document_id,
            project_id,
            chunk_index,
            content,
            token_count,
            start_offset,
            end_offset,
            embedding,
        )?;
        result.push(chunk);
    }

    Ok(result)
}

/// List all chunks for a document, ordered by chunk_index.
pub fn list_chunks_by_document(
    conn: &Connection,
    document_id: &str,
) -> Result<Vec<Chunk>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, document_id, project_id, chunk_index, content,
                token_count, start_offset, end_offset, embedding, created_at
         FROM chunks WHERE document_id = ?1
         ORDER BY chunk_index ASC",
    )?;

    let rows = stmt.query_map(params![document_id], map_chunk_row)?;

    let mut chunks = Vec::new();
    for row in rows {
        chunks.push(row?);
    }
    Ok(chunks)
}

/// Load all chunks for a project (with embeddings) for vector search.
pub fn list_chunks_by_project(
    conn: &Connection,
    project_id: &str,
) -> Result<Vec<Chunk>, DbError> {
    let mut stmt = conn.prepare(
        "SELECT id, document_id, project_id, chunk_index, content,
                token_count, start_offset, end_offset, embedding, created_at
         FROM chunks WHERE project_id = ?1
         ORDER BY document_id, chunk_index ASC",
    )?;

    let rows = stmt.query_map(params![project_id], map_chunk_row)?;

    let mut chunks = Vec::new();
    for row in rows {
        chunks.push(row?);
    }
    Ok(chunks)
}

/// Search chunks by project using brute-force cosine similarity.
/// `query_embedding` is the raw f32 bytes of the query vector.
/// Returns top-K results above `threshold`, sorted by score descending.
pub fn search_chunks(
    conn: &Connection,
    project_id: &str,
    query_embedding: &[f32],
    top_k: usize,
    threshold: f32,
) -> Result<Vec<ScoredChunk>, DbError> {
    // Load all indexed chunks with embeddings for this project
    let mut stmt = conn.prepare(
        "SELECT c.id, c.document_id, c.project_id, c.chunk_index, c.content,
                c.token_count, c.start_offset, c.end_offset, c.embedding, c.created_at,
                d.filename
         FROM chunks c
         JOIN documents d ON c.document_id = d.id
         WHERE c.project_id = ?1 AND c.embedding IS NOT NULL
         ORDER BY c.document_id, c.chunk_index ASC",
    )?;

    let rows = stmt.query_map(params![project_id], |row| {
        let embedding_bytes: Option<Vec<u8>> = row.get(8)?;
        let filename: String = row.get(10)?;
        Ok((
            Chunk {
                id: row.get(0)?,
                document_id: row.get(1)?,
                project_id: row.get(2)?,
                chunk_index: row.get(3)?,
                content: row.get(4)?,
                token_count: row.get(5)?,
                start_offset: row.get(6)?,
                end_offset: row.get(7)?,
                embedding: embedding_bytes,
                created_at: row.get(9)?,
            },
            filename,
        ))
    })?;

    let mut scored: Vec<ScoredChunk> = Vec::new();

    for row in rows {
        let (chunk, filename) = row?;
        if let Some(ref emb_bytes) = chunk.embedding {
            let chunk_embedding = bytes_to_f32(emb_bytes);
            let score = cosine_similarity(query_embedding, &chunk_embedding);
            if score >= threshold as f64 {
                scored.push(ScoredChunk {
                    chunk,
                    score,
                    document_filename: filename,
                });
            }
        }
    }

    // Sort descending by score
    scored.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));

    // Take top-K
    scored.truncate(top_k);

    Ok(scored)
}

/// Update the embedding for a chunk.
pub fn update_chunk_embedding(
    conn: &Connection,
    chunk_id: &str,
    embedding: &[u8],
) -> Result<(), DbError> {
    conn.execute(
        "UPDATE chunks SET embedding = ?1 WHERE id = ?2",
        params![embedding, chunk_id],
    )?;
    Ok(())
}

/// Delete all chunks for a document.
pub fn delete_chunks_by_document(
    conn: &Connection,
    document_id: &str,
) -> Result<(), DbError> {
    conn.execute(
        "DELETE FROM chunks WHERE document_id = ?1",
        params![document_id],
    )?;
    Ok(())
}

/// Count chunks for a project.
pub fn count_chunks(conn: &Connection, project_id: &str) -> Result<i64, DbError> {
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM chunks WHERE project_id = ?1",
        params![project_id],
        |row| row.get(0),
    )?;
    Ok(count)
}

// ── Helpers ──

fn map_chunk_row(row: &rusqlite::Row) -> rusqlite::Result<Chunk> {
    Ok(Chunk {
        id: row.get(0)?,
        document_id: row.get(1)?,
        project_id: row.get(2)?,
        chunk_index: row.get(3)?,
        content: row.get(4)?,
        token_count: row.get(5)?,
        start_offset: row.get(6)?,
        end_offset: row.get(7)?,
        embedding: row.get(8)?,
        created_at: row.get(9)?,
    })
}

/// Convert a byte slice to Vec<f32> (little-endian).
pub fn bytes_to_f32(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect()
}

/// Convert Vec<f32> to bytes (little-endian).
pub fn f32_to_bytes(floats: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(floats.len() * 4);
    for f in floats {
        bytes.extend_from_slice(&f.to_le_bytes());
    }
    bytes
}

/// Cosine similarity between two f32 vectors.
pub fn cosine_similarity(a: &[f32], b: &[f32]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }

    let mut dot = 0.0f64;
    let mut norm_a = 0.0f64;
    let mut norm_b = 0.0f64;

    for i in 0..a.len() {
        let ai = a[i] as f64;
        let bi = b[i] as f64;
        dot += ai * bi;
        norm_a += ai * ai;
        norm_b += bi * bi;
    }

    let denom = norm_a.sqrt() * norm_b.sqrt();
    if denom == 0.0 {
        0.0
    } else {
        dot / denom
    }
}
