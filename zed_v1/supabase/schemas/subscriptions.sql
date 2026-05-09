-- ── Declarative schema source of truth ───────────────────────────────────
-- Edit this file to change the schema, then run:
--   npx supabase db diff -f <migration_name>   to generate a migration
--   npx supabase db push                       to deploy to remote

-- profiles table
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text not null,
  display_name  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can read own profile"
  on public.profiles for select using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id);

-- subscriptions table
create table if not exists public.subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null unique references auth.users(id) on delete cascade,
  stripe_customer_id        text,
  stripe_subscription_id    text,
  status                    text not null default 'trialing'
                            check (status in ('trialing','active','past_due','canceled','expired','unpaid')),
  trial_ends_at             timestamptz,
  current_period_starts_at  timestamptz,
  current_period_ends_at    timestamptz,
  cancel_at_period_end      boolean not null default false,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

create policy "Users can read own subscription"
  on public.subscriptions for select using (auth.uid() = user_id);

create index if not exists idx_subscriptions_stripe_customer
  on public.subscriptions(stripe_customer_id);

create index if not exists idx_subscriptions_stripe_subscription
  on public.subscriptions(stripe_subscription_id);
