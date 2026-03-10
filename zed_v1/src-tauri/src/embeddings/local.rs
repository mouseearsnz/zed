use std::path::Path;
use std::sync::Mutex;

use ort::session::Session;
use ort::value::Tensor;
use thiserror::Error;
use tokenizers::Tokenizer;

/// Embedding dimension for all-MiniLM-L6-v2.
pub const EMBEDDING_DIM: usize = 384;

#[derive(Error, Debug)]
pub enum EmbeddingError {
    #[error("Failed to load ONNX model: {0}")]
    ModelLoad(String),
    #[error("Failed to load tokenizer: {0}")]
    TokenizerLoad(String),
    #[error("Tokenization failed: {0}")]
    Tokenize(String),
    #[error("Inference failed: {0}")]
    Inference(String),
    #[error("Model files not found at: {0}")]
    NotFound(String),
}

/// Local sentence embedding model using ONNX Runtime.
/// Loads all-MiniLM-L6-v2 for 384-dimensional embeddings.
///
/// Uses `Mutex<Session>` because `Session::run` requires `&mut self`.
pub struct EmbeddingModel {
    session: Mutex<Session>,
    tokenizer: Tokenizer,
}

impl EmbeddingModel {
    /// Load the ONNX model and tokenizer from a directory containing
    /// `model.onnx` and `tokenizer.json`.
    pub fn load(model_dir: &Path) -> Result<Self, EmbeddingError> {
        let model_path = model_dir.join("model.onnx");
        let tokenizer_path = model_dir.join("tokenizer.json");

        if !model_path.exists() {
            return Err(EmbeddingError::NotFound(
                model_path.to_string_lossy().into_owned(),
            ));
        }
        if !tokenizer_path.exists() {
            return Err(EmbeddingError::NotFound(
                tokenizer_path.to_string_lossy().into_owned(),
            ));
        }

        let session = Session::builder()
            .map_err(|e| EmbeddingError::ModelLoad(format!("builder: {}", e)))?
            .with_intra_threads(2)
            .map_err(|e| EmbeddingError::ModelLoad(format!("threads: {}", e)))?
            .commit_from_file(&model_path)
            .map_err(|e| EmbeddingError::ModelLoad(format!("commit: {}", e)))?;

        let tokenizer = Tokenizer::from_file(&tokenizer_path)
            .map_err(|e| EmbeddingError::TokenizerLoad(e.to_string()))?;

        log::info!(
            "Embedding model loaded from {}",
            model_dir.to_string_lossy()
        );

        Ok(Self {
            session: Mutex::new(session),
            tokenizer,
        })
    }

    /// Generate an embedding for a single text string.
    /// Returns a 384-dimensional f32 vector (L2-normalized).
    pub fn embed_text(&self, text: &str) -> Result<Vec<f32>, EmbeddingError> {
        let mut session = self
            .session
            .lock()
            .map_err(|e| EmbeddingError::Inference(format!("session lock: {}", e)))?;
        self.embed_one(&mut session, text)
    }

    /// Generate embeddings for a batch of texts.
    /// Acquires the session lock once for the entire batch.
    pub fn embed_batch(&self, texts: &[&str]) -> Result<Vec<Vec<f32>>, EmbeddingError> {
        let mut session = self
            .session
            .lock()
            .map_err(|e| EmbeddingError::Inference(format!("session lock: {}", e)))?;
        texts.iter().map(|t| self.embed_one(&mut session, t)).collect()
    }

    /// Core inference: tokenize → run ONNX → mean-pool → L2-normalize.
    fn embed_one(&self, session: &mut Session, text: &str) -> Result<Vec<f32>, EmbeddingError> {
        let encoding = self
            .tokenizer
            .encode(text, true)
            .map_err(|e| EmbeddingError::Tokenize(e.to_string()))?;

        let input_ids: Vec<i64> = encoding.get_ids().iter().map(|&id| id as i64).collect();
        let attention_mask: Vec<i64> = encoding
            .get_attention_mask()
            .iter()
            .map(|&m| m as i64)
            .collect();
        let token_type_ids: Vec<i64> = encoding
            .get_type_ids()
            .iter()
            .map(|&t| t as i64)
            .collect();

        let seq_len = input_ids.len();

        let ids_tensor = Tensor::from_array((vec![1i64, seq_len as i64], input_ids))
            .map_err(|e| EmbeddingError::Inference(format!("ids tensor: {}", e)))?;
        let mask_tensor =
            Tensor::from_array((vec![1i64, seq_len as i64], attention_mask.clone()))
                .map_err(|e| EmbeddingError::Inference(format!("mask tensor: {}", e)))?;
        let type_tensor = Tensor::from_array((vec![1i64, seq_len as i64], token_type_ids))
            .map_err(|e| EmbeddingError::Inference(format!("type tensor: {}", e)))?;

        let outputs = session
            .run(ort::inputs![ids_tensor, mask_tensor, type_tensor])
            .map_err(|e| EmbeddingError::Inference(format!("run: {}", e)))?;

        let output_value = outputs
            .iter()
            .next()
            .map(|(_, v)| v)
            .ok_or_else(|| EmbeddingError::Inference("No output tensor found".into()))?;

        let (shape, data) = output_value
            .try_extract_tensor::<f32>()
            .map_err(|e| EmbeddingError::Inference(format!("extract: {}", e)))?;

        let dims: Vec<i64> = shape.iter().copied().collect();
        if dims.len() != 3 {
            return Err(EmbeddingError::Inference(format!(
                "Expected 3D output tensor, got {}D",
                dims.len()
            )));
        }

        let _batch = dims[0] as usize;
        let seq = dims[1] as usize;
        let hidden = dims[2] as usize;

        let pooled = mean_pooling(data, &attention_mask, seq, hidden)?;
        Ok(normalize_l2(&pooled))
    }

