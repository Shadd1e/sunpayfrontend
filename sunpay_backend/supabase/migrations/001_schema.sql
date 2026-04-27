-- ============================================================
-- SUNPAY SCHEMA — Supabase PostgreSQL
-- ============================================================
-- Conversion: 1 SunCoin = ₦1
-- Car wash time: configured in Edge Function env (SECONDS_PER_COIN)
-- ============================================================

create extension if not exists "uuid-ossp";

-- ─────────────────────────────────────────
-- PROFILES
-- ─────────────────────────────────────────
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  sunpay_id   text unique not null default '',
  full_name   text not null default '',
  phone       text unique not null default '',
  email       text,
  created_at  timestamptz default now()
);

create sequence sunpay_id_seq start 10000001;

create or replace function generate_sunpay_id()
returns trigger language plpgsql as $$
begin
  new.sunpay_id := 'SP-' || lpad(nextval('sunpay_id_seq')::text, 8, '0');
  return new;
end;
$$;

create trigger trg_sunpay_id
  before insert on profiles
  for each row execute function generate_sunpay_id();

-- Auto-create profile row when user signs up
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, full_name, phone, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.phone, new.raw_user_meta_data->>'phone', ''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger trg_new_user
  after insert on auth.users
  for each row execute function handle_new_user();

-- ─────────────────────────────────────────
-- WALLETS
-- ─────────────────────────────────────────
create table wallets (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid unique not null references profiles(id) on delete cascade,
  balance     integer not null default 0 check (balance >= 0),
  updated_at  timestamptz default now()
);

