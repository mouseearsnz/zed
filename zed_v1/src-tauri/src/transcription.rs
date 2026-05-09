use std::path::{Path, PathBuf};
use std::sync::Mutex;
use whisper_rs::{WhisperContext, WhisperContextParameters, FullParams, SamplingStrategy};
use crate::paths::AppPaths;

/// Whisper transcription model, lazily loaded
pub struct TranscriptionModel {
    pub context: Mutex<Option<WhisperContext>>,
}

impl TranscriptionModel {
    pub fn new() -> Self {
        Self {
            context: Mutex::new(None),
        }
    }

    /// Load the Whisper model from the models directory
    /// Similar to embedding model lazy loading pattern
    pub fn ensure_loaded(&self, paths: &AppPaths) -> Result<(), String> {
        let mut context_guard = self.context.lock().map_err(|e| e.to_string())?;
        
        if context_guard.is_some() {
            return Ok(());
        }

        // Search order for model files (similar to embeddings)
        // 1. <data_dir>/models/whisper-base.bin (user-installed)
        // 2. <exe_dir>/models/whisper-base.bin (Tauri bundled resources)
        // 3. <CARGO_MANIFEST_DIR>/models/whisper-base.bin (dev fallback)
        let mut candidates = vec![
            paths.data_dir.join("models/whisper-base.bin"),
        ];
        
        if let Ok(exe) = std::env::current_exe() {
            if let Some(exe_dir) = exe.parent() {
                candidates.push(exe_dir.join("models/whisper-base.bin"));
            }
        }
        
        candidates.push(
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("models/whisper-base.bin"),
        );

        // Try to find and load model
        for model_path in &candidates {
            if model_path.exists() {
                log::info!("Loading Whisper model from: {}", model_path.display());
                
                let ctx = WhisperContext::new_with_params(
                    model_path.to_string_lossy().as_ref(),
                    WhisperContextParameters::default(),
                ).map_err(|e| format!("Failed to load Whisper model: {}", e))?;
                
                *context_guard = Some(ctx);
                log::info!("Whisper model loaded successfully");
                return Ok(());
            }
        }

        Err(format!(
            "Whisper model not found. Please download whisper-base.bin to one of: {}",
            candidates
                .iter()
                .map(|p| p.display().to_string())
                .collect::<Vec<_>>()
                .join(", ")
        ))
    }

    /// Transcribe audio file to text
    pub fn transcribe_file(&self, audio_path: &Path, paths: &AppPaths) -> Result<String, String> {
        // Ensure model is loaded
        self.ensure_loaded(paths)?;
        
        let context_guard = self.context.lock().map_err(|e| e.to_string())?;
        let context = context_guard
            .as_ref()
            .ok_or("Model not loaded")?;

        // Read audio file
        let audio_data = read_audio_file(audio_path)
            .map_err(|e| format!("Failed to read audio file: {}", e))?;

        // Create transcription state
        let mut state = context
            .create_state()
            .map_err(|e| format!("Failed to create transcription state: {}", e))?;

        // Set up transcription parameters (simple greedy decoding)
        let params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });

        // Run transcription
        state
            .full(params, &audio_data)
            .map_err(|e| format!("Transcription failed: {}", e))?;

        // Collect results
        let num_segments = state.full_n_segments();

        let mut transcript = String::new();
        for i in 0..num_segments {
            if let Some(segment) = state.get_segment(i) {
                if let Ok(text) = segment.to_str_lossy() {
                    transcript.push_str(&text);
                }
            }
        }

        // Clean up whitespace
        let cleaned = transcript.trim().to_string();
        
        if cleaned.is_empty() {
            return Err("No speech detected in audio".to_string());
        }

        Ok(cleaned)
    }
}

/// Read audio file into f32 samples expected by Whisper
/// Supports WAV files (most common from MediaRecorder)
fn read_audio_file(path: &Path) -> Result<Vec<f32>, Box<dyn std::error::Error>> {
    // For V1, we'll use a simple approach assuming WAV format from MediaRecorder
    // In production, might want to use a more robust audio library
    
    // Check file extension
    let extension = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    match extension.as_str() {
        "wav" => read_wav_file(path),
        "webm" | "ogg" => {
            // For V1, return error for unsupported formats
            // User needs to ensure browser records as WAV or we need audio conversion
            Err("Unsupported audio format. Please ensure recording saves as WAV format.".into())
        }
        _ => Err("Unknown audio file format".into()),
    }
}

