# Subscription & Trial Enforcement — Architecture

## Overview

Zed v1 uses a hybrid local+cloud model for subscription enforcement:

- **Supabase Auth** handles user sign-up/sign-in (email+password)
- **Supabase Database** stores subscription/entitlement records
- **Stripe** handles billing ($2/month subscription)
- **Supabase Edge Functions** expose server-side endpoints for entitlement checks, checkout sessions, and Stripe webhooks
- **Desktop app** caches the latest entitlement locally for offline grace

## Architecture Flow

```
┌────────────┐     ┌──────────────┐     ┌─────────────┐
│ Desktop App│────▶│ Supabase Auth│────▶│ Supabase DB  │
│ (Tauri)    │     │ (JWT)        │     │ (profiles,   │
│            │◀────│              │     │  subscriptions│
│            │     └──────────────┘     └──────┬───────┘
│            │                                  │
│            │     ┌──────────────┐             │
│            │────▶│ Edge Function│─────────────┘
│            │◀────│ /entitlement │
│            │     └──────────────┘
│            │
│            │     ┌──────────────┐     ┌─────────────┐
│            │────▶│ Edge Function│────▶│   Stripe     │
│            │     │ /checkout    │◀────│   Billing    │
│            │     └──────────────┘     └──────┬───────┘
│            │                                  │
│            │     ┌──────────────┐             │
│            │     │ Edge Function│◀────────────┘
│            │     │ /webhook     │  (Stripe events)
│            │     └──────────────┘
└────────────┘
```

### Lifecycle

1. **Sign up** → Supabase Auth creates user → DB trigger creates `profiles` + `subscriptions` row with `status='trialing'` and `trial_ends_at = now() + 30 days`
2. **Login** → App fetches entitlement → caches locally → UI allows full access
3. **Trial active** → `mode='full'`, `can_create_chat=true`, `can_create_project=true`
4. **Trial expired** → Server detects `trial_ends_at < now()` → returns `mode='read_only'`
5. **Subscribe** → App opens Stripe Checkout → Stripe webhook updates `status='active'`
6. **Active subscriber** → `mode='full'` for as long as subscription is current
7. **Payment fails** → Stripe webhook sets `status='past_due'` (still allows access for retry window)
8. **Canceled** → If still in paid period: `mode='full'`; after period ends: `mode='read_only'`
9. **Subscription deleted** → Stripe webhook sets `status='expired'` → `mode='read_only'`

### Offline Grace

- Every successful entitlement check includes `offline_grace_until` (3 days from `last_validated_at`)
- The response is cached in `localStorage` keyed by `zed_entitlement_{user_id}`
- If the app cannot reach the server, it uses the cached entitlement until `offline_grace_until`
- After grace expires, app falls back to `read_only` mode
- Revalidation happens every **15 minutes** when online

## Database Schema

### `profiles`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID (PK) | = auth.users.id |
| email | TEXT | |
| display_name | TEXT | nullable |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### `subscriptions`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID (PK) | |
| user_id | UUID (UNIQUE) | FK → auth.users |
| stripe_customer_id | TEXT | nullable until checkout |
| stripe_subscription_id | TEXT | nullable until checkout |
| status | TEXT | trialing/active/past_due/canceled/expired/unpaid |
| trial_ends_at | TIMESTAMPTZ | set on sign-up |
| current_period_starts_at | TIMESTAMPTZ | set by webhook |
| current_period_ends_at | TIMESTAMPTZ | set by webhook |
| cancel_at_period_end | BOOLEAN | |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

RLS policies ensure users can only read their own subscription.

## Server-Side Endpoints (Supabase Edge Functions)

### `GET /functions/v1/get-entitlement`
- **Auth**: Bearer token (Supabase JWT)
- **Returns**: `EntitlementResponse` JSON
- Calls `get_user_entitlement()` Postgres function which computes mode/permissions based on subscription status and dates

### `POST /functions/v1/create-checkout`
- **Auth**: Bearer token
- **Returns**: `{ checkout_url, session_id }`
- Creates or reuses Stripe customer, creates Checkout Session

### `POST /functions/v1/stripe-webhook`
- **Auth**: Stripe signature verification (`stripe-signature` header)
- **Events handled**: `customer.subscription.created`, `.updated`, `.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`
- Updates `subscriptions` table based on Stripe lifecycle events

## Client-Side Architecture

### Files

