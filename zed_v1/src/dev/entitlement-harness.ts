// ── Entitlement Dev Harness ─────────────────────────────────────────────
// Provides helper functions to simulate different subscription states
// during local development. These are injected into the browser console
// via window.__zedEntitlement and also load automatically when the app
// starts in development mode.
//
// Usage (browser console):
//   window.__zedEntitlement.setTrialing()     — simulate trialing user
//   window.__zedEntitlement.setActive()       — simulate active subscriber
//   window.__zedEntitlement.setExpired()      — simulate expired trial
//   window.__zedEntitlement.setCanceled()     — simulate canceled subscription
//   window.__zedEntitlement.setOfflineGrace() — simulate offline with cached entitlement
//   window.__zedEntitlement.clear()           — remove override, use real auth
//   window.__zedEntitlement.getState()        — show current override

import type { EntitlementResponse } from '../types/subscription';
import { DEV_ENTITLEMENT_OVERRIDE_KEY } from '../types/subscription';

function setOverride(override: EntitlementResponse): void {
  localStorage.setItem(DEV_ENTITLEMENT_OVERRIDE_KEY, JSON.stringify(override));
  console.log(
    '%c[Entitlement Dev Harness]%c Override set:',
    'color: #7c3aed; font-weight: bold',
    'color: inherit',
    override.subscription_status,
    override.mode,
  );
  console.log('Reload the page or call window.__zedEntitlement.reload() to apply.');
}

const now = () => new Date().toISOString();
const daysFromNow = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

const harness = {
  /** Simulate a trialing user (15 days remaining) */
  setTrialing(): void {
    setOverride({
      subscription_status: 'trialing',
      mode: 'full',
      trial_ends_at: daysFromNow(15),
      current_period_ends_at: null,
      can_create_chat: true,
      can_create_project: true,
      can_use_models: true,
      has_seen_trial_prompt: false,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Simulate an active paid subscriber */
  setActive(): void {
    setOverride({
      subscription_status: 'active',
      mode: 'full',
      trial_ends_at: null,
      current_period_ends_at: daysFromNow(30),
      can_create_chat: true,
      can_create_project: true,
      can_use_models: true,
      has_seen_trial_prompt: true,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Simulate an expired trial / subscription */
  setExpired(): void {
    setOverride({
      subscription_status: 'expired',
      mode: 'read_only',
      trial_ends_at: daysFromNow(-5),
      current_period_ends_at: null,
      can_create_chat: false,
      can_create_project: false,
      can_use_models: false,
      has_seen_trial_prompt: true,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Simulate a canceled subscription (still within period) */
  setCanceled(): void {
    setOverride({
      subscription_status: 'canceled',
      mode: 'full',
      trial_ends_at: null,
      current_period_ends_at: daysFromNow(10),
      can_create_chat: true,
      can_create_project: true,
      can_use_models: true,
      has_seen_trial_prompt: true,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Simulate a canceled subscription (period ended → read-only) */
  setCanceledExpired(): void {
    setOverride({
      subscription_status: 'canceled',
      mode: 'read_only',
      trial_ends_at: null,
      current_period_ends_at: daysFromNow(-2),
      can_create_chat: false,
      can_create_project: false,
      can_use_models: false,
      has_seen_trial_prompt: true,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Simulate offline with a still-valid cached entitlement */
  setOfflineGrace(): void {
    setOverride({
      subscription_status: 'active',
      mode: 'full',
      trial_ends_at: null,
      current_period_ends_at: daysFromNow(20),
      can_create_chat: true,
      can_create_project: true,
      can_use_models: true,
      has_seen_trial_prompt: true,
      last_validated_at: daysFromNow(-1),
      offline_grace_until: daysFromNow(2),
    });
  },

  /** Simulate past_due payment */
  setPastDue(): void {
    setOverride({
      subscription_status: 'past_due',
      mode: 'full',
      trial_ends_at: null,
      current_period_ends_at: daysFromNow(5),
      can_create_chat: true,
      can_create_project: true,
      can_use_models: true,
      has_seen_trial_prompt: true,
      last_validated_at: now(),
      offline_grace_until: daysFromNow(3),
    });
  },

  /** Remove the dev override — use real auth/entitlement */
  clear(): void {
    localStorage.removeItem(DEV_ENTITLEMENT_OVERRIDE_KEY);
    console.log(
      '%c[Entitlement Dev Harness]%c Override cleared. Reload to use real entitlement.',
      'color: #7c3aed; font-weight: bold',
      'color: inherit',
    );
  },

  /** Show the current override value */
  getState(): EntitlementResponse | null {
    const raw = localStorage.getItem(DEV_ENTITLEMENT_OVERRIDE_KEY);
    if (!raw) {
      console.log('[Entitlement Dev Harness] No override set.');
      return null;
    }
    const parsed = JSON.parse(raw);
    console.log('[Entitlement Dev Harness] Current override:', parsed);
    return parsed;
  },

  /** Reload the page to apply changes */
  reload(): void {
    window.location.reload();
  },
};

// Expose on window for console access
declare global {
  interface Window {
    __zedEntitlement: typeof harness;
  }
}

export function initEntitlementHarness(): void {
  window.__zedEntitlement = harness;
  console.log(
    '%c[Entitlement Dev Harness]%c Available! Use window.__zedEntitlement.setTrialing() etc.',
    'color: #7c3aed; font-weight: bold',
    'color: inherit',
  );
  console.log('  .setTrialing()       — 15 days left on trial');
  console.log('  .setActive()         — paid & active');
  console.log('  .setExpired()        — expired (read-only)');
  console.log('  .setCanceled()       — canceled, still in period');
  console.log('  .setCanceledExpired() — canceled, period ended');
  console.log('  .setOfflineGrace()   — offline with cached entitlement');
  console.log('  .setPastDue()        — payment issue');
  console.log('  .clear()             — remove override');
  console.log('  .getState()          — show current override');
  console.log('  .reload()            — reload page to apply');
}
