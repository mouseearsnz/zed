// ── Login / Sign-Up Screen ──────────────────────────────────────────────
// Shown when the user is not authenticated. Provides email+password
// sign-in and sign-up forms. Replaces the main app UI until auth succeeds.

import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import logo from '../assets/logo.png';

export const LoginScreen: React.FC = () => {
  const { signIn, signUp, isLoading, error: authError } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [signUpSuccess, setSignUpSuccess] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [privacyChoice, setPrivacyChoice] = useState<'yes' | 'no' | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSignUpSuccess(false);

    if (!email.trim() || !password.trim()) {
      setLocalError('Please enter both email and password.');
      return;
    }

    if (mode === 'signin') {
      const { error } = await signIn(email.trim(), password);
      if (error) setLocalError(error);
    } else {
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      // Show the privacy policy consent modal before proceeding
      setPrivacyChoice(null);
      setShowPrivacyModal(true);
    }
  };

  const handlePrivacyConfirm = async () => {
    setShowPrivacyModal(false);

    if (privacyChoice === 'no' || !privacyChoice) {
      // User declined — go back to sign-in screen
      setMode('signin');
      setLocalError(null);
      setEmail('');
      setPassword('');
      return;
    }

    // User agreed — proceed with sign-up
    const { error } = await signUp(email.trim(), password);
    if (error) {
      setLocalError(error);
    } else {
      setSignUpSuccess(true);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm">
        {/* Logo / Title */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-semibold text-slate-700">Xed</h1>
          <div className="flex justify-center mt-4">
            <img src={logo} alt="Xed Logo" className="h-16 w-16" />
          </div>
          <p className="text-sm text-slate-400 mt-4">Local-first AI workspace</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-medium text-gray-900 mb-4">
            {mode === 'signin' ? 'Sign in' : 'Create account'}
          </h2>

          {/* Success message for sign-up */}
          {signUpSuccess && (
            <div className="mb-4 bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">
              Account created! Check your email to confirm, then sign in.
            </div>
          )}

          {/* Error */}
          {displayError && (
            <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">
              {displayError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                placeholder="you@example.com"
                disabled={isLoading}
                autoFocus
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                disabled={isLoading}
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2 px-4 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </form>

          {/* Toggle mode */}
          <div className="mt-4 text-center">
            {mode === 'signin' ? (
              <p className="text-sm text-gray-500">
                Don't have an account?{' '}
                <button
                  onClick={() => { setMode('signup'); setLocalError(null); setSignUpSuccess(false); }}
                  className="text-blue-600 hover:underline font-medium"
                >
                  Sign up free
                </button>
              </p>
            ) : (
              <p className="text-sm text-gray-500">
                Already have an account?{' '}
                <button
                  onClick={() => { setMode('signin'); setLocalError(null); setSignUpSuccess(false); }}
                  className="text-blue-600 hover:underline font-medium"
                >
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>

        {/* Footer note */}
        <p className="text-xs text-gray-400 text-center mt-6">
          30-day free trial. Then $2/month. Cancel anytime.
        </p>
      </div>

      {/* ── Privacy Policy Consent Modal ──────────────────────────────── */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-6 w-full max-w-md mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Privacy Policy</h3>
            <p className="text-sm text-gray-600 mb-4">
              Before creating your account, please review and agree to our privacy policy.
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
                  name="privacy-consent"
                  checked={privacyChoice === 'yes'}
                  onChange={() => setPrivacyChoice('yes')}
                  className="w-4 h-4 text-blue-600"
                />
                <span className="text-sm text-gray-700">Yes, I agree to the privacy policy</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="privacy-consent"
                  checked={privacyChoice === 'no'}
                  onChange={() => setPrivacyChoice('no')}
                  className="w-4 h-4 text-blue-600"
                />
                <span className="text-sm text-gray-700">No, I do not agree</span>
              </label>
            </div>

            <button
              onClick={handlePrivacyConfirm}
              disabled={!privacyChoice || isLoading}
              className="w-full py-2 px-4 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading ? 'Please wait...' : 'Continue'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
