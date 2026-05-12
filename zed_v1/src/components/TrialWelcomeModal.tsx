// ── Trial Welcome Modal ──────────────────────────────────────────────────
// Shown exactly once after signup / first login while the user is trialing.
// Condition: isLoaded && status === 'trialing' && !hasSeenTrialPrompt
// Dismissal: calls dismissTrialPrompt() which flips has_seen_trial_prompt
// via the mark_trial_prompt_seen() Postgres RPC.

import React from 'react';
import { useEntitlement } from '../contexts/EntitlementContext';

function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const TrialWelcomeModal: React.FC = () => {
  const { isLoaded, status, hasSeenTrialPrompt, trialEndsAt, dismissTrialPrompt } =
    useEntitlement();

  // Only show for trialing users who haven't dismissed it yet
  if (!isLoaded || status !== 'trialing' || hasSeenTrialPrompt) {
    return null;
  }

  const trialEndFormatted = trialEndsAt ? formatDate(trialEndsAt) : '30 days from now';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trial-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
    >
      <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-8 w-full max-w-md mx-4">
        {/* Header */}
        <div className="mb-5">
          <h2
            id="trial-modal-title"
            className="text-xl font-semibold text-gray-900"
          >
            Welcome to Xed
          </h2>
        </div>

        {/* Body */}
        <div className="space-y-3 text-sm text-gray-600 mb-7">
          <p>
            You're on a <span className="font-medium text-gray-800">30-day free trial</span>.
            During your trial you can use Xed normally with your own API keys — no
            restrictions.
          </p>
          <p>
            Your trial ends on{' '}
            <span className="font-medium text-gray-800">{trialEndFormatted}</span>. After
            that, Xed will switch to read-only mode unless you subscribe ($2/month).
          </p>
          <p className="text-gray-500">
            You can bring your own OpenAI, Anthropic, or Gemini API keys. Xed never stores
            or forwards them — all model calls happen locally.
          </p>
        </div>

        {/* CTA */}
        <button
          onClick={dismissTrialPrompt}
          className="w-full py-2.5 px-4 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 transition-colors"
        >
          Start using Xed
        </button>
      </div>
    </div>
  );
};