| File | Purpose |
|------|---------|
| `src/types/subscription.ts` | All TS types/interfaces + constants |
| `src/services/auth/supabase-auth.ts` | Supabase Auth wrapper (sign-up/in/out, session, JWT) |
| `src/services/subscription/entitlement-service.ts` | Fetch/cache/offline-grace logic |
| `src/contexts/AuthContext.tsx` | React context for auth state |
| `src/contexts/EntitlementContext.tsx` | React context for entitlement state + periodic revalidation |
| `src/components/LoginScreen.tsx` | Sign-in/sign-up UI |
| `src/components/SubscriptionBanner.tsx` | Contextual status banner |
| `src/dev/entitlement-harness.ts` | Dev console tools for testing states |

### Gating Points

1. **`App.tsx`** — `AuthGate` component: shows `LoginScreen` when not authenticated
2. **`ProjectSidebar.tsx`** — "New Project" and "New Chat" buttons are disabled when `!canCreateProject` / `!canCreateChat`
3. **`ProjectChatArea.tsx`** — Message input disabled + read-only banner when `isReadOnly`
4. **`SubscriptionBanner`** — Shows status, upgrade CTAs, retry buttons

## Environment Variables

### Client-side (in `.env`)
```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

### Server-side (Supabase Edge Functions → Secrets)
```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_ID=price_...
APP_URL=http://localhost:1420
```

Built-in Supabase vars (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are available automatically in edge functions.

## Setup Instructions

### 1. Supabase Project
1. Create a project at [supabase.com](https://supabase.com)
2. Run the migration: `supabase/migrations/001_subscription_schema.sql` via the SQL editor
3. Copy your project URL and anon key to `.env`

### 2. Stripe
1. Create a product + price ($2/month recurring) in Stripe Dashboard
2. Note the `price_id` (e.g. `price_1Abc...`)
3. Create a webhook endpoint pointing to `https://your-project.supabase.co/functions/v1/stripe-webhook`
4. Select events: `customer.subscription.created`, `.updated`, `.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`
5. Note the webhook signing secret (`whsec_...`)

### 3. Edge Functions
1. Install Supabase CLI: `npm install -g supabase`
2. Link your project: `supabase link --project-ref your-project-ref`
3. Set secrets:
   ```bash
   supabase secrets set STRIPE_SECRET_KEY=sk_test_...
   supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
   supabase secrets set STRIPE_PRICE_ID=price_...
   supabase secrets set APP_URL=http://localhost:1420
   ```
4. Deploy functions:
   ```bash
   supabase functions deploy get-entitlement
   supabase functions deploy create-checkout
   supabase functions deploy stripe-webhook
   ```

### 4. Frontend
1. `npm install @supabase/supabase-js`
2. Copy `.env.example` to `.env` and fill in values
3. Run `npm run dev` or `npm run tauri dev`

## Testing Locally (Dev Harness)

The entitlement dev harness lets you simulate subscription states without a real Supabase/Stripe setup.

Open the browser console and use:

```js
// Simulate different states
window.__zedEntitlement.setTrialing()       // 15 days left
window.__zedEntitlement.setActive()         // paid & active
window.__zedEntitlement.setExpired()        // expired (read-only)
window.__zedEntitlement.setCanceled()       // canceled, still in period
window.__zedEntitlement.setCanceledExpired() // canceled, period ended (read-only)
window.__zedEntitlement.setOfflineGrace()   // offline with valid cache
window.__zedEntitlement.setPastDue()        // payment issue
window.__zedEntitlement.clear()             // remove override
window.__zedEntitlement.reload()            // reload to apply
```

The override is stored in `localStorage` under `zed_dev_entitlement_override` and is checked before any network call in the entitlement service.

**To test the full flow without overrides**, you need real Supabase + Stripe credentials configured.

## Security Notes (v1)

### What IS secure
- Entitlement is computed server-side in a Postgres function with RLS
- Stripe webhooks are verified via signature
- JWTs are validated by Supabase before edge function execution
- API keys for Stripe are server-side only

### What is NOT fully secure (v1 trade-offs)
- **Local cache can be tampered with** — a technical user could modify `localStorage` to fake an entitlement. This is acceptable for v1 because:
  - The value is revalidated every 15 minutes
  - The dev harness override only works in development mode builds (or if someone knows the key name)
  - For a $2/month product, the cost of sophisticated local bypass is acceptable
- **No device fingerprinting** — a user could use the same account on multiple devices. A `devices` table could be added later.
- **Offline grace is trust-based** — during the grace period, we trust the cached value. After 3 days, it falls back to read-only.

### Future hardening
- Add device table + limit concurrent devices
- Use Tauri's secure storage (OS keychain) for the cached entitlement instead of localStorage
- Add certificate pinning for edge function calls
- Obfuscate the localStorage key names
- Add `zeroize` crate for in-memory credential scrubbing
