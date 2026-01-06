import React, { useRef, useEffect } from 'react';
import { ScrubberResult } from '../../privacy/types';
import { RedactionHighlighter, RedactionSummary } from './RedactionHighlighter';

interface PrivacyPreviewModalProps {
  isOpen: boolean;
  originalText: string;
  scrubberResult: ScrubberResult | null;
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
}

export function PrivacyPreviewModal({
  isOpen,
  originalText,
  scrubberResult,
  onConfirm,
  onCancel,
  onEdit
}: PrivacyPreviewModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      // Store current focus element
      previousFocusRef.current = document.activeElement as HTMLElement;
      // Focus first focusable element in modal
      setTimeout(() => {
        const firstFocusable = modalRef.current?.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') as HTMLElement;
        firstFocusable?.focus();
      }, 0);
    } else {
      // Restore focus when modal closes
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen) {
        onCancel();
      }
      if (event.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') as NodeListOf<HTMLElement>;
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        
        if (event.shiftKey) {
          if (document.activeElement === firstElement) {
            event.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            event.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Prevent body scroll
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onCancel]);
  if (!isOpen) return null;

  const hasRedactions = scrubberResult && scrubberResult.spans.length > 0;

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-[9999]" onClick={(e) => e.target === e.currentTarget && onCancel()}
         onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <div ref={modalRef} className="bg-white rounded-lg shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden outline-none" 
           onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">
                Privacy Scrubber Preview
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                Review how your message will be sanitized before sending
              </p>
            </div>
            <button
              onClick={onCancel}
              className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="px-6 py-4 overflow-y-auto" style={{ maxHeight: '60vh' }}>
          {scrubberResult && (
            <div className="space-y-6">
              {/* Redaction Summary */}
              <div>
                <RedactionSummary spans={scrubberResult.spans} />
              </div>

              {/* Original Text */}
              <div>
                <h3 className="text-sm font-medium text-gray-900 mb-2">
                  Original Message
                </h3>
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                  <div className="text-sm text-gray-800 whitespace-pre-wrap">
                    {originalText}
                  </div>
                </div>
              </div>

              {/* Sanitized Text */}
              <div>
                <h3 className="text-sm font-medium text-gray-900 mb-2">
                  {hasRedactions ? 'Sanitized Message (with redactions highlighted)' : 'Sanitized Message'}
                </h3>
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                  {hasRedactions ? (
                    <RedactionHighlighter 
                      text={originalText} 
                      spans={scrubberResult.spans} 
                    />
                  ) : (
                    <div className="text-sm text-gray-800 whitespace-pre-wrap">
                      {scrubberResult.sanitised}
                    </div>
                  )}
                </div>
              </div>

              {/* What will be sent */}
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h3 className="text-sm font-medium text-blue-900 mb-2">
                  What will be sent to the AI provider:
                </h3>
                <div className="text-sm text-blue-800 font-mono whitespace-pre-wrap bg-white rounded p-3 border border-blue-100">
                  {scrubberResult.sanitised}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-200 px-6 py-4 bg-gray-50">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              {hasRedactions ? (
                <div className="flex items-center space-x-2">
                  <svg className="w-4 h-4 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 15.5c-.77.833.192 2.5 1.732 2.5z" />
                  </svg>
                  <span>Redactions have been applied to protect sensitive information</span>
                </div>
              ) : (
                <div className="flex items-center space-x-2">
                  <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>No sensitive content detected - message will be sent as-is</span>
                </div>
              )}
            </div>

            <div className="flex space-x-3">
              <button
                onClick={onEdit}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
              >
                Edit Message
              </button>
              <button
                onClick={onCancel}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={onConfirm}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
              >
                Send Sanitized Message
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PrivacyPreviewTriggerProps {
  onPreview: (originalText: string, result: ScrubberResult) => void;
  children: React.ReactNode;
  originalText: string;
  scrubberResult: ScrubberResult | null;
  disabled?: boolean;
}

export function PrivacyPreviewTrigger({
  onPreview,
  children,
  originalText,
  scrubberResult,
  disabled = false
}: PrivacyPreviewTriggerProps) {
  const handleClick = () => {
    if (disabled || !scrubberResult) return;
    onPreview(originalText, scrubberResult);
  };

  return (
    <button
      onClick={handleClick}
      disabled={disabled || !scrubberResult}
      className="disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}
