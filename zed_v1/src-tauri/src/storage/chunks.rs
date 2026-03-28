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

/// A search result: chunk plus its similarity score and metadata for re-ranking.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoredChunk {
    pub chunk: Chunk,
    pub score: f64,
    pub document_filename: String,
    /// Whether the parent document is pinned.
    #[serde(default)]
    pub document_pinned: bool,
    /// Creation timestamp of the parent document (ms epoch).
    #[serde(default)]
    pub document_created_at: i64,
    /// The semantic (cosine) component of the score before blending.
    #[serde(default)]
    pub semantic_score: f64,
    /// The keyword (BM25) component of the score before blending.
    #[serde(default)]
    pub keyword_score: f64,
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

/// Hybrid search: combines FTS5 BM25 keyword scores with cosine similarity.
/// `query_text` is the raw user query for keyword matching.
/// `query_embedding` is the embedded query vector for semantic matching.
/// `semantic_weight` controls the blend (0.0 = pure keyword, 1.0 = pure semantic).
/// Returns top-K results above `threshold`, sorted by blended score descending.
pub fn hybrid_search_chunks(
    conn: &Connection,
    project_id: &str,
    query_text: &str,
    query_embedding: &[f32],
    top_k: usize,
    threshold: f32,
    semantic_weight: f32,
) -> Result<Vec<ScoredChunk>, DbError> {
    // ── Step 1: Gather keyword (BM25) scores from FTS5 ──
    // FTS5 bm25() returns *negative* scores (lower = better match), so we negate.
    use std::collections::HashMap;
    let mut keyword_scores: HashMap<i64, f64> = HashMap::new();

    // Sanitize query for FTS5: remove special chars, wrap terms in quotes
    let fts_query = sanitize_fts_query(query_text);
    if !fts_query.is_empty() {
        let fts_sql = "
            SELECT c.rowid, -bm25(chunks_fts) AS bm25_score
            FROM chunks_fts
            JOIN chunks c ON c.rowid = chunks_fts.rowid
            WHERE chunks_fts MATCH ?1 AND c.project_id = ?2
        ";
        let mut fts_stmt = conn.prepare(fts_sql)?;
        let fts_rows = fts_stmt.query_map(params![fts_query, project_id], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, f64>(1)?))
        })?;
        for row in fts_rows {
            let (rowid, score) = row?;
            keyword_scores.insert(rowid, score);
        }
    }

    // Normalize keyword scores to [0, 1] if any exist
    let max_kw = keyword_scores.values().copied().fold(0.0f64, f64::max);
    if max_kw > 0.0 {
        for v in keyword_scores.values_mut() {
            *v /= max_kw;
        }
    }

    // ── Step 2: Load all indexed chunks with embeddings + doc metadata ──
    let mut stmt = conn.prepare(
        "SELECT c.rowid, c.id, c.document_id, c.project_id, c.chunk_index, c.content,
                c.token_count, c.start_offset, c.end_offset, c.embedding, c.created_at,
                d.filename, d.pinned, d.created_at AS doc_created_at
         FROM chunks c
         JOIN documents d ON c.document_id = d.id
         WHERE c.project_id = ?1 AND c.embedding IS NOT NULL",
    )?;

    let sw = semantic_weight as f64;
    let kw = 1.0 - sw;

    let rows = stmt.query_map(params![project_id], |row| {
        let rowid: i64 = row.get(0)?;
        let embedding_bytes: Option<Vec<u8>> = row.get(9)?;
        let filename: String = row.get(11)?;
        let pinned: bool = row.get::<_, i64>(12)? != 0;
        let doc_created_at: i64 = row.get(13)?;
        Ok((
            rowid,
            Chunk {
                id: row.get(1)?,
                document_id: row.get(2)?,
                project_id: row.get(3)?,
                chunk_index: row.get(4)?,
                content: row.get(5)?,
                token_count: row.get(6)?,
                start_offset: row.get(7)?,
                end_offset: row.get(8)?,
                embedding: embedding_bytes,
                created_at: row.get(10)?,
            },
            filename,
            pinned,
            doc_created_at,
        ))
    })?;

    let mut scored: Vec<ScoredChunk> = Vec::new();

    for row in rows {
        let (rowid, chunk, filename, pinned, doc_created_at) = row?;
        if let Some(ref emb_bytes) = chunk.embedding {
            let chunk_embedding = bytes_to_f32(emb_bytes);
            let sem_score = cosine_similarity(query_embedding, &chunk_embedding);
            let kw_score = keyword_scores.get(&rowid).copied().unwrap_or(0.0);

            let blended = sw * sem_score + kw * kw_score;

            if blended >= threshold as f64 {
                scored.push(ScoredChunk {
                    chunk,
                    score: blended,
                    document_filename: filename,
                    document_pinned: pinned,
                    document_created_at: doc_created_at,
                    semantic_score: sem_score,
                    keyword_score: kw_score,
                });
            }
        }
    }

    // Sort descending by score
    scored.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    scored.truncate(top_k);

    Ok(scored)
}

/// Pure semantic search (backward-compatible wrapper).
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
                d.filename, d.pinned, d.created_at AS doc_created_at
         FROM chunks c
         JOIN documents d ON c.document_id = d.id
         WHERE c.project_id = ?1 AND c.embedding IS NOT NULL
         ORDER BY c.document_id, c.chunk_index ASC",
    )?;

    let rows = stmt.query_map(params![project_id], |row| {
        let embedding_bytes: Option<Vec<u8>> = row.get(8)?;
        let filename: String = row.get(10)?;
        let pinned: bool = row.get::<_, i64>(11)? != 0;
        let doc_created_at: i64 = row.get(12)?;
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
            pinned,
            doc_created_at,
        ))
    })?;

    let mut scored: Vec<ScoredChunk> = Vec::new();

    for row in rows {
        let (chunk, filename, pinned, doc_created_at) = row?;
        if let Some(ref emb_bytes) = chunk.embedding {
            let chunk_embedding = bytes_to_f32(emb_bytes);
            let score = cosine_similarity(query_embedding, &chunk_embedding);
            if score >= threshold as f64 {
                scored.push(ScoredChunk {
                    chunk,
                    score,
                    document_filename: filename,
                    document_pinned: pinned,
                    document_created_at: doc_created_at,
                    semantic_score: score,
                    keyword_score: 0.0,
                });
            }
        }
    }

    scored.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    scored.truncate(top_k);

    Ok(scored)
}

/// Sanitize a user query string for FTS5 MATCH syntax.
/// Removes special FTS5 operators and wraps each word as a simple term.
fn sanitize_fts_query(query: &str) -> String {
    let terms: Vec<&str> = query
        .split_whitespace()
        .filter(|w| {
            let w = w.trim();
            !w.is_empty()
                && !w.starts_with('"')
                && !w.starts_with('-')
                && !w.starts_with('+')
                && w != "AND"
                && w != "OR"
                && w != "NOT"
                && w != "NEAR"
        })
        .collect();
    if terms.is_empty() {
        return String::new();
    }
    // Join with OR for broader matching
    terms.join(" OR ")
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