    /// Return the embedding dimension (384 for all-MiniLM-L6-v2).
    pub fn dimension(&self) -> usize {
        EMBEDDING_DIM
    }
}

/// Mean pooling over a flat [1, seq_len, hidden_size] tensor buffer.
fn mean_pooling(
    data: &[f32],
    attention_mask: &[i64],
    seq_len: usize,
    hidden_size: usize,
) -> Result<Vec<f32>, EmbeddingError> {
    let mut pooled = vec![0.0f32; hidden_size];
    let mut mask_sum = 0.0f32;

    for i in 0..seq_len {
        let mask_val = if i < attention_mask.len() {
            attention_mask[i] as f32
        } else {
            0.0
        };
        if mask_val > 0.0 {
            let offset = i * hidden_size;
            for j in 0..hidden_size {
                pooled[j] += data[offset + j] * mask_val;
            }
            mask_sum += mask_val;
        }
    }

    if mask_sum > 0.0 {
        for val in pooled.iter_mut() {
            *val /= mask_sum;
        }
    }

    Ok(pooled)
}

/// L2-normalize a vector. Returns a unit vector.
fn normalize_l2(embedding: &[f32]) -> Vec<f32> {
    let norm: f32 = embedding.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > 0.0 {
        embedding.iter().map(|x| x / norm).collect()
    } else {
        embedding.to_vec()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn model_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("models/all-MiniLM-L6-v2")
    }

    #[test]
    fn test_model_loads() {
        let dir = model_dir();
        if !dir.join("model.onnx").exists() {
            eprintln!("Skipping test: model files not found at {:?}", dir);
            return;
        }
        let model = EmbeddingModel::load(&dir).expect("Model should load");
        assert_eq!(model.dimension(), 384);
    }

    #[test]
    fn test_embed_text() {
        let dir = model_dir();
        if !dir.join("model.onnx").exists() {
            eprintln!("Skipping test: model files not found at {:?}", dir);
            return;
        }
        let model = EmbeddingModel::load(&dir).expect("Model should load");
        let embedding = model.embed_text("Hello world").expect("Should embed");
        assert_eq!(embedding.len(), 384);

        // Should be L2 normalized (magnitude ≈ 1.0)
        let magnitude: f32 = embedding.iter().map(|x| x * x).sum::<f32>().sqrt();
        assert!(
            (magnitude - 1.0).abs() < 0.01,
            "Should be unit vector, got {}",
            magnitude
        );
    }

    #[test]
    fn test_similar_texts_have_high_similarity() {
        let dir = model_dir();
        if !dir.join("model.onnx").exists() {
            eprintln!("Skipping test: model files not found at {:?}", dir);
            return;
        }
        let model = EmbeddingModel::load(&dir).expect("Model should load");

        let emb1 = model
            .embed_text("The cat sat on the mat")
            .expect("embed");
        let emb2 = model
            .embed_text("A cat was sitting on a mat")
            .expect("embed");
        let emb3 = model
            .embed_text("Quantum physics explains black holes")
            .expect("embed");

        let sim_related: f32 = emb1.iter().zip(emb2.iter()).map(|(a, b)| a * b).sum();
        let sim_unrelated: f32 = emb1.iter().zip(emb3.iter()).map(|(a, b)| a * b).sum();

        assert!(
            sim_related > sim_unrelated,
            "Similar sentences should have higher similarity: related={} unrelated={}",
            sim_related,
            sim_unrelated
        );
        assert!(
            sim_related > 0.5,
            "Related sentences should be > 0.5, got {}",
            sim_related
        );
    }
}
