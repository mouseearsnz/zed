/// Text chunking module for the RAG pipeline.
///
/// Splits extracted document text into overlapping chunks suitable for embedding.
/// Target: ~600 tokens per chunk with 100 token overlap, paragraph-aware boundaries.

/// Approximate tokens from character count (rough heuristic: 1 token ≈ 4 chars for English).
fn estimate_tokens(text: &str) -> usize {
    // A better heuristic than pure char/4: count whitespace-separated words,
    // then multiply by ~1.3 to account for subword tokenization.
    let word_count = text.split_whitespace().count();
    (word_count as f64 * 1.3).ceil() as usize
}

/// Configuration for the chunking pipeline.
#[derive(Debug, Clone)]
pub struct ChunkConfig {
    /// Target chunk size in tokens (approximate).
    pub target_tokens: usize,
    /// Overlap in tokens between consecutive chunks.
    pub overlap_tokens: usize,
    /// Maximum number of chunks per document (safety limit).
    pub max_chunks: usize,
}

impl Default for ChunkConfig {
    fn default() -> Self {
        Self {
            target_tokens: 600,
            overlap_tokens: 100,
            max_chunks: 200,
        }
    }
}

/// A single chunk of text with positional metadata.
#[derive(Debug, Clone)]
pub struct TextChunk {
    pub index: usize,
    pub content: String,
    pub token_count: usize,
    pub start_offset: usize,
    pub end_offset: usize,
}

/// Split text into overlapping chunks, respecting paragraph boundaries where possible.
pub fn chunk_text(text: &str, config: &ChunkConfig) -> Vec<TextChunk> {
    if text.trim().is_empty() {
        return vec![];
    }

    // Convert token targets to approximate character counts
    let target_chars = config.target_tokens * 4;
    let overlap_chars = config.overlap_tokens * 4;

    // First, split into paragraphs (double newline or single newline blocks)
    let paragraphs = split_paragraphs(text);

    let mut chunks: Vec<TextChunk> = Vec::new();
    let mut current_content = String::new();
    let mut current_start: usize = 0;
    let mut chunk_start_set = false;

    for para in &paragraphs {
        let para_text = para.text.trim();
        if para_text.is_empty() {
            continue;
        }

        // If this single paragraph exceeds target, split it by sentences
        if estimate_tokens(para_text) > config.target_tokens * 2 {
            // Flush current buffer first
            if !current_content.trim().is_empty() {
                let trimmed = current_content.trim().to_string();
                chunks.push(TextChunk {
                    index: chunks.len(),
                    content: trimmed.clone(),
                    token_count: estimate_tokens(&trimmed),
                    start_offset: current_start,
                    end_offset: current_start + trimmed.len(),
                });
                if chunks.len() >= config.max_chunks {
                    return chunks;
                }
            }

            // Split large paragraph by sentences
            let sentence_chunks =
                split_large_text(para_text, para.start, target_chars, overlap_chars);
            for sc in sentence_chunks {
                chunks.push(TextChunk {
                    index: chunks.len(),
                    content: sc.content.clone(),
                    token_count: estimate_tokens(&sc.content),
                    start_offset: sc.start_offset,
                    end_offset: sc.end_offset,
                });
                if chunks.len() >= config.max_chunks {
                    return chunks;
                }
            }

            current_content.clear();
            chunk_start_set = false;
            continue;
        }

        // Check if adding this paragraph would exceed the target
        let combined = if current_content.is_empty() {
            para_text.to_string()
        } else {
            format!("{}\n\n{}", current_content.trim(), para_text)
        };

        if estimate_tokens(&combined) > config.target_tokens && !current_content.trim().is_empty()
        {
            // Emit the current chunk
            let trimmed = current_content.trim().to_string();
            chunks.push(TextChunk {
                index: chunks.len(),
                content: trimmed.clone(),
                token_count: estimate_tokens(&trimmed),
                start_offset: current_start,
                end_offset: current_start + trimmed.len(),
            });
            if chunks.len() >= config.max_chunks {
                return chunks;
            }

            // Start new chunk with overlap: take the last overlap_chars of the previous chunk
            let overlap_text = get_overlap_suffix(&trimmed, overlap_chars);
            current_content = if overlap_text.is_empty() {
                para_text.to_string()
            } else {
                format!("{}\n\n{}", overlap_text, para_text)
            };
            current_start = para.start.saturating_sub(overlap_text.len());
            chunk_start_set = true;
        } else {
            if !chunk_start_set {
                current_start = para.start;
                chunk_start_set = true;
            }
            current_content = combined;
        }
    }

    // Flush remaining content
    if !current_content.trim().is_empty() {
        let trimmed = current_content.trim().to_string();
        chunks.push(TextChunk {
            index: chunks.len(),
            content: trimmed.clone(),
            token_count: estimate_tokens(&trimmed),
            start_offset: current_start,
            end_offset: current_start + trimmed.len(),
        });
    }

    chunks
}

// ── Internal helpers ──

struct Paragraph {
    text: String,
    start: usize,
}

