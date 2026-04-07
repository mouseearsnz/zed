import React from 'react';
import { useVoiceInput } from '../hooks/useVoiceInput';

interface VoiceInputButtonProps {
  onTranscriptReady: (transcript: string) => void;
  disabled?: boolean;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({ 
  onTranscriptReady, 
  disabled = false 
}) => {
  const {
    error,
    isRecording,
    isTranscribing,
    startRecording,
    stopRecording,
    clearError,
    isSupported,
  } = useVoiceInput();

  const handleClick = async () => {
    if (isRecording) {
      const transcript = await stopRecording();
      if (transcript) {
        onTranscriptReady(transcript);
      }
    } else {
      await startRecording();
    }
  };

  if (!isSupported) {
    return null;
  }

  const getButtonState = (): { label: string; icon: React.ReactNode; color: string } => {
    if (isTranscribing) {
      return {
        label: 'Transcribing...',
        icon: (
          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
        ),
        color: 'bg-blue-600 hover:bg-blue-700',
      };
    }
    
    if (isRecording) {
      return {
        label: 'Stop',
        icon: (
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <rect x="6" y="6" width="12" height="12" rx="2" />
          </svg>
        ),
        color: 'bg-red-600 hover:bg-red-700 animate-pulse',
      };
    }
    
    return {
      label: 'Voice',
      icon: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
        </svg>
      ),
      color: 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50 hover:border-slate-400 hover:text-slate-700',
    };
  };

  const { label, icon, color } = getButtonState();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || isTranscribing}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${color}`}
        title={isRecording ? 'Click to stop recording' : 'Record voice message'}
      >
        {icon}
        {label}
      </button>

      {error && (
        <div className="absolute top-full left-0 mt-2 w-64 bg-red-50 border border-red-200 rounded-lg p-3 shadow-lg z-10">
          <div className="flex items-start gap-2">
            <svg className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="flex-1">
              <p className="text-sm text-red-800">{error.message}</p>
              <button
                onClick={clearError}
                className="text-xs text-red-600 hover:text-red-800 mt-1 underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
