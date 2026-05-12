// ── Auth Context ────────────────────────────────────────────────────────
// Provides authentication state to the entire app. Wraps Supabase Auth
// and exposes login/signup/logout actions plus the current user.
//
// Usage:
//   <AuthProvider>
//     <EntitlementProvider>
//       <App />
//     </EntitlementProvider>
//   </AuthProvider>

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { SupabaseAuth } from '../services/auth/supabase-auth';
import { clearEntitlementCache } from '../services/subscription/entitlement-service';
import type { AuthUser, AuthState } from '../types/subscription';

interface AuthContextType extends AuthState {
  signUp: (email: string, password: string) => Promise<{ error: string | null; session?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Default state when no AuthProvider is present (e.g. Supabase not configured).
const DEFAULT_AUTH: AuthContextType = {
  user: null,
  isLoading: false,
  isAuthenticated: false,
  error: null,
  signUp: async () => ({ error: 'Auth not configured' }),
  signIn: async () => ({ error: 'Auth not configured' }),
  signOut: async () => {},
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  // When no provider exists (auth not configured), return safe defaults
  if (!ctx) return DEFAULT_AUTH;
  return ctx;
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AuthState>({
    user: null,
    isLoading: true,
    isAuthenticated: false,
    error: null,
  });

  // On mount, check for existing session
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const { user } = await SupabaseAuth.getSession();
        if (mounted) {
          setState({
            user,
            isLoading: false,
            isAuthenticated: !!user,
            error: null,
          });
        }
      } catch (err) {
        if (mounted) {
          setState({
            user: null,
            isLoading: false,
            isAuthenticated: false,
            error: err instanceof Error ? err.message : 'Failed to restore session',
          });
        }
      }
    }

    init();

    // Listen for auth state changes (e.g. token refresh, sign out from another tab)
    const unsubscribe = SupabaseAuth.onAuthStateChange((user: AuthUser | null) => {
      if (mounted) {
        setState(prev => ({
          ...prev,
          user,
          isAuthenticated: !!user,
          error: null,
        }));
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));
    const result = await SupabaseAuth.signUp(email, password);

    if (result.error) {
      setState(prev => ({ ...prev, isLoading: false, error: result.error }));
      return { error: result.error };
    }

    // If email confirmation is required, result.session is false and result.user
    // is null. Stay on the login screen — LoginScreen already shows the
    // "Check your email" success message.
    setState({
      user: result.user,
      isLoading: false,
      isAuthenticated: result.session,
      error: null,
    });
    return { error: null };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setState(prev => ({ ...prev, isLoading: true, error: null }));
    const result = await SupabaseAuth.signIn(email, password);

    if (result.error) {
      setState(prev => ({ ...prev, isLoading: false, error: result.error }));
      return { error: result.error };
    }

    setState({
      user: result.user,
      isLoading: false,
      isAuthenticated: !!result.user,
      error: null,
    });
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    // Clear entitlement cache for the current user before signing out
    if (state.user) {
      clearEntitlementCache(state.user.id);
    }
    await SupabaseAuth.signOut();
    setState({
      user: null,
      isLoading: false,
      isAuthenticated: false,
      error: null,
    });
  }, [state.user]);

  const value: AuthContextType = {
    ...state,
    signUp,
    signIn,
    signOut,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
