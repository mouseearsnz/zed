// ── Entitlement Service ─────────────────────────────────────────────────
// Responsible for:
//   1. Fetching entitlements from the Supabase edge function
//   2. Caching the response in localStorage for offline grace
//   3. Determining if the cached entitlement is still within grace period
//   4. Providing the dev harness override for testing
//
// The desktop app calls checkEntitlement() on startup and periodically.
// If the network is unavailable, it falls back to the cached entitlement
// until offline_grace_until expires (default: 3 days from last validation).

import { SupabaseAuth } from '../auth/supabase-auth';
import type {
  EntitlementResponse,
  CachedEntitlement,
  EntitlementState,
  SubscriptionStatus,
} from '../../types/subscription';
import {
  ENTITLEMENT_CACHE_KEY_PREFIX,
  DEV_ENTITLEMENT_OVERRIDE_KEY,
} from '../../types/subscription';

// ── Cache helpers ───────────────────────────────────────────────────────

function cacheKey(userId: string): string {
  return `${ENTITLEMENT_CACHE_KEY_PREFIX}${userId}`;
}

function writeCacheEntry(userId: string, response: EntitlementResponse): void {
  const entry: CachedEntitlement = {
    ...response,
    cached_at: new Date().toISOString(),
    user_id: userId,
  };
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(entry));
  } catch (err) {
    console.warn('[Entitlement] Failed to write cache:', err);
  }
}

function readCacheEntry(userId: string): CachedEntitlement | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as CachedEntitlement;
  } catch {
    return null;
  }
}

export function clearEntitlementCache(userId: string): void {
  try {
    localStorage.removeItem(cacheKey(userId));
  } catch {
    // ignore
  }
}

// ── Dev harness override ────────────────────────────────────────────────

/**
 * If DEV_ENTITLEMENT_OVERRIDE_KEY is set in localStorage, return it
 * instead of making a real network call. This allows developers to
 * simulate trialing / active / expired / offline-grace states.
 */
function getDevOverride(): EntitlementResponse | null {
  try {
    const raw = localStorage.getItem(DEV_ENTITLEMENT_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EntitlementResponse;
    console.log('[Entitlement] Using DEV OVERRIDE:', parsed);
    return parsed;
  } catch {
    return null;
  }
}

// ── Fetch from server ───────────────────────────────────────────────────

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;

async function fetchEntitlementFromServer(): Promise<EntitlementResponse> {
  const token = await SupabaseAuth.getAccessToken();
  if (!token) {
    throw new Error('Not authenticated — cannot fetch entitlement');
  }

  if (!SUPABASE_URL) {
    throw new Error('VITE_SUPABASE_URL not configured');
  }

  const url = `${SUPABASE_URL}/functions/v1/get-entitlement`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Entitlement fetch failed (${res.status}): ${body}`);
  }

  return (await res.json()) as EntitlementResponse;
}

// ── Core check logic ────────────────────────────────────────────────────

/**
 * Check entitlement. Tries the network first, falls back to cache.
 * Returns the derived EntitlementState for the UI.
 */
export async function checkEntitlement(userId: string): Promise<EntitlementState> {
  // 1. Check dev override first (only in development)
  const devOverride = getDevOverride();
  if (devOverride) {
    return responseToState(devOverride, false);
  }

  // 2. Try fetching from server
  try {
    const response = await fetchEntitlementFromServer();
    // Cache the successful response
    writeCacheEntry(userId, response);
    return responseToState(response, false);
  } catch (networkError) {
    console.warn('[Entitlement] Network fetch failed, checking cache:', networkError);

    // 3. Fall back to cached entitlement
    const cached = readCacheEntry(userId);
    if (cached) {
      const graceExpiry = new Date(cached.offline_grace_until);
      const now = new Date();

      if (now <= graceExpiry) {
        // Within offline grace period — trust the cache
        console.log('[Entitlement] Using cached entitlement (within grace period)');
        return responseToState(cached, true);
      } else {
        // Grace period expired — force read-only
        console.warn('[Entitlement] Offline grace expired, falling back to read-only');
        return expiredGraceState(networkError instanceof Error ? networkError.message : String(networkError));
      }
    }

    // 4. No cache at all — read-only with error
    console.error('[Entitlement] No cache available, defaulting to read-only');
    return expiredGraceState(
      networkError instanceof Error ? networkError.message : 'Unable to verify subscription'
    );
  }
}

/**
 * Get the locally cached entitlement without making a network call.
 * Useful for immediate UI rendering before the async check completes.
 */
export function getCachedEntitlement(userId: string): EntitlementState | null {
  const devOverride = getDevOverride();
  if (devOverride) {
    return responseToState(devOverride, false);
  }

  const cached = readCacheEntry(userId);
  if (!cached) return null;

  const graceExpiry = new Date(cached.offline_grace_until);
  const now = new Date();

  if (now <= graceExpiry) {
    return responseToState(cached, true);
  }

  return expiredGraceState('Cached entitlement has expired');
}

// ── Trial prompt helpers ────────────────────────────────────────────────

/**
 * Mark the trial welcome prompt as seen for the current user.
 * Calls the `mark_trial_prompt_seen` Postgres RPC (SECURITY DEFINER),
 * which only updates `has_seen_trial_prompt` on the caller's own row.
 */
export async function markTrialPromptSeen(): Promise<void> {
  const client = SupabaseAuth.getClient();
  if (!client) {
    console.warn('[Entitlement] Cannot mark trial prompt seen — Supabase not configured');
    return;
  }

  const { error } = await client.rpc('mark_trial_prompt_seen');
  if (error) {
    console.error('[Entitlement] Failed to mark trial prompt seen:', error.message);
    throw error;
  }
}

// ── Stripe checkout helper ──────────────────────────────────────────────

/**
 * Create a Stripe Checkout session via the edge function.
 * Returns the checkout URL to open in the user's browser.
 */
export async function createCheckoutSession(): Promise<string> {
  const token = await SupabaseAuth.getAccessToken();
  if (!token) throw new Error('Not authenticated');
  if (!SUPABASE_URL) throw new Error('VITE_SUPABASE_URL not configured');

  const url = `${SUPABASE_URL}/functions/v1/create-checkout`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      // The edge function will use the configured price ID server-side.
      // success/cancel URLs are handled by the edge function as well.
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Checkout creation failed (${res.status}): ${body}`);
  }

  const data = await res.json();
  return data.checkout_url as string;
}

