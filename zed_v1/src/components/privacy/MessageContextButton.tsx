import { useState } from 'react';
import { ChatMessage } from '../../types';

interface MessageContextButtonProps {
  message: ChatMessage;
}

export function MessageContextButton({ message }: MessageContextButtonProps) {
  const [showOriginal, setShowOriginal] = useState(false);

  // Only show for user messages that have redactions and different original content
  if (message.role !== 'user' || !message.hasRedactions || !message.originalContent) {
    return null;
  }

  // Additional check: only show if original content is actually different from displayed content
  if (message.originalContent === message.content) {
    return null;
  }

  return (
    <>
      <div className="mt-2">
        <button
          onClick={() => setShowOriginal(true)}
          className="inline-flex items-center space-x-1 text-xs text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded transition-colors"
          title="View original message before privacy scrubbing"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>View Original</span>
        </button>
      </div>

      {showOriginal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full mx-4 max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="border-b border-gray-200 px-6 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">
                    Original Message (Before Privacy Scrubbing)
                  </h3>
                  <p className="text-sm text-gray-600 mt-1">
                    This content was NOT sent to the AI provider
                  </p>
                </div>
                <button
                  onClick={() => setShowOriginal(false)}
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
              <div className="space-y-4">
                {/* Warning Message */}
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                  <div className="flex items-start space-x-3">
                    <svg className="w-5 h-5 text-amber-600 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 15.5c-.77.833.192 2.5 1.732 2.5z" />
                    </svg>
                    <div>
                      <h4 className="text-sm font-medium text-amber-800">Privacy Notice</h4>
                      <p className="text-sm text-amber-700 mt-1">
                        The original message below contains sensitive information that was automatically detected and redacted before sending to the AI provider. This original content was <strong>never sent</strong> and is only shown here for your reference.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Original Content */}
                <div>
                  <h4 className="text-sm font-medium text-gray-900 mb-2">Original Content:</h4>
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                    <div className="text-sm text-gray-800 whitespace-pre-wrap">
                      {message.originalContent}
                    </div>
                  </div>
                </div>

                {/* What Was Actually Sent */}
                <div>
                  <h4 className="text-sm font-medium text-gray-900 mb-2">What Was Sent to AI:</h4>
                  <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                    <div className="text-sm text-green-800 whitespace-pre-wrap">
                      {message.content}
                    </div>
                  </div>
                </div>

                {/* Redaction Summary */}
                {message.redactionSpans && message.redactionSpans.length > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <h4 className="text-sm font-medium text-blue-900 mb-2">Redactions Applied:</h4>
                    <div className="text-sm text-blue-800">
                      {(() => {
                        const spans = message.redactionSpans;
                        return (
                          <>
                            {spans.length} item{spans.length !== 1 ? 's' : ''} redacted:
                            <ul className="mt-1 ml-4 list-disc space-y-1">
                              {Array.from(
                                new Set(spans.map(span => span.type))
                              ).map(type => (
                                <li key={type}>
                                  {type.replace('_', ' ')} ({spans.filter(s => s.type === type).length})
                                </li>
                              ))}
                            </ul>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-gray-200 px-6 py-4 bg-gray-50">
              <div className="flex justify-end">
                <button
                  onClick={() => setShowOriginal(false)}
                  className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:border-gray-500 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