/// Simple WAV file reader for 16kHz mono audio expected by Whisper
fn read_wav_file(path: &Path) -> Result<Vec<f32>, Box<dyn std::error::Error>> {
    use std::fs::File;
    use std::io::{BufReader, Read, Seek, SeekFrom};

    let file = File::open(path)?;
    let mut reader = BufReader::new(file);

    // Read WAV header to get format info
    let mut header = [0u8; 44]; // Standard WAV header size
    reader.read_exact(&mut header)?;

    // Verify it's a WAV file
    if &header[0..4] != b"RIFF" || &header[8..12] != b"WAVE" {
        return Err("Not a valid WAV file".into());
    }

    // Get sample rate and format info
    let sample_rate = u32::from_le_bytes([header[24], header[25], header[26], header[27]]);
    let bits_per_sample = u16::from_le_bytes([header[34], header[35]]);
    let num_channels = u16::from_le_bytes([header[22], header[23]]);

    log::debug!("WAV file: {}Hz, {} channels, {} bits", sample_rate, num_channels, bits_per_sample);

    // Find data chunk
    reader.seek(SeekFrom::Start(36))?;
    let mut chunk_header = [0u8; 8];
    reader.read_exact(&mut chunk_header)?;

    if &chunk_header[0..4] != b"data" {
        return Err("WAV data chunk not found".into());
    }

    let data_size = u32::from_le_bytes([chunk_header[4], chunk_header[5], chunk_header[6], chunk_header[7]]);

    // Read audio data
    let mut audio_data = vec![0u8; data_size as usize];
    reader.read_exact(&mut audio_data)?;

    // Convert to f32 samples
    let samples = match bits_per_sample {
        16 => {
            // Convert 16-bit signed PCM to f32
            let mut f32_samples = Vec::with_capacity(audio_data.len() / 2);
            for chunk in audio_data.chunks_exact(2) {
                let sample = i16::from_le_bytes([chunk[0], chunk[1]]) as f32 / 32768.0;
                f32_samples.push(sample);
            }
            f32_samples
        }
        _ => return Err(format!("Unsupported bit depth: {}", bits_per_sample).into()),
    };

    // Convert to mono if stereo (simple average)
    let mono_samples = if num_channels == 2 {
        samples
            .chunks_exact(2)
            .map(|stereo| (stereo[0] + stereo[1]) / 2.0)
            .collect()
    } else if num_channels == 1 {
        samples
    } else {
        return Err(format!("Unsupported channel count: {}", num_channels).into());
    };

    // Resample to 16kHz if needed (Whisper expects 16kHz)
    let resampled = if sample_rate != 16000 {
        // Simple resampling - for V1, might be lossy but functional
        resample_audio(&mono_samples, sample_rate, 16000)
    } else {
        mono_samples
    };

    Ok(resampled)
}

/// Simple audio resampling (linear interpolation)
/// For V1 - more sophisticated resampling can be added later
fn resample_audio(samples: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if from_rate == to_rate {
        return samples.to_vec();
    }

    let ratio = from_rate as f64 / to_rate as f64;
    let output_len = (samples.len() as f64 / ratio) as usize;
    let mut output = Vec::with_capacity(output_len);

    for i in 0..output_len {
        let pos = (i as f64) * ratio;
        let index = pos as usize;
        
        if index + 1 < samples.len() {
            // Linear interpolation
            let frac = pos - pos.floor();
            let sample = samples[index] * (1.0 - frac as f32) + samples[index + 1] * (frac as f32);
            output.push(sample);
        } else if index < samples.len() {
            output.push(samples[index]);
        }
    }

    output
}

/// Clean up temporary audio file
pub fn cleanup_temp_file(file_path: &str) -> Result<(), String> {
    let path = Path::new(file_path);
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| format!("Failed to clean up temp file: {}", e))?;
        log::debug!("Cleaned up temp audio file: {}", file_path);
    }
    Ok(())
}
