import { useState, useCallback, useRef } from 'react';
import { isTauri } from '../services/tauri-backend';
import * as tauriBackend from '../services/tauri-backend';
import { writeFile } from '@tauri-apps/plugin-fs';
import { tempDir } from '@tauri-apps/api/path';

/**
 * Encode an AudioBuffer as a 16-bit PCM WAV file (16 kHz mono).
 * Whisper requires 16 kHz mono f32/i16 PCM — we downsample here in JS.
 */
function encodeWav(audioBuffer: AudioBuffer): Uint8Array {
  const TARGET_RATE = 16000;
  const numChannels = 1;
  const bitsPerSample = 16;

  // Resample to 16 kHz mono
  const offlineCtx = new OfflineAudioContext(
    numChannels,
    Math.ceil((audioBuffer.duration * TARGET_RATE)),
    TARGET_RATE
  );
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offlineCtx.destination);
  // NOTE: OfflineAudioContext.startRendering is async — handled by caller
  // Instead we resample manually here via linear interpolation
  const srcRate = audioBuffer.sampleRate;
  const srcData = audioBuffer.getChannelData(0); // mix to mono from ch0
  // Mix all channels to mono
  if (audioBuffer.numberOfChannels > 1) {
    const ch1 = audioBuffer.getChannelData(1);
    for (let i = 0; i < srcData.length; i++) {
      srcData[i] = (srcData[i] + ch1[i]) / 2;
    }
  }

  const ratio = srcRate / TARGET_RATE;
  const outLen = Math.floor(srcData.length / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = srcData[idx] ?? 0;
    const b = srcData[idx + 1] ?? a;
    const sample = a + frac * (b - a);
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
  }

  // Build WAV container
  const dataLen = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buffer);
  const write = (off: number, val: string) => {
    for (let i = 0; i < val.length; i++) view.setUint8(off + i, val.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);          // PCM chunk size
  view.setUint16(20, 1, true);           // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  write(36, 'data');
  view.setUint32(40, dataLen, true);
  const out = new Uint8Array(buffer);
  out.set(new Uint8Array(pcm.buffer), 44);
  return out;
}

/**
 * Decode any browser-recorded audio blob (WebM/Opus, etc.) to a 16kHz mono WAV.
 */
async function blobToWav(blob: Blob): Promise<Uint8Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  audioCtx.close();
  return encodeWav(audioBuffer);
}

export type VoiceInputState = 'idle' | 'recording' | 'transcribing' | 'error';

export type VoiceInputError = {
  message: string;
  code: 'PERMISSION_DENIED' | 'NO_MICROPHONE' | 'RECORDING_FAILED' | 'TRANSCRIPTION_FAILED' | 'UNSUPPORTED';
};

export interface UseVoiceInputReturn {
  state: VoiceInputState;
  error: VoiceInputError | null;
  isRecording: boolean;
  isTranscribing: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<string | null>;
  clearError: () => void;
  isSupported: boolean;
}

export function useVoiceInput(): UseVoiceInputReturn {
  const [state, setState] = useState<VoiceInputState>('idle');
  const [error, setError] = useState<VoiceInputError | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Check if voice input is supported (Tauri + browser media APIs)
  const isSupported = isTauri() && 
    typeof navigator !== 'undefined' && 
    'mediaDevices' in navigator && 
    'getUserMedia' in navigator.mediaDevices;

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const cleanup = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
  }, []);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError({
        message: 'Voice input is only available in the desktop app',
        code: 'UNSUPPORTED'
      });
      return;
    }

    if (state !== 'idle') {
      return;
    }

    setState('recording');
    setError(null);
    audioChunksRef.current = [];

    try {
      // Request microphone permission and get audio stream
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: true
      });
      
      streamRef.current = stream;

      // Create MediaRecorder
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      // Collect audio data
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onerror = () => {
        setState('error');
        setError({
          message: 'Recording failed. Please try again.',
          code: 'RECORDING_FAILED'
        });
        cleanup();
      };

      // Start recording
      mediaRecorder.start();
      
    } catch (err) {
      console.error('Failed to start recording:', err);
      setState('error');
      
      if (err instanceof Error) {
        if (err.name === 'NotAllowedError') {
          setError({
            message: 'Microphone permission denied. Please allow microphone access and try again.',
            code: 'PERMISSION_DENIED'
          });
        } else if (err.name === 'NotFoundError') {
          setError({
            message: 'No microphone found. Please connect a microphone and try again.',
            code: 'NO_MICROPHONE'
          });
        } else {
          setError({
            message: `Recording failed: ${err.message}`,
            code: 'RECORDING_FAILED'
          });
        }
      } else {
        setError({
          message: 'Recording failed. Please try again.',
          code: 'RECORDING_FAILED'
        });
      }
      
      cleanup();
    }
  }, [isSupported, state, cleanup]);

  const stopRecording = useCallback(async (): Promise<string | null> => {
    if (state !== 'recording' || !mediaRecorderRef.current) {
      return null;
    }

    setState('transcribing');

    return new Promise((resolve) => {
      const mediaRecorder = mediaRecorderRef.current!;
      
      mediaRecorder.onstop = async () => {
        try {
          // Create audio blob from recorded chunks
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          
          if (audioBlob.size === 0) {
            setState('error');
            setError({
              message: 'No audio recorded. Please try speaking louder.',
              code: 'RECORDING_FAILED'
            });
            cleanup();
            resolve(null);
            return;
          }

          // Decode WebM/Opus → 16kHz mono WAV (required by Whisper)
          const wavData = await blobToWav(audioBlob);

          // Save to temporary file
          const tmpDir = await tempDir();
          const fileName = `recording_${Date.now()}.wav`;
          const filePath = `${tmpDir}\\${fileName}`;

          await writeFile(filePath, wavData);

          console.log('Audio saved to:', filePath);

          // Transcribe the audio file
          const transcript = await tauriBackend.transcribeAudio(filePath);
          
          setState('idle');
          cleanup();
          resolve(transcript);
          
        } catch (err) {
          console.error('Transcription failed:', err);
          setState('error');
          setError({
            message: err instanceof Error ? err.message : 'Transcription failed. Please try again.',
            code: 'TRANSCRIPTION_FAILED'
          });
          cleanup();
          resolve(null);
        }
      };

      // Stop recording
      mediaRecorder.stop();
      cleanup();
    });
  }, [state, cleanup]);

  return {
    state,
    error,
    isRecording: state === 'recording',
    isTranscribing: state === 'transcribing',
    startRecording,
    stopRecording,
    clearError,
    isSupported,
  };
}
