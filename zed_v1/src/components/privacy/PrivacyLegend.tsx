import { useState } from 'react';
import { RedactionSpan } from '../../privacy/types';
import './RedactionColors.css';

function getTierColor(tier: number): string {
  switch (tier) {
    case 4: return 'bg-red-100 text-red-700';
    case 3: return 'bg-orange-100 text-orange-700';
    case 2: return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-gray-100 text-gray-700';
  }
}

interface PrivacyLegendProps {
  spans: RedactionSpan[];
  className?: string;
}

interface LegendItem {
  type: string;
  label: string;
  tier: number;
  count: number;
  color: string;
  visible: boolean;
}

export function PrivacyLegend({ spans, className = '' }: PrivacyLegendProps) {
  const [visibleTypes, setVisibleTypes] = useState<Set<string>>(new Set());

  if (spans.length === 0) {
    return null;
  }

  // Group spans by type and count them
  const spansByType = spans.reduce((acc, span) => {
    if (!acc[span.type]) {
      acc[span.type] = {
        type: span.type,
        label: span.label,
        tier: span.tier,
        count: 0,
        color: `privacy-type-${span.type}`,
        visible: true
      };
    }
    acc[span.type].count++;
    return acc;
  }, {} as Record<string, LegendItem>);

  const legendItems = Object.values(spansByType).sort((a, b) => a.tier - b.tier);

  const toggleVisibility = (type: string) => {
    setVisibleTypes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(type)) {
        newSet.delete(type);
      } else {
        newSet.add(type);
      }
      return newSet;
    });
  };

  return (
    <div className={`bg-white border border-gray-200 rounded-lg p-4 shadow-sm ${className}`}>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-900">Privacy Types Detected</h3>
        <button
          onClick={() => setVisibleTypes(new Set())}
          className="text-xs text-gray-500 hover:text-gray-700"
        >
          Show All
        </button>
      </div>

      <div className="space-y-2">
        {legendItems.map((item) => (
          <div
            key={item.type}
            className="flex items-center justify-between p-2 rounded border border-gray-100"
          >
            <div className="flex items-center space-x-3">
              <button
                onClick={() => toggleVisibility(item.type)}
                className="flex items-center space-x-2"
              >
                <div className={`w-3 h-3 rounded privacy-type-${item.type} ${visibleTypes.has(item.type) ? 'opacity-100' : 'opacity-30'}`} />
                <span className={`text-sm font-medium ${visibleTypes.has(item.type) ? 'text-gray-900' : 'text-gray-400'}`}>
                  {item.label}
                </span>
              </button>
              
              <span className={`text-xs px-2 py-1 rounded ${getTierColor(item.tier)}`}>
                Tier {item.tier}
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <span className={`privacy-redaction privacy-type-${item.type} px-2 py-1 rounded text-xs`}>
                {item.count}
              </span>
              <span className="text-xs text-gray-500">
                found
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 pt-3 border-t border-gray-200">
        <div className="text-xs text-gray-500 space-y-1">
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded privacy-type-NAME opacity-100" />
            <span>Tier 1: Low Risk (Names, IDs)</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded privacy-type-EMAIL opacity-100" />
            <span>Tier 2: Medium Risk (Email, Phone)</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded privacy-type-IP_ADDRESS opacity-100" />
            <span>Tier 3: High Risk (IP, File Paths)</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 rounded privacy-type-API_KEY opacity-100" />
            <span>Tier 4: Critical (Keys, Passwords)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
