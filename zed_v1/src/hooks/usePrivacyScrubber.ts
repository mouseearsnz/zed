import { useState, useCallback, useEffect } from 'react';
import { privacyScrubber } from '../privacy/scrubber';
import { scrubWithCustomPhrases } from '../privacy/custom-scrubber';
import { ScrubberResult, PrivacySettings } from '../privacy/types';

interface PrivacyScrubberState {
  isScrubbing: boolean;
  scrubberResult: ScrubberResult | null;
  showPreview: boolean;
  originalText: string;
  error: string | null;
  autoScrubEnabled: boolean;
}

interface PrivacyScrubberActions {
  scrubText: (text: string) => Promise<ScrubberResult | null>;
  confirmSend: () => string | null;
  cancelSend: () => void;
  editMessage: () => void;
  getSettings: () => PrivacySettings;
  reopenPreview: () => void;
  clearScrubberResult: () => void;
  scrubWithCustomPhrases: typeof scrubWithCustomPhrases;
  setAutoScrubEnabled: (enabled: boolean) => Promise<void>;
}

export function usePrivacyScrubber(): PrivacyScrubberState & PrivacyScrubberActions {
  const [state, setState] = useState<PrivacyScrubberState>({
    isScrubbing: false,
    scrubberResult: null,
    showPreview: false,
    originalText: '',
    error: null,
    autoScrubEnabled: privacyScrubber.getSettings().autoScrubEnabled
  });

  // Listen for privacy settings changes
  useEffect(() => {
    const handleStorageChange = async () => {
      console.log('🔄 Privacy settings changed, re-scrubbing content');

      setState(prev => ({
        ...prev,
        autoScrubEnabled: privacyScrubber.getSettings().autoScrubEnabled
      }));

      if (state.originalText && state.scrubberResult) {
        try {
          // Re-scrub the original text with new settings
          const newResult = await privacyScrubber.scrub(state.originalText);
          setState(prev => ({
            ...prev,
            scrubberResult: newResult,
            showPreview: prev.showPreview && privacyScrubber.getSettings().previewBeforeSend && newResult.spans.length > 0
          }));
          console.log('✅ Content re-scrubbed with new settings');
        } catch (error) {
          console.error('❌ Failed to re-scrub content after settings change:', error);
        }
      }
    };

    window.addEventListener('privacy-settings-changed', handleStorageChange);
    return () => window.removeEventListener('privacy-settings-changed', handleStorageChange);
  }, [state.originalText, state.scrubberResult]);

  const setAutoScrubEnabled = useCallback(async (enabled: boolean): Promise<void> => {
    setState(prev => ({ ...prev, autoScrubEnabled: enabled }));
    await privacyScrubber.updateSettings({ autoScrubEnabled: enabled });
  }, []);

  const scrubText = useCallback(async (text: string): Promise<ScrubberResult | null> => {
    setState(prev => ({ 
      ...prev, 
      isScrubbing: true, 
      error: null 
    }));

    try {
      const result = await privacyScrubber.scrub(text);
      
      setState(prev => ({
        ...prev,
        isScrubbing: false,
        scrubberResult: result,
        originalText: text,
        showPreview: privacyScrubber.getSettings().previewBeforeSend && result.spans.length > 0
      }));

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      setState(prev => ({
        ...prev,
        isScrubbing: false,
        error: errorMessage
      }));
      return null;
    }
  }, []);

  const confirmSend = useCallback((): string | null => {
    if (!state.scrubberResult) {
      return null;
    }

    setState(prev => ({
      ...prev,
      showPreview: false,
      scrubberResult: null,
      originalText: ''
    }));

    return state.scrubberResult.sanitised;
  }, [state.scrubberResult]);

  const cancelSend = useCallback(() => {
    setState(prev => ({
      ...prev,
      showPreview: false,
      // Keep scrubberResult and originalText so preview can be reopened
      error: null
    }));
  }, []);

  const clearScrubberResult = useCallback(() => {
    setState(prev => ({
      ...prev,
      showPreview: false,
      scrubberResult: null,
      originalText: '',
      error: null
    }));
  }, []);

  const editMessage = useCallback(() => {
    setState(prev => ({
      ...prev,
      showPreview: false,
      scrubberResult: null
    }));
  }, []);

  const getSettings = useCallback(() => {
    return privacyScrubber.getSettings();
  }, []);

  const reopenPreview = useCallback(() => {
    console.log('🔄 reopenPreview called');
    setState(prev => {
      console.log('🔄 reopenPreview state check', {
        hasScrubberResult: !!prev.scrubberResult,
        hasOriginalText: !!prev.originalText,
        currentShowPreview: prev.showPreview
      });
      
      if (prev.scrubberResult && prev.originalText) {
        console.log('✅ Opening preview');
        return {
          ...prev,
          showPreview: true
        };
      }
      console.log('❌ Cannot open preview - missing data');
      return prev;
    });
  }, []);

  return {
    ...state,
    scrubText,
    confirmSend,
    cancelSend,
    editMessage,
    getSettings,
    reopenPreview,
    clearScrubberResult,
    scrubWithCustomPhrases,
    setAutoScrubEnabled
  };
}