// ── State mapping helpers ───────────────────────────────────────────────

function responseToState(response: EntitlementResponse, isOfflineGrace: boolean): EntitlementState {
  const status = response.subscription_status;
  const mode = response.mode;

  return {
    isLoaded: true,
    isChecking: false,
    status,
    mode,
    canCreateChat: response.can_create_chat,
    canCreateProject: response.can_create_project,
    isReadOnly: mode === 'read_only',
    canUseModels: response.can_use_models ?? mode !== 'read_only',
    hasSeenTrialPrompt: response.has_seen_trial_prompt ?? true,
    trialEndsAt: response.trial_ends_at ? new Date(response.trial_ends_at) : null,
    currentPeriodEndsAt: response.current_period_ends_at ? new Date(response.current_period_ends_at) : null,
    isOfflineGrace,
    offlineGraceUntil: new Date(response.offline_grace_until),
    lastValidatedAt: new Date(response.last_validated_at),
    statusMessage: buildStatusMessage(status, mode, isOfflineGrace, response),
    error: null,
  };
}

function expiredGraceState(error: string): EntitlementState {
  return {
    isLoaded: true,
    isChecking: false,
    status: 'expired',
    mode: 'read_only',
    canCreateChat: false,
    canCreateProject: false,
    isReadOnly: true,
    canUseModels: false,
    hasSeenTrialPrompt: true, // Don't show modal when in error/expired state
    trialEndsAt: null,
    currentPeriodEndsAt: null,
    isOfflineGrace: false,
    offlineGraceUntil: null,
    lastValidatedAt: null,
    statusMessage: 'Unable to verify subscription. Please connect to the internet.',
    error,
  };
}

/** Initial loading state before any check has been performed.
 *  isReadOnly is false so users are not blocked during the async check.
 *  canCreateChat/Project is false to prevent accidental creates in the
 *  brief window before we know the real entitlement. */
export function initialEntitlementState(): EntitlementState {
  return {
    isLoaded: false,
    isChecking: true,
    status: 'trialing',
    mode: 'full',
    canCreateChat: false,
    canCreateProject: false,
    isReadOnly: false,
    canUseModels: false,
    hasSeenTrialPrompt: true, // Don't show modal until we have real data
    trialEndsAt: null,
    currentPeriodEndsAt: null,
    isOfflineGrace: false,
    offlineGraceUntil: null,
    lastValidatedAt: null,
    statusMessage: 'Checking subscription...',
    error: null,
  };
}

function buildStatusMessage(
  status: SubscriptionStatus,
  _mode: string,
  isOfflineGrace: boolean,
  response: EntitlementResponse,
): string {
  if (isOfflineGrace) {
    return 'Offline mode — subscription cached. Connect to revalidate.';
  }

  switch (status) {
    case 'trialing': {
      const daysLeft = response.trial_ends_at
        ? Math.max(0, Math.ceil((new Date(response.trial_ends_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : 0;
      return `Free trial — ${daysLeft} day${daysLeft !== 1 ? 's' : ''} remaining`;
    }
    case 'active':
      return 'Subscription active';
    case 'past_due':
      return 'Payment issue — please update your billing details';
    case 'canceled':
      if (response.current_period_ends_at && new Date(response.current_period_ends_at) > new Date()) {
        const daysLeft = Math.max(0, Math.ceil(
          (new Date(response.current_period_ends_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        ));
        return `Canceled — access until end of period (${daysLeft} day${daysLeft !== 1 ? 's' : ''})`;
      }
      return 'Subscription canceled — upgrade to continue creating content';
    case 'expired':
      return 'Subscription expired — upgrade to continue creating content';
    case 'unpaid':
      return 'Subscription unpaid — please update billing to restore access';
    default:
      return 'Unknown subscription state';
  }
}
