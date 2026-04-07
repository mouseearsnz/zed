import { useState, useCallback, useRef } from 'react';
import { isTauri } from '../services/tauri-backend';
import * as tauriBackend from '../services/tauri-backend';
import { writeFile } from '@tauri-apps/plugin-fs';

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

          // Save to temporary file
          const tempDir = '/tmp';
          const fileName = `recording_${Date.now()}.webm`;
          const filePath = `${tempDir}/${fileName}`;
          
          // Convert blob to array buffer and save
          const arrayBuffer = await audioBlob.arrayBuffer();
          const uint8Array = new Uint8Array(arrayBuffer);
          
          // Write file using Tauri
          await writeFile(filePath, uint8Array);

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