create or replace function handle_new_profile()
returns trigger language plpgsql security definer as $$
begin
  insert into wallets (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger trg_new_profile
  after insert on profiles
  for each row execute function handle_new_profile();

-- ─────────────────────────────────────────
-- NFC CARDS
-- ─────────────────────────────────────────
create table nfc_cards (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid unique not null references profiles(id) on delete cascade,
  card_no     text unique not null,
  is_frozen   boolean default false,
  linked_at   timestamptz default now()
);

-- ─────────────────────────────────────────
-- TRANSACTIONS
-- ─────────────────────────────────────────
create type tx_type as enum (
  'topup',
  'transfer_in',
  'transfer_out',
  'nfc_tap',
  'airtime',
  'electricity',
  'cable_tv',
  'data',
  'refund'
);

create type tx_status as enum ('pending', 'success', 'failed');

create table transactions (
  id              uuid primary key default uuid_generate_v4(),
  user_id         uuid not null references profiles(id) on delete cascade,
  type            tx_type not null,
  status          tx_status not null default 'pending',
  amount          integer not null,
  direction       text not null check (direction in ('credit', 'debit')),
  balance_before  integer not null,
  balance_after   integer not null,
  reference       text unique,
  metadata        jsonb default '{}',
  note            text,
  created_at      timestamptz default now()
);

-- ─────────────────────────────────────────
-- MERCHANT LEADS
-- ─────────────────────────────────────────
create table merchant_leads (
  id              uuid primary key default uuid_generate_v4(),
  name            text not null,
  phone           text not null,
  business_type   text not null,
  monthly_volume  text not null,
  feature         text not null,
  state           text not null,
  status          text default 'new',
  created_at      timestamptz default now()
);

-- ─────────────────────────────────────────
-- FLUTTERWAVE TOP-UP REFS (idempotency)
-- ─────────────────────────────────────────
create table topup_refs (
  flw_ref     text primary key,
  user_id     uuid not null references profiles(id),
  amount      integer not null,
  processed   boolean default false,
  created_at  timestamptz default now()
);

-- ─────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────
alter table profiles       enable row level security;
alter table wallets        enable row level security;
alter table nfc_cards      enable row level security;
alter table transactions   enable row level security;
alter table merchant_leads enable row level security;
alter table topup_refs     enable row level security;

create policy "own profile"       on profiles      for all  using (auth.uid() = id);
create policy "own wallet"        on wallets       for all  using (auth.uid() = user_id);
create policy "own card"          on nfc_cards     for all  using (auth.uid() = user_id);
create policy "own transactions"  on transactions  for select using (auth.uid() = user_id);
create policy "insert leads"      on merchant_leads for insert with check (true);

-- ─────────────────────────────────────────
-- ATOMIC TRANSFER FUNCTION
-- ─────────────────────────────────────────
create or replace function transfer_suncoins(
  p_sender_id    uuid,
  p_recipient_id uuid,
  p_amount       integer,
  p_note         text default null
)
returns jsonb language plpgsql security definer as $$
declare
  v_sender_bal    integer;
  v_receiver_bal  integer;
  v_ref           text;
begin
  if p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Amount must be positive');
  end if;

  if p_sender_id = p_recipient_id then
    return jsonb_build_object('ok', false, 'error', 'Cannot transfer to yourself');
  end if;

  select balance into v_sender_bal
    from wallets where user_id = p_sender_id for update;

  select balance into v_receiver_bal
    from wallets where user_id = p_recipient_id for update;

  if v_sender_bal is null then
    return jsonb_build_object('ok', false, 'error', 'Sender wallet not found');
  end if;

  if v_receiver_bal is null then
    return jsonb_build_object('ok', false, 'error', 'Recipient not found');
  end if;

  if v_sender_bal < p_amount then
    return jsonb_build_object('ok', false, 'error', 'Insufficient balance');
  end if;

  v_ref := 'TRF-' || upper(substr(md5(random()::text || now()::text), 1, 12));

  update wallets set balance = balance - p_amount, updated_at = now()
    where user_id = p_sender_id;

  update wallets set balance = balance + p_amount, updated_at = now()
    where user_id = p_recipient_id;

  insert into transactions
    (user_id, type, status, amount, direction, balance_before, balance_after, reference, note, metadata)
  values
    (p_sender_id, 'transfer_out', 'success', p_amount, 'debit',
     v_sender_bal, v_sender_bal - p_amount,
     v_ref, p_note, jsonb_build_object('recipient_id', p_recipient_id)),
    (p_recipient_id, 'transfer_in', 'success', p_amount, 'credit',
     v_receiver_bal, v_receiver_bal + p_amount,
     v_ref || '-IN', p_note, jsonb_build_object('sender_id', p_sender_id));

  return jsonb_build_object(
    'ok', true,
    'reference', v_ref,
    'new_balance', v_sender_bal - p_amount
  );
end;
$$;

-- ─────────────────────────────────────────
-- NFC TAP DEDUCT FUNCTION
-- Called by nfc-tap edge function after pushing seconds to machine
-- ─────────────────────────────────────────
create or replace function deduct_nfc_tap(
  p_card_no   text,
  p_coins     integer,
  p_seconds   integer
)
returns jsonb language plpgsql security definer as $$
declare
  v_user_id   uuid;
  v_bal       integer;
  v_ref       text;
  v_frozen    boolean;
begin
  select user_id, is_frozen into v_user_id, v_frozen
    from nfc_cards where card_no = p_card_no;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Card not linked to any account');
  end if;

  if v_frozen then
    return jsonb_build_object('ok', false, 'error', 'Card is frozen');
  end if;

  select balance into v_bal
    from wallets where user_id = v_user_id for update;

  if v_bal < p_coins then
    return jsonb_build_object('ok', false, 'error', 'Insufficient balance');
  end if;

  v_ref := 'TAP-' || upper(substr(md5(p_card_no || now()::text), 1, 12));

  update wallets set balance = balance - p_coins, updated_at = now()
    where user_id = v_user_id;

  insert into transactions
    (user_id, type, status, amount, direction, balance_before, balance_after, reference, metadata)
  values
    (v_user_id, 'nfc_tap', 'success', p_coins, 'debit',
     v_bal, v_bal - p_coins, v_ref,
     jsonb_build_object('card_no', p_card_no, 'seconds', p_seconds));

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user_id,
    'coins_deducted', p_coins,
    'new_balance', v_bal - p_coins,
    'reference', v_ref
  );
end;
$$;
