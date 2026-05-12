-- ── Migration 002: Trial Prompt & Entitlement Improvements ───────────────
-- Adds has_seen_trial_prompt to subscriptions, a safe RPC to flip it,
-- and updates get_user_entitlement to return can_use_models +
-- has_seen_trial_prompt. Also self-heals missing subscription rows.
--
-- Run via: supabase db push  OR paste into Supabase SQL editor.

-- 1. Add has_seen_trial_prompt column (idempotent)
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS has_seen_trial_prompt BOOLEAN NOT NULL DEFAULT false;

-- 2. Safe RPC: only flips has_seen_trial_prompt for the calling user.
--    Using SECURITY DEFINER + auth.uid() so users cannot touch any other
--    column and cannot affect other users' rows. No UPDATE RLS needed.
CREATE OR REPLACE FUNCTION public.mark_trial_prompt_seen()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.subscriptions
    SET has_seen_trial_prompt = true,
        updated_at            = now()
    WHERE user_id = auth.uid();
END;
$$;

-- 3. Redefine get_user_entitlement to include can_use_models and
--    has_seen_trial_prompt. Also self-heals a missing subscription row
--    (guards against trigger timing issues on first signup).
CREATE OR REPLACE FUNCTION public.get_user_entitlement(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sub          RECORD;
  v_mode       TEXT;
  v_can_act    BOOLEAN;
  v_now        TIMESTAMPTZ := now();
BEGIN
  SELECT * INTO sub FROM public.subscriptions WHERE user_id = p_user_id;

  -- Self-heal: if trigger somehow didn't fire, create the row now.
  IF NOT FOUND THEN
    INSERT INTO public.subscriptions (user_id, status, trial_ends_at)
      VALUES (p_user_id, 'trialing', v_now + INTERVAL '30 days')
      ON CONFLICT (user_id) DO NOTHING;

    -- Re-read (covers the ON CONFLICT case too)
    SELECT * INTO sub FROM public.subscriptions WHERE user_id = p_user_id;

    -- If still not found, something is very wrong — grant full access
    -- temporarily so the user is not locked out.
    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'subscription_status',  'trialing',
        'mode',                 'full',
        'trial_ends_at',        (v_now + INTERVAL '30 days'),
        'current_period_ends_at', NULL,
        'can_create_chat',      true,
        'can_create_project',   true,
        'can_use_models',       true,
        'has_seen_trial_prompt', false,
        'last_validated_at',    v_now,
        'offline_grace_until',  v_now + INTERVAL '3 days'
      );
    END IF;
  END IF;

  -- Determine mode based on status
  CASE sub.status
    WHEN 'trialing' THEN
      IF sub.trial_ends_at IS NOT NULL AND sub.trial_ends_at < v_now THEN
        -- Trial expired — mark it
        UPDATE public.subscriptions
          SET status = 'expired', updated_at = v_now
          WHERE user_id = p_user_id;
        v_mode    := 'read_only';
        v_can_act := false;
      ELSE
        v_mode    := 'full';
        v_can_act := true;
      END IF;

    WHEN 'active' THEN
      v_mode    := 'full';
      v_can_act := true;

    WHEN 'past_due' THEN
      -- Grace window for payment retries
      v_mode    := 'full';
      v_can_act := true;

    WHEN 'canceled' THEN
      IF sub.current_period_ends_at IS NOT NULL AND sub.current_period_ends_at > v_now THEN
        v_mode    := 'full';
        v_can_act := true;
      ELSE
        v_mode    := 'read_only';
        v_can_act := false;
      END IF;

    ELSE
      -- expired, unpaid, or unknown
      v_mode    := 'read_only';
      v_can_act := false;
  END CASE;

  RETURN jsonb_build_object(
    'subscription_status',   sub.status,
    'mode',                  v_mode,
    'trial_ends_at',         sub.trial_ends_at,
    'current_period_ends_at', sub.current_period_ends_at,
    'can_create_chat',       v_can_act,
    'can_create_project',    v_can_act,
    'can_use_models',        v_can_act,
    'has_seen_trial_prompt', sub.has_seen_trial_prompt,
    'last_validated_at',     v_now,
    'offline_grace_until',   v_now + INTERVAL '3 days'
  );
END;
$$;
