// ── Privacy / EULA Modal ─────────────────────────────────────────────────
// Shown exactly once on a user's first login. Acceptance is recorded in
// localStorage keyed to the user ID, so it persists across sessions.
// If the user declines, they are signed out.

import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

function eulaKey(userId: string) {
  return `xed_eula_accepted_${userId}`;
}

export const PrivacyEulaModal: React.FC = () => {
  const { user, signOut } = useAuth();
  const [hasAccepted, setHasAccepted] = useState<boolean | null>(null);
  const [choice, setChoice] = useState<'yes' | 'no' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (!user) {
      setHasAccepted(null);
      return;
    }
    const stored = localStorage.getItem(eulaKey(user.id));
    setHasAccepted(stored === 'true');
  }, [user?.id]);

  // Not logged in, still resolving, or already accepted
  if (!user || hasAccepted === null || hasAccepted === true) return null;

  const handleContinue = async () => {
    if (!choice) return;
    setIsProcessing(true);

    if (choice === 'yes') {
      localStorage.setItem(eulaKey(user.id), 'true');
      setHasAccepted(true);
    } else {
      await signOut();
    }

    setIsProcessing(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="eula-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
    >
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-6 w-full max-w-md mx-4">
        <h3 id="eula-modal-title" className="text-lg font-semibold text-gray-900 mb-2">
          Privacy Policy
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          Before using Xed, please review and agree to our privacy policy.
          Your data is stored locally on your device. We collect only what is necessary
          to manage your account and subscription.
        </p>

        {/* TODO: Replace with a link to your actual privacy policy */}
        <div className="mb-4 p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-500 max-h-32 overflow-y-auto">
          <p className="font-medium mb-1">Privacy Policy (Placeholder)</p>
          <p>
            This is a placeholder for the full privacy policy. It should describe what
            data is collected, how it is used, how it is stored, and the user's rights
            regarding their data. Replace this text with your actual privacy policy
            before going to production.
          </p>
        </div>

        <p className="text-sm font-medium text-gray-700 mb-3">
          Do you agree to the privacy policy?
        </p>

        <div className="space-y-2 mb-5">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="eula-consent"
              checked={choice === 'yes'}
              onChange={() => setChoice('yes')}
              className="w-4 h-4 text-blue-600"
            />
            <span className="text-sm text-gray-700">Yes, I agree to the privacy policy</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="eula-consent"
              checked={choice === 'no'}
              onChange={() => setChoice('no')}
              className="w-4 h-4 text-blue-600"
            />
            <span className="text-sm text-gray-700">No, I do not agree</span>
          </label>
        </div>

        <button
          onClick={handleContinue}
          disabled={!choice || isProcessing}
          className="w-full py-2 px-4 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isProcessing ? 'Please wait...' : 'Continue'}
        </button>
      </div>
    </div>
  );
};
