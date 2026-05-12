// ── Subscription & Entitlement Types ────────────────────────────────────
// These types define the contract between the Supabase backend and the
// desktop client for subscription/trial enforcement.

/** Possible subscription lifecycle states */
export type SubscriptionStatus =
  | 'trialing'      // Within 30-day free trial
  | 'active'        // Paid and current
  | 'past_due'      // Payment failed but still in retry window
  | 'canceled'      // User canceled; may still be in current_period
  | 'expired'       // Trial or subscription ended
  | 'unpaid';       // All retries exhausted

/** What the user is allowed to do */
export type EntitlementMode = 'full' | 'read_only';

/**
 * Server-side entitlement response shape.
 * This is the canonical source of truth, fetched from
 * GET /functions/v1/get-entitlement (Supabase Edge Function).
 */
export interface EntitlementResponse {
  subscription_status: SubscriptionStatus;
  mode: EntitlementMode;
  trial_ends_at: string | null;          // ISO 8601
  current_period_ends_at: string | null; // ISO 8601
  can_create_chat: boolean;
  can_create_project: boolean;
  /** Whether the user is allowed to make model API calls */
  can_use_models: boolean;
  /** False until the user dismisses the first-login trial info modal */
  has_seen_trial_prompt: boolean;
  last_validated_at: string;             // ISO 8601
  offline_grace_until: string;           // ISO 8601 (last_validated_at + 3 days)
}

/**
 * Locally cached entitlement state.
 * Stored in localStorage keyed by `zed_entitlement_{user_id}`.
 * The app uses this for immediate UI decisions and falls back to it
 * when the network is unavailable, until offline_grace_until expires.
 */
export interface CachedEntitlement extends EntitlementResponse {
  cached_at: string;  // ISO 8601 — when we wrote this to localStorage
  user_id: string;
}

/** Derived UI state consumed by components via EntitlementContext */
export interface EntitlementState {
  /** Whether we've completed the first entitlement check */
  isLoaded: boolean;
  /** Whether a network check is currently in progress */
  isChecking: boolean;
  /** Current subscription status */
  status: SubscriptionStatus;
  /** Current entitlement mode */
  mode: EntitlementMode;
  /** Can the user create new chats/threads? */
  canCreateChat: boolean;
  /** Can the user create new projects? */
  canCreateProject: boolean;
  /** Is the user in read-only mode? */
  isReadOnly: boolean;
  /** Whether the user can make model API calls */
  canUseModels: boolean;
  /** False until the user dismisses the first-login trial info modal */
  hasSeenTrialPrompt: boolean;
  /** When the trial ends (null if not trialing) */
  trialEndsAt: Date | null;
  /** When the current billing period ends */
  currentPeriodEndsAt: Date | null;
  /** Are we currently operating from a cached (offline) entitlement? */
  isOfflineGrace: boolean;
  /** When offline grace expires */
  offlineGraceUntil: Date | null;
  /** Last successful server validation */
  lastValidatedAt: Date | null;
  /** Human-readable status message for banners */
  statusMessage: string;
  /** Error from the last entitlement check, if any */
  error: string | null;
}

// ── Supabase Auth Types ─────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  created_at: string;
}

export interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
}

// ── Stripe Checkout Types ───────────────────────────────────────────────

export interface CheckoutSessionRequest {
  price_id: string;
  success_url: string;
  cancel_url: string;
}

export interface CheckoutSessionResponse {
  checkout_url: string;
  session_id: string;
}

// ── Database Schema Types (mirrors Supabase tables) ─────────────────────

/** profiles table — created on first sign-up */
export interface Profile {
  id: string;           // = auth.users.id
  email: string;
  display_name: string | null;
  created_at: string;
  updated_at: string;
}

/** subscriptions table — one row per user */
export interface Subscription {
  id: string;
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_starts_at: string | null;
  current_period_ends_at: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  updated_at: string;
}

// ── Constants ───────────────────────────────────────────────────────────

/** How long cached entitlements remain valid without revalidation */
export const OFFLINE_GRACE_DAYS = 3;

/** How often the app re-checks entitlements when online (ms) */
export const REVALIDATION_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/** Trial duration in days */
export const TRIAL_DURATION_DAYS = 30;

/** localStorage key prefix for cached entitlements */
export const ENTITLEMENT_CACHE_KEY_PREFIX = 'zed_entitlement_';

/** localStorage key for dev harness override */
export const DEV_ENTITLEMENT_OVERRIDE_KEY = 'zed_dev_entitlement_override';
