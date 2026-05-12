// ── Entitlement Context ─────────────────────────────────────────────────
// Provides subscription/entitlement state to the entire app.
// Handles:
//   - Initial entitlement check on login
//   - Periodic revalidation (every 15 min)
//   - Offline grace fallback
//   - Dev harness override
//
// Components consume this to decide whether to allow new chat/project
// creation, show upgrade banners, etc.

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import {
  checkEntitlement,
  getCachedEntitlement,
  initialEntitlementState,
  createCheckoutSession,
  markTrialPromptSeen as markTrialPromptSeenService,
} from '../services/subscription/entitlement-service';
import type { EntitlementState } from '../types/subscription';
import { REVALIDATION_INTERVAL_MS } from '../types/subscription';

interface EntitlementContextType extends EntitlementState {
  /** Force a re-check of entitlements (e.g. after checkout completes) */
  revalidate: () => Promise<void>;
  /** Open a Stripe Checkout session in the user's browser */
  startCheckout: () => Promise<void>;
  /** Mark the trial welcome prompt as seen (called when user dismisses modal) */
  dismissTrialPrompt: () => Promise<void>;
}

const EntitlementContext = createContext<EntitlementContextType | undefined>(undefined);

// Default state when no EntitlementProvider is present (e.g. Supabase not configured).
// Grants full access so the app works normally without auth.
const DEFAULT_ENTITLEMENT: EntitlementContextType = {
  isLoaded: true,
  isChecking: false,
  status: 'active',
  mode: 'full',
  canCreateChat: true,
  canCreateProject: true,
  isReadOnly: false,
  canUseModels: true,
  hasSeenTrialPrompt: true,
  trialEndsAt: null,
  currentPeriodEndsAt: null,
  isOfflineGrace: false,
  offlineGraceUntil: null,
  lastValidatedAt: null,
  statusMessage: '',
  error: null,
  revalidate: async () => {},
  startCheckout: async () => {},
  dismissTrialPrompt: async () => {},
};

export function useEntitlement(): EntitlementContextType {
  const ctx = useContext(EntitlementContext);
  // When no provider exists (auth not configured), return permissive defaults
  if (!ctx) return DEFAULT_ENTITLEMENT;
  return ctx;
}

export const EntitlementProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [state, setState] = useState<EntitlementState>(initialEntitlementState());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Perform an entitlement check ──────────────────────────────────
  const performCheck = useCallback(async () => {
    if (!user) return;

    setState(prev => ({ ...prev, isChecking: true }));

    try {
      const result = await checkEntitlement(user.id);
      setState(result);
    } catch (err) {
      console.error('[Entitlement] Check failed:', err);
      setState(prev => ({
        ...prev,
        isChecking: false,
        error: err instanceof Error ? err.message : 'Entitlement check failed',
      }));
    }
  }, [user]);

  // ── On user change: load cached state immediately, then check server ─
  useEffect(() => {
    if (!isAuthenticated || !user) {
      // Not logged in — reset to initial (read-only) state
      setState(initialEntitlementState());
      return;
    }

    // 1. Immediately show cached entitlement for fast UI
    const cached = getCachedEntitlement(user.id);
    if (cached) {
      setState(cached);
    }

    // 2. Then check the server
    performCheck();
  }, [user, isAuthenticated, performCheck]);

  // ── Periodic revalidation ─────────────────────────────────────────
  useEffect(() => {
    if (!isAuthenticated || !user) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    // Set up periodic revalidation
    intervalRef.current = setInterval(() => {
      console.log('[Entitlement] Periodic revalidation...');
      performCheck();
    }, REVALIDATION_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isAuthenticated, user, performCheck]);

  // ── Public actions ────────────────────────────────────────────────
  const revalidate = useCallback(async () => {
    await performCheck();
  }, [performCheck]);

  const startCheckout = useCallback(async () => {
    try {
      const checkoutUrl = await createCheckoutSession();
      // Open in the user's default browser
      // In Tauri, we'd use the opener plugin; in browser, window.open
      window.open(checkoutUrl, '_blank');
    } catch (err) {
      console.error('[Entitlement] Failed to start checkout:', err);
      setState(prev => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to open checkout',
      }));
    }
  }, []);

  const dismissTrialPrompt = useCallback(async () => {
    // Optimistically update local state so the modal closes immediately
    setState(prev => ({ ...prev, hasSeenTrialPrompt: true }));
    try {
      await markTrialPromptSeenService();
    } catch (err) {
      console.error('[Entitlement] Failed to persist trial prompt dismissal:', err);
      // Non-fatal: the modal won't reappear until the next server check
      // because we already flipped local state optimistically.
    }
  }, []);

  const value: EntitlementContextType = {
    ...state,
    revalidate,
    startCheckout,
    dismissTrialPrompt,
  };

  return (
    <EntitlementContext.Provider value={value}>
      {children}
    </EntitlementContext.Provider>
  );
};
