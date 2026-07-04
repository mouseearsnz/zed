import React from 'react';
import { RedactionSpan, getCandyColor } from '../../privacy/types';
import './RedactionColors.css';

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
    // Add text before redaction
    if (span.start > lastIndex) {
      highlightedParts.push(
        <span key={`text-${lastIndex}`}>
          {text.substring(lastIndex, span.start)}
        </span>
      );
    }

    // Add the redacted part with color-coded highlighting
    const originalText = text.substring(span.start, span.end);
    const isCustom = span.customColor != null;
    const candyColor = isCustom ? getCandyColor(span.customColor) : null;
    const isRampart = span.source === 'rampart';
    highlightedParts.push(
      <span
        key={`redaction-${span.start}`}
        className={`${isCustom ? 'privacy-redaction' : `privacy-redaction privacy-type-${span.type}`}${isRampart ? ' privacy-source-rampart' : ''}`}
        style={candyColor ? { background: candyColor.bg, borderColor: candyColor.border, color: candyColor.text } : undefined}
        title={`${span.label}${isRampart ? ' - Smart Scrub (Rampart)' : ''}: ${originalText}`}
      >
        <span className="font-medium">{span.token}</span>
        {isRampart && (
          <sup className="ml-0.5 text-[0.6rem] font-semibold text-purple-700" aria-label="Detected by Smart Scrub (Rampart)">
            AI
          </sup>
        )}

        {/* Tooltip on hover */}
        <div className="privacy-tooltip">
          <div className="font-medium">{span.label}</div>
          {!isCustom && <div>Tier {span.tier}</div>}
          {isRampart && <div className="text-purple-300">Smart Scrub (Rampart enhanced detection)</div>}
          <div>Original: {originalText}</div>
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1">
            <div className="border-4 border-transparent border-t-current"></div>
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
    <span className={`text-sm whitespace-pre-wrap ${className}`}>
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

  // Group spans by privacy type
  const spansByType = spans.reduce((acc, span) => {
    if (!acc[span.type]) {
      acc[span.type] = [];
    }
    acc[span.type].push(span);
    return acc;
  }, {} as Record<string, RedactionSpan[]>);

  const typeCounts = Object.entries(spansByType).map(([type, typeSpans]) => ({
    type,
    count: typeSpans.length,
    tier: typeSpans[0]?.tier || 1,
    label: typeSpans[0]?.label || type,
    sampleToken: typeSpans[0]?.token || '[REDACTED]'
  }));

  const rampartCount = spans.filter(s => s.source === 'rampart').length;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center space-x-2 text-orange-600">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 15.5c-.77.833.192 2.5 1.732 2.5z" />
        </svg>
        <span className="text-sm font-medium">
          {spans.length} redaction{spans.length !== 1 ? 's' : ''} applied
        </span>
        {rampartCount > 0 && (
          <span className="text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
            {rampartCount} via Smart Scrub
          </span>
        )}
      </div>

      <div className="space-y-1">
        {typeCounts.map(({ type, count, label, sampleToken }) => (
          <div key={type} className="flex items-center justify-between text-xs bg-gray-50 px-2 py-1 rounded">
            <span className="font-mono">{label}</span>
            <span className="flex items-center space-x-2">
              <span className={`privacy-redaction privacy-type-${type} px-2 py-0.5 rounded`}>
                {sampleToken}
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
