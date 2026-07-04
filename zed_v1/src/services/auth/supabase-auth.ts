// ── Supabase Auth Service ────────────────────────────────────────────────
// Wraps Supabase JS client for sign-up, login, logout, and session
// management. The desktop app uses this to obtain a JWT that is sent
// to edge functions for entitlement checks.
//
// ENV VARS (set in .env or .env.local):
//   VITE_SUPABASE_URL       — your Supabase project URL
//   VITE_SUPABASE_ANON_KEY  — your Supabase anon/public key

import { createClient, SupabaseClient, Session, User } from '@supabase/supabase-js';
import type { AuthUser } from '../../types/subscription';

// ── Singleton Supabase client ───────────────────────────────────────────

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let _client: SupabaseClient | null = null;

/** Returns true when Supabase credentials are present in env vars. */
function isSupabaseConfigured(): boolean {
  return !!(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getSupabaseClient(): SupabaseClient | null {
  if (_client) return _client;

  if (!isSupabaseConfigured()) {
    console.warn(
      '[Auth] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. ' +
      'Auth is disabled. Set these in your .env file. See docs/architecture/subscription.md.'
    );
    return null;
  }

  _client = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: {
      persistSession: true,        // Persist session in localStorage
      autoRefreshToken: true,       // Auto-refresh JWT before expiry
      detectSessionInUrl: false,    // Desktop app — no URL-based auth
    },
  });

  return _client;
}

// ── Public API ──────────────────────────────────────────────────────────

export const SupabaseAuth = {
  /** Returns true if Supabase credentials are configured. */
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  /** Get the raw Supabase client (for edge function calls, etc.) */
  getClient(): SupabaseClient | null {
    return getSupabaseClient();
  },

  /** Sign up with email + password. Triggers a confirmation email. */
  async signUp(email: string, password: string): Promise<{ user: AuthUser | null; session: boolean; error: string | null }> {
    const client = getSupabaseClient();
    if (!client) return { user: null, session: false, error: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.' };
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: 'https://xedapp.com/confirmed' },
    });

    if (error) {
      console.error('[Auth] Sign-up failed:', error.message);
      return { user: null, session: false, error: error.message };
    }

    // data.session is null when email confirmation is required.
    // Only treat the user as authenticated if a real session exists.
    const hasSession = !!data.session;
    console.log('[Auth] Sign-up result — session:', hasSession ? 'active' : 'pending email confirmation');

    return {
      user: hasSession && data.user ? mapUser(data.user) : null,
      session: hasSession,
      error: null,
    };
  },

  /** Sign in with email + password. */
  async signIn(email: string, password: string): Promise<{ user: AuthUser | null; error: string | null }> {
    const client = getSupabaseClient();
    if (!client) return { user: null, error: 'Supabase is not configured.' };
    const { data, error } = await client.auth.signInWithPassword({ email, password });

    if (error) {
      console.error('[Auth] Sign-in failed:', error.message);
      return { user: null, error: error.message };
    }

    return {
      user: data.user ? mapUser(data.user) : null,
      error: null,
    };
  },

  /** Sign out the current user. */
  async signOut(): Promise<{ error: string | null }> {
    const client = getSupabaseClient();
    if (!client) return { error: null };
    const { error } = await client.auth.signOut();
    if (error) {
      console.error('[Auth] Sign-out failed:', error.message);
      return { error: error.message };
    }
    return { error: null };
  },

  /** Get the current session (JWT + user). Returns null if not logged in. */
  async getSession(): Promise<{ session: Session | null; user: AuthUser | null }> {
    const client = getSupabaseClient();
    if (!client) return { session: null, user: null };
    const { data: { session } } = await client.auth.getSession();

    if (!session) {
      return { session: null, user: null };
    }

    return {
      session,
      user: mapUser(session.user),
    };
  },

  /** Get the current access token (JWT) for Authorization headers. */
  async getAccessToken(): Promise<string | null> {
    const { session } = await this.getSession();
    return session?.access_token ?? null;
  },

  /**
   * Subscribe to auth state changes.
   * Returns an unsubscribe function.
   */
  onAuthStateChange(callback: (user: AuthUser | null) => void): () => void {
    const client = getSupabaseClient();
    if (!client) {
      // No Supabase configured — return a no-op unsubscribe
      return () => {};
    }
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      callback(session?.user ? mapUser(session.user) : null);
    });
    return () => subscription.unsubscribe();
  },
};

// ── Helpers ─────────────────────────────────────────────────────────────

function mapUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email ?? '',
    created_at: user.created_at,
  };
}
