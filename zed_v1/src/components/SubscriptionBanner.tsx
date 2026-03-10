// ── Subscription Banner ─────────────────────────────────────────────────
// Displays a contextual banner at the top of the app based on the user's
// subscription/entitlement state. Shows different messages for:
//   - trialing (days remaining)
//   - active (hidden or minimal)
//   - expired/canceled (upgrade CTA)
//   - offline grace (warning)
//   - read-only mode (prominent warning)

import React from 'react';
import { useEntitlement } from '../contexts/EntitlementContext';

export const SubscriptionBanner: React.FC = () => {
  const {
    isLoaded,
    status,
    isReadOnly,
    isOfflineGrace,
    statusMessage,
    startCheckout,
    revalidate,
  } = useEntitlement();

  // Don't show anything while loading
  if (!isLoaded) return null;

  // Active users — no banner needed
  if (status === 'active' && !isOfflineGrace) return null;

  // ── Determine banner style ────────────────────────────────────────
  let bgClass = 'bg-blue-50 border-blue-200 text-blue-800';
  let icon = 'ℹ️';

  if (isReadOnly) {
    bgClass = 'bg-amber-50 border-amber-200 text-amber-900';
    icon = '🔒';
  } else if (isOfflineGrace) {
    bgClass = 'bg-yellow-50 border-yellow-200 text-yellow-800';
    icon = '📡';
  } else if (status === 'trialing') {
    bgClass = 'bg-blue-50 border-blue-200 text-blue-800';
    icon = '⏱️';
  } else if (status === 'past_due') {
    bgClass = 'bg-orange-50 border-orange-200 text-orange-800';
    icon = '⚠️';
  }

  const showUpgradeButton = isReadOnly || status === 'trialing' || status === 'expired' || status === 'canceled';
  const showRetryButton = isOfflineGrace;

  return (
    <div className={`px-4 py-2 border-b ${bgClass} flex items-center justify-between text-sm`}>
      <div className="flex items-center gap-2">
        <span>{icon}</span>
        <span>{statusMessage}</span>
        {isReadOnly && (
          <span className="ml-2 px-2 py-0.5 bg-amber-200 text-amber-900 text-xs font-medium rounded">
            READ-ONLY
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {showRetryButton && (
          <button
            onClick={() => revalidate()}
            className="px-3 py-1 text-xs font-medium bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Retry connection
          </button>
        )}

        {showUpgradeButton && (
          <button
            onClick={() => startCheckout()}
            className="px-3 py-1 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
          >
            {status === 'trialing' ? 'Upgrade — $2/mo' : 'Subscribe — $2/mo'}
          </button>
        )}
      </div>
    </div>
  );
};