fn split_paragraphs(text: &str) -> Vec<Paragraph> {
    let mut paragraphs = Vec::new();
    let mut current = String::new();
    let mut current_start = 0;
    let mut pos = 0;
    let mut in_blank = false;

    for line in text.lines() {
        let line_start = pos;
        pos += line.len() + 1; // +1 for the newline

        if line.trim().is_empty() {
            if !current.trim().is_empty() {
                paragraphs.push(Paragraph {
                    text: current.clone(),
                    start: current_start,
                });
                current.clear();
            }
            in_blank = true;
        } else {
            if in_blank || current.is_empty() {
                if current.is_empty() {
                    current_start = line_start;
                }
                in_blank = false;
            }
            if !current.is_empty() {
                current.push('\n');
            }
            current.push_str(line);
        }
    }

    if !current.trim().is_empty() {
        paragraphs.push(Paragraph {
            text: current,
            start: current_start,
        });
    }

    paragraphs
}

/// Split a large block of text into chunks using character-level sliding window.
fn split_large_text(
    text: &str,
    base_offset: usize,
    target_chars: usize,
    overlap_chars: usize,
) -> Vec<TextChunk> {
    let mut chunks = Vec::new();
    let text_len = text.len();
    let mut start = 0;

    while start < text_len {
        let end = (start + target_chars).min(text_len);

        // Try to break at a sentence boundary (., !, ?, newline)
        let actual_end = if end < text_len {
            find_break_point(text, start, end)
        } else {
            end
        };

        let chunk_text = text[start..actual_end].trim().to_string();
        if !chunk_text.is_empty() {
            chunks.push(TextChunk {
                index: 0, // Will be set by caller
                content: chunk_text.clone(),
                token_count: estimate_tokens(&chunk_text),
                start_offset: base_offset + start,
                end_offset: base_offset + actual_end,
            });
        }

        // Advance by (target - overlap) to create overlap
        let step = if target_chars > overlap_chars {
            target_chars - overlap_chars
        } else {
            target_chars
        };
        start += step;
    }

    chunks
}

/// Find a good break point near `target_end`, preferring sentence boundaries.
fn find_break_point(text: &str, start: usize, target_end: usize) -> usize {
    // Look backwards from target_end for a sentence-ending character
    let search_start = if target_end > 200 {
        target_end - 200
    } else {
        start
    };

    let window = &text[search_start..target_end];

    // Prefer breaking at sentence endings
    for (i, c) in window.char_indices().rev() {
        if (c == '.' || c == '!' || c == '?') && search_start + i + 1 < target_end {
            let next_pos = search_start + i + 1;
            // Make sure the next char is a space or newline (real sentence end)
            if let Some(next_char) = text[next_pos..].chars().next() {
                if next_char.is_whitespace() {
                    return next_pos;
                }
            }
        }
    }

    // Fallback: break at last whitespace
    for (i, c) in window.char_indices().rev() {
        if c.is_whitespace() {
            return search_start + i + 1;
        }
    }

    target_end
}

/// Get the last `max_chars` of text for overlap, breaking at word boundary.
fn get_overlap_suffix(text: &str, max_chars: usize) -> String {
    if text.len() <= max_chars {
        return text.to_string();
    }

    let start = text.len() - max_chars;
    // Find next word boundary after start
    match text[start..].find(char::is_whitespace) {
        Some(ws_offset) => text[start + ws_offset..].trim_start().to_string(),
        None => text[start..].to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_empty_text() {
        let chunks = chunk_text("", &ChunkConfig::default());
        assert!(chunks.is_empty());
    }

    #[test]
    fn test_short_text_single_chunk() {
        let text = "Hello, world. This is a short document.";
        let chunks = chunk_text(text, &ChunkConfig::default());
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].content, text);
        assert_eq!(chunks[0].index, 0);
    }

    #[test]
    fn test_multi_paragraph_chunking() {
        // Create text with multiple paragraphs that together exceed ~600 tokens
        let paragraph = "This is a test paragraph with enough words to contribute meaningfully to the token count. ".repeat(30);
        let text = format!("{}\n\n{}\n\n{}", paragraph, paragraph, paragraph);

        let chunks = chunk_text(&text, &ChunkConfig::default());
        assert!(chunks.len() > 1, "Should produce multiple chunks, got {}", chunks.len());

        // Verify chunks are ordered
        for (i, chunk) in chunks.iter().enumerate() {
            assert_eq!(chunk.index, i);
            assert!(!chunk.content.is_empty());
            assert!(chunk.token_count > 0);
        }
    }

    #[test]
    fn test_max_chunks_limit() {
        let text = "word ".repeat(50_000);
        let config = ChunkConfig {
            target_tokens: 50,
            overlap_tokens: 10,
            max_chunks: 5,
            ..Default::default()
        };

        let chunks = chunk_text(&text, &config);
        assert!(chunks.len() <= 5, "Should respect max_chunks limit");
    }

    #[test]
    fn test_estimate_tokens() {
        // "hello world" = 2 words * 1.3 ≈ 3 tokens
        assert_eq!(estimate_tokens("hello world"), 3);
        // Empty
        assert_eq!(estimate_tokens(""), 0);
    }
}
