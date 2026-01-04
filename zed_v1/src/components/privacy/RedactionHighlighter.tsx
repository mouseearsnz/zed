import React from 'react';
import { RedactionSpan } from '../../privacy/types';

interface RedactionHighlighterProps {
  text: string;
  spans: RedactionSpan[];
  className?: string;
}

export function RedactionHighlighter({ text, spans, className = '' }: RedactionHighlighterProps) {
  if (spans.length === 0) {
    return <span className={className}>{text}</span>;
  }

  // Sort spans by start position
  const sortedSpans = [...spans].sort((a, b) => a.start - b.start);

  const highlightedParts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const span of sortedSpans) {
    // Add text before the redaction
    if (span.start > lastIndex) {
      highlightedParts.push(
        <span key={`text-${lastIndex}`}>
          {text.substring(lastIndex, span.start)}
        </span>
      );
    }

    // Add the redacted part with highlighting
    const originalText = text.substring(span.start, span.end);
    highlightedParts.push(
      <span
        key={`redaction-${span.start}`}
        className="bg-red-100 text-red-800 px-1 rounded border border-red-200 relative group"
        title={`Redacted by ${span.ruleId}: ${originalText}`}
      >
        <span className="font-medium">{span.token || span.replacement}</span>
        
        {/* Tooltip on hover */}
        <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 bg-gray-900 text-white text-xs rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
          <div className="font-medium">{span.ruleId}</div>
          <div>Original: {originalText}</div>
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1">
            <div className="border-4 border-transparent border-t-gray-900"></div>
          </div>
        </div>
      </span>
    );

    lastIndex = span.end;
  }

  // Add remaining text after the last redaction
  if (lastIndex < text.length) {
    highlightedParts.push(
      <span key={`text-${lastIndex}`}>
        {text.substring(lastIndex)}
      </span>
    );
  }

  return (
    <span className={`font-mono text-sm ${className}`}>
      {highlightedParts}
    </span>
  );
}

interface RedactionSummaryProps {
  spans: RedactionSpan[];
  className?: string;
}

export function RedactionSummary({ spans, className = '' }: RedactionSummaryProps) {
  if (spans.length === 0) {
    return (
      <div className={`flex items-center space-x-2 text-green-600 ${className}`}>
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span className="text-sm">No sensitive content detected</span>
      </div>
    );
  }

  // Group spans by rule
  const spansByRule = spans.reduce((acc, span) => {
    if (!acc[span.ruleId]) {
      acc[span.ruleId] = [];
    }
    acc[span.ruleId].push(span);
    return acc;
  }, {} as Record<string, RedactionSpan[]>);

  const ruleCounts = Object.entries(spansByRule).map(([ruleId, ruleSpans]) => ({
    ruleId,
    count: ruleSpans.length,
    replacement: ruleSpans[0].replacement
  }));

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center space-x-2 text-orange-600">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 15.5c-.77.833.192 2.5 1.732 2.5z" />
        </svg>
        <span className="text-sm font-medium">
          {spans.length} redaction{spans.length !== 1 ? 's' : ''} applied
        </span>
      </div>

      <div className="space-y-1">
        {ruleCounts.map(({ ruleId, count, replacement }) => (
          <div key={ruleId} className="flex items-center justify-between text-xs text-gray-600 bg-gray-50 px-2 py-1 rounded">
            <span className="font-mono">{ruleId}</span>
            <span className="flex items-center space-x-2">
              <span className="bg-red-100 text-red-800 px-2 py-0.5 rounded">
                {replacement}
              </span>
              <span className="text-gray-500">
                {count} time{count !== 1 ? 's' : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
