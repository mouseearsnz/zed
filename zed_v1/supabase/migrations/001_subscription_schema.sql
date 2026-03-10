-- ── Subscription Schema ──────────────────────────────────────────────────
-- Run this migration in your Supabase SQL editor or via supabase db push.
-- It creates the tables needed for trial/subscription enforcement.

-- 1. Profiles table — created automatically on sign-up via trigger
CREATE TABLE IF NOT EXISTS public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  display_name  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- 2. Subscriptions table — one row per user
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_customer_id        TEXT,
  stripe_subscription_id    TEXT,
  status                    TEXT NOT NULL DEFAULT 'trialing'
                            CHECK (status IN ('trialing','active','past_due','canceled','expired','unpaid')),
  trial_ends_at             TIMESTAMPTZ,
  current_period_starts_at  TIMESTAMPTZ,
  current_period_ends_at    TIMESTAMPTZ,
  cancel_at_period_end      BOOLEAN NOT NULL DEFAULT false,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own subscription"
  ON public.subscriptions FOR SELECT USING (auth.uid() = user_id);

-- Index for webhook lookups by Stripe IDs
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_customer
  ON public.subscriptions(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_subscription
  ON public.subscriptions(stripe_subscription_id);

-- 3. Trigger: auto-create profile + trial subscription on sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Create profile
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, NEW.email);

  -- Create subscription with 30-day trial
  INSERT INTO public.subscriptions (user_id, status, trial_ends_at)
  VALUES (NEW.id, 'trialing', now() + INTERVAL '30 days');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing trigger if any, then create
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 4. Helper function: compute entitlement for a user
--    Returns JSON matching the EntitlementResponse shape.
--    Called by the get-entitlement edge function.
CREATE OR REPLACE FUNCTION public.get_user_entitlement(p_user_id UUID)
RETURNS JSONB AS $$
DECLARE
  sub RECORD;
  result JSONB;
  v_mode TEXT;
  v_can_create BOOLEAN;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT * INTO sub FROM public.subscriptions WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    -- No subscription record — should not happen, but handle gracefully
    RETURN jsonb_build_object(
      'subscription_status', 'expired',
      'mode', 'read_only',
      'trial_ends_at', NULL,
      'current_period_ends_at', NULL,
      'can_create_chat', false,
      'can_create_project', false,
      'last_validated_at', v_now,
      'offline_grace_until', v_now + INTERVAL '3 days'
    );
  END IF;

  -- Determine mode and permissions based on status
  CASE sub.status
    WHEN 'trialing' THEN
      -- Check if trial has actually expired
      IF sub.trial_ends_at IS NOT NULL AND sub.trial_ends_at < v_now THEN
        -- Trial expired — update status
        UPDATE public.subscriptions
          SET status = 'expired', updated_at = v_now
          WHERE user_id = p_user_id;
        v_mode := 'read_only';
        v_can_create := false;
      ELSE
        v_mode := 'full';
        v_can_create := true;
      END IF;

    WHEN 'active' THEN
      v_mode := 'full';
      v_can_create := true;

    WHEN 'past_due' THEN
      -- Give a grace period for payment retries
      v_mode := 'full';
      v_can_create := true;

    WHEN 'canceled' THEN
      -- If still within the paid period, allow access
      IF sub.current_period_ends_at IS NOT NULL AND sub.current_period_ends_at > v_now THEN
        v_mode := 'full';
        v_can_create := true;
      ELSE
        v_mode := 'read_only';
        v_can_create := false;
      END IF;

    ELSE
      -- expired, unpaid, or unknown
      v_mode := 'read_only';
      v_can_create := false;
  END CASE;

  result := jsonb_build_object(
    'subscription_status', sub.status,
    'mode', v_mode,
    'trial_ends_at', sub.trial_ends_at,
    'current_period_ends_at', sub.current_period_ends_at,
    'can_create_chat', v_can_create,
    'can_create_project', v_can_create,
    'last_validated_at', v_now,
    'offline_grace_until', v_now + INTERVAL '3 days'
  );

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
