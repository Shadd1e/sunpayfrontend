-- ============================================================
-- SUNPAY SCHEMA ADDITIONS — Migration 002
-- ============================================================

-- ─────────────────────────────────────────
-- PROFILES additions: role, business_name, daily_limit, push_token
-- ─────────────────────────────────────────
alter table profiles
  add column if not exists role          text not null default 'user' check (role in ('user', 'merchant')),
  add column if not exists business_name text,
  add column if not exists daily_limit   integer check (daily_limit > 0),
  add column if not exists push_token    text;

-- ─────────────────────────────────────────
-- SETTINGS (key/value store for admin config)
-- ─────────────────────────────────────────
create table if not exists settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz default now()
);

-- Seed default seconds_per_coin rate
insert into settings (key, value)
values ('seconds_per_coin', '0.36')
on conflict (key) do nothing;

-- ─────────────────────────────────────────
-- MERCHANT QR CODES
-- ─────────────────────────────────────────
create table if not exists merchant_qr_codes (
  id          uuid primary key default uuid_generate_v4(),
  merchant_id uuid not null references profiles(id) on delete cascade,
  title       text not null,
  amount      numeric(12,2) not null check (amount > 0),
  is_active   boolean not null default true,
  created_at  timestamptz default now()
);

alter table merchant_qr_codes enable row level security;

create policy "merchant owns qr codes"
  on merchant_qr_codes for all
  using (auth.uid() = merchant_id);

create index if not exists idx_merchant_qr_codes_merchant
  on merchant_qr_codes (merchant_id);

-- ─────────────────────────────────────────
-- TRANSACTIONS — add description column if missing
-- ─────────────────────────────────────────
alter table transactions
  add column if not exists description text;

-- ─────────────────────────────────────────
-- RLS for settings (read-only for everyone)
-- ─────────────────────────────────────────
alter table settings enable row level security;
create policy "read settings" on settings for select using (true);
