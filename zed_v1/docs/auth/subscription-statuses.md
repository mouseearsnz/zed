# Subscription Statuses & Auth Flow

## Overview

Zed uses **Supabase Auth** for user authentication and a **subscription/entitlement system** to control access. Each user has exactly one row in the `subscriptions` table, created automatically on sign-up. The app fetches entitlements from a Supabase Edge Function and caches them locally for offline resilience.

---

## Subscription Statuses

The `subscriptions.status` column is constrained to the following values:

| Status | Mode | Can Create Projects/Chats | Description |
|-------------|-------------|---------------------------|-------------|
| `trialing` | `full` | Yes | 30-day free trial. Automatically set on sign-up. If `trial_ends_at` has passed, the server-side function auto-transitions to `expired`. |
| `active` | `full` | Yes | Paid subscription is current. Set by Stripe webhook on successful payment. |
| `past_due` | `full` | Yes | Payment failed but Stripe is still retrying. User retains full access during the retry window. |
| `canceled` | `full` or `read_only` | Depends | User canceled their subscription. If `current_period_ends_at` is still in the future, access remains `full`. Once the period ends, access becomes `read_only`. |
| `expired` | `read_only` | No | Trial or subscription has ended. User can view existing data but cannot create new projects or chats. |
| `unpaid` | `read_only` | No | All payment retries exhausted. Equivalent to `expired` in terms of access. |

### Status Transitions

```
Sign-up
  │
  ▼
trialing ──(trial_ends_at passes)──► expired
  │
  │ (Stripe checkout completed)
  ▼
active ──(payment fails)──► past_due ──(retries exhausted)──► unpaid
  │                            │
  │                            └──(payment succeeds)──► active
  │
  └──(user cancels)──► canceled ──(period ends)──► expired
```

---

## Auth Flow

### 1. Sign-Up

1. User signs up via Supabase Auth (email/password).
2. A Postgres trigger (`on_auth_user_created`) fires automatically and:
   - Creates a `profiles` row with the user's email.
   - Creates a `subscriptions` row with `status = 'trialing'` and `trial_ends_at = now() + 30 days`.
3. The client receives a session token.

### 2. Sign-In

1. User signs in via Supabase Auth.
2. The client receives a session with an access token (JWT).
3. The `EntitlementContext` immediately loads any **cached entitlement** from `localStorage` for instant UI rendering.
4. An async call to the `get-entitlement` Edge Function fetches the canonical entitlement state.
5. The UI updates based on the server response.

### 3. Entitlement Check (Periodic)

- The app re-checks entitlements every **15 minutes** (`REVALIDATION_INTERVAL_MS`).
- On each check, the response is cached in `localStorage` under `zed_entitlement_{user_id}`.
- The cache includes an `offline_grace_until` timestamp (3 days from last validation).

### 4. Offline / Network Failure

1. If the entitlement fetch fails, the app falls back to the **cached entitlement**.
2. If the cache is within its `offline_grace_until` window (3 days), the user retains whatever mode was last validated.
3. If the grace period has expired, the app forces **read-only** mode.

### 5. Stripe Checkout (Upgrade)

1. Client calls the `create-checkout` Edge Function with a `price_id`.
2. The Edge Function creates a Stripe Checkout session and returns the URL.
3. User completes payment on Stripe.
4. Stripe sends a webhook to the `stripe-webhook` Edge Function.
5. The webhook updates `subscriptions.status` to `active` and sets the billing period dates.

### 6. Sign-Out

1. Supabase session is cleared.
2. The user is redirected to the login screen.
3. Note: **localStorage entitlement cache is NOT cleared on sign-out.** It is reused on next sign-in for fast UI rendering, then replaced by a fresh server check.

---

## Entitlement Caching

| Key | Format | Purpose |
|-----|--------|---------|
| `zed_entitlement_{user_id}` | `CachedEntitlement` JSON | Last server-validated entitlement + `cached_at` timestamp |
| `zed_dev_entitlement_override` | `EntitlementResponse` JSON | Dev harness override (bypasses real auth) |

### Clearing the Cache

If you change a user's status directly in Supabase and the app doesn't reflect it, clear the cache in the browser console:

```js
Object.keys(localStorage)
  .filter(k => k.startsWith('zed_entitlement_'))
  .forEach(k => localStorage.removeItem(k));
localStorage.removeItem('zed_dev_entitlement_override');
// Then reload the page
```

---

## Dev Harness

For local testing without a real backend, use the dev console:

```js
window.__zedEntitlement.setTrialing()       // simulate active trial
window.__zedEntitlement.setActive()         // simulate paid subscriber
window.__zedEntitlement.setExpired()        // simulate expired (read-only)
window.__zedEntitlement.setCanceled()       // simulate canceled, still in period
window.__zedEntitlement.setCanceledExpired() // simulate canceled, period ended
window.__zedEntitlement.setOfflineGrace()   // simulate offline with cached entitlement
window.__zedEntitlement.setPastDue()        // simulate payment issue
window.__zedEntitlement.clear()             // remove override, use real auth
window.__zedEntitlement.getState()          // show current override
```

After setting an override, **reload the page** for it to take effect.

---

## Database Tables

### `profiles`
| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID (PK) | References `auth.users.id` |
| `email` | TEXT | |
| `display_name` | TEXT | Nullable |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### `subscriptions`
| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID (PK) | |
| `user_id` | UUID (unique) | References `auth.users.id` |
| `stripe_customer_id` | TEXT | Set by Stripe webhook |
| `stripe_subscription_id` | TEXT | Set by Stripe webhook |
| `status` | TEXT | CHECK constraint: `trialing`, `active`, `past_due`, `canceled`, `expired`, `unpaid` |
| `trial_ends_at` | TIMESTAMPTZ | Set on sign-up to `now() + 30 days` |
| `current_period_starts_at` | TIMESTAMPTZ | Set by Stripe webhook |
| `current_period_ends_at` | TIMESTAMPTZ | Set by Stripe webhook |
| `cancel_at_period_end` | BOOLEAN | Default `false` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### Row Level Security

- **profiles**: Users can read and update only their own row.
- **subscriptions**: Users can read only their own row. Writes are performed by Edge Functions using the service role key.

---

## Key Files

| File | Purpose |
|------|---------|
| `supabase/migrations/001_subscription_schema.sql` | Tables, triggers, `get_user_entitlement()` function |
| `supabase/functions/get-entitlement/index.ts` | Edge Function: returns entitlement JSON |
| `supabase/functions/create-checkout/index.ts` | Edge Function: creates Stripe Checkout session |
| `supabase/functions/stripe-webhook/index.ts` | Edge Function: handles Stripe lifecycle events |
| `src/types/subscription.ts` | TypeScript types and constants |
| `src/services/auth/supabase-auth.ts` | Supabase Auth wrapper |
| `src/services/subscription/entitlement-service.ts` | Fetch, cache, and offline-grace logic |
| `src/contexts/AuthContext.tsx` | React context for auth state |
| `src/contexts/EntitlementContext.tsx` | React context for entitlement state |
| `src/components/LoginScreen.tsx` | Sign-in / sign-up UI |
| `src/components/SubscriptionBanner.tsx` | Contextual status banner |
| `src/dev/entitlement-harness.ts` | Dev console tools |
