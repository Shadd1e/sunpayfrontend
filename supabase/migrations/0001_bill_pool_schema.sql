-- ============================================================================
-- SunPay bill-payment + pool architecture
-- Replaces: vtpass-bill's implicit model, topup_refs, all merchant tables
-- ============================================================================

-- Your database already has an `app_logs` table from the old schema
-- (uuid id, level, context, message, data, user_id, created_at — no `fn`,
-- `step`, or `order_ref`). The `create table if not exists app_logs` below
-- is a no-op against an existing table of the same name, so the new
-- columns never get added — that's what caused the
-- `column "order_ref" does not exist` error on the index further down.
-- Rename the old table out of the way first (keeps its data, just moves
-- it aside) so the new app_logs can be created fresh.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_logs' and column_name = 'context'
  ) then
    alter table public.app_logs rename to app_logs_legacy;
  end if;
end $$;

-- One row per user-facing bill purchase attempt, across all payment methods.
create table if not exists bill_orders (
  order_ref         text primary key,
  user_id           uuid not null references auth.users(id),
  service_type      text not null check (service_type in ('airtime','data','electricity','cable_tv')),
  service_id        text not null,                 -- vtpass serviceID
  phone_or_meter    text not null,
  variation_code    text,
  billers_code      text,
  amount_ngn        integer not null,              -- locked at quote time, integer only
  pay_method        text not null check (pay_method in ('suncredits','flutterwave','crypto')),
  crypto_currency   text,                           -- null unless pay_method='crypto'
  locked_rate       numeric,                        -- crypto: NGN per unit, locked at quote time
  quote_expires_at  timestamptz,
  status            text not null default 'quoted'
                     check (status in ('quoted','awaiting_payment','paid','fulfilling',
                                        'fulfilled','awaiting_pool','failed','refunded')),
  vtpass_request_id text,
  verified_name     text,                           -- from VTPass merchant-verify (electricity/cable)
  provider_ref      text,                            -- flw tx_ref / breet reference, whichever applies
  paid_at           timestamptz,
  fulfilled_at      timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists idx_bill_orders_user on bill_orders(user_id);
create index if not exists idx_bill_orders_status on bill_orders(status);
create index if not exists idx_bill_orders_provider_ref on bill_orders(provider_ref);

-- Append-only timeline — every transition, for support/dispute reconstruction.
create table if not exists bill_order_events (
  id          bigint generated always as identity primary key,
  order_ref   text not null references bill_orders(order_ref),
  from_status text,
  to_status   text not null,
  actor       text not null,          -- e.g. 'flw-bill-webhook', 'admin:<user_id>', 'pool-retry-job'
  note        text,
  data        jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_bill_order_events_ref on bill_order_events(order_ref);

-- Single pool balance row — the internal ledger for how much cash is earmarked for VTPass.
create table if not exists pool_account (
  id                    int primary key default 1,
  balance               integer not null default 0,
  target                integer not null,           -- desired pool size; overflow past this sweeps to treasury
  threshold             integer not null,            -- alert level for VTPass real-balance check
  daily_topup_count     int not null default 0,
  daily_topup_reset_at  date not null default current_date,
  updated_at            timestamptz not null default now(),
  check (id = 1)
);

insert into pool_account (id, balance, target, threshold)
  values (1, 0, 500000, 50000)
  on conflict (id) do nothing;

-- Every single movement in/out of the pool — this is what makes the balance provable.
create table if not exists pool_transactions (
  id             bigint generated always as identity primary key,
  type           text not null check (type in
                  ('vtpass_debit','vtpass_refund','suncredits_purchase_routed',
                   'flw_bill_topup','crypto_bill_topup','manual_topup','payout','sweep_to_treasury')),
  amount         integer not null,      -- always positive; direction implied by type
  balance_before integer not null,
  balance_after  integer not null,
  order_ref      text references bill_orders(order_ref),
  reference      text,
  created_at     timestamptz not null default now()
);

create index if not exists idx_pool_tx_order_ref on pool_transactions(order_ref);

-- Structured log — every step of every money-moving function. See _shared/log.ts.
create table if not exists app_logs (
  id          bigint generated always as identity primary key,
  fn          text not null,
  step        text not null,
  level       text not null check (level in ('info','warn','error')),
  order_ref   text,
  user_id     uuid,
  data        jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_app_logs_order_ref on app_logs(order_ref);
create index if not exists idx_app_logs_level_created on app_logs(level, created_at);

-- ============================================================================
-- Atomic RPCs — every state change goes through these, never a raw multi-step
-- read-then-write from application code.
-- ============================================================================

-- Create a quoted bill order.
create or replace function create_bill_order(
  p_order_ref        text,
  p_user_id          uuid,
  p_service_type     text,
  p_service_id       text,
  p_phone_or_meter   text,
  p_variation_code   text,
  p_billers_code     text,
  p_amount_ngn       integer,
  p_pay_method       text,
  p_crypto_currency  text,
  p_locked_rate      numeric,
  p_quote_expires_at timestamptz,
  p_verified_name    text
) returns bill_orders
language plpgsql
as $$
declare
  v_order bill_orders;
begin
  insert into bill_orders (
    order_ref, user_id, service_type, service_id, phone_or_meter, variation_code,
    billers_code, amount_ngn, pay_method, crypto_currency, locked_rate,
    quote_expires_at, verified_name
  ) values (
    p_order_ref, p_user_id, p_service_type, p_service_id, p_phone_or_meter, p_variation_code,
    p_billers_code, p_amount_ngn, p_pay_method, p_crypto_currency, p_locked_rate,
    p_quote_expires_at, p_verified_name
  ) returning * into v_order;

  insert into bill_order_events (order_ref, from_status, to_status, actor, note)
    values (p_order_ref, null, 'quoted', 'create_bill_order', 'order created');

  return v_order;
end;
$$;

-- Atomic status transition — the guard against double-fulfillment races.
-- Returns the updated row, or null if the transition didn't apply (already moved on).
create or replace function transition_bill_order(
  p_order_ref   text,
  p_from_status text,
  p_to_status   text,
  p_actor       text,
  p_note        text default null,
  p_data        jsonb default null
) returns bill_orders
language plpgsql
as $$
declare
  v_order bill_orders;
begin
  update bill_orders
     set status = p_to_status,
         paid_at = case when p_to_status = 'paid' then now() else paid_at end,
         fulfilled_at = case when p_to_status = 'fulfilled' then now() else fulfilled_at end
   where order_ref = p_order_ref
     and status = p_from_status
   returning * into v_order;

  if v_order.order_ref is not null then
    insert into bill_order_events (order_ref, from_status, to_status, actor, note, data)
      values (p_order_ref, p_from_status, p_to_status, p_actor, p_note, p_data);
  end if;

  return v_order; -- null if no row matched (already transitioned by someone else)
end;
$$;

-- Debit the pool atomically. Raises if it would go negative.
create or replace function debit_pool(
  p_order_ref text,
  p_amount    integer,
  p_type      text default 'vtpass_debit'
) returns pool_account
language plpgsql
as $$
declare
  v_pool pool_account;
begin
  update pool_account
     set balance = balance - p_amount,
         updated_at = now()
   where id = 1
     and balance >= p_amount
   returning * into v_pool;

  if v_pool.id is null then
    raise exception 'insufficient_pool_balance';
  end if;

  insert into pool_transactions (type, amount, balance_before, balance_after, order_ref)
    values (p_type, p_amount, v_pool.balance + p_amount, v_pool.balance, p_order_ref);

  return v_pool;
end;
$$;

-- Credit the pool atomically (topups, refunds).
create or replace function credit_pool(
  p_order_ref text,
  p_amount    integer,
  p_type      text
) returns pool_account
language plpgsql
as $$
declare
  v_pool pool_account;
begin
  update pool_account
     set balance = balance + p_amount,
         updated_at = now()
   where id = 1
   returning * into v_pool;

  insert into pool_transactions (type, amount, balance_before, balance_after, order_ref)
    values (p_type, p_amount, v_pool.balance - p_amount, v_pool.balance, p_order_ref);

  return v_pool;
end;
$$;

-- RLS
alter table bill_orders enable row level security;
alter table bill_order_events enable row level security;
alter table pool_account enable row level security;
alter table pool_transactions enable row level security;
alter table app_logs enable row level security;

create policy "users read own bill orders" on bill_orders
  for select using (auth.uid() = user_id);
create policy "users read own bill order events" on bill_order_events
  for select using (exists (select 1 from bill_orders b where b.order_ref = bill_order_events.order_ref and b.user_id = auth.uid()));
-- pool_account, pool_transactions, app_logs: no client policies — service-role only.

-- ============================================================================
-- nfc-tap refund — needed now that the machine-push can fail AFTER a
-- confirmed coin deduction (see nfc-tap/index.ts fix). Mirrors whatever
-- deduct_nfc_tap already does, just in reverse. Adjust table/column names
-- to match your actual deduct_nfc_tap implementation if they differ.
-- ============================================================================
create or replace function refund_nfc_tap(
  p_card_no   text,
  p_coins     integer,
  p_reference text
) returns jsonb
language plpgsql
as $$
declare
  v_user_id uuid;
  v_old_balance integer;
  v_new_balance integer;
begin
  select user_id into v_user_id from nfc_cards where card_no = p_card_no;
  if v_user_id is null then
    raise exception 'card_not_found';
  end if;

  select balance into v_old_balance from wallets where user_id = v_user_id for update;

  update wallets set balance = balance + p_coins, updated_at = now()
    where user_id = v_user_id
    returning balance into v_new_balance;

  -- 'nfc_tap_refund' isn't a value in the tx_type enum (see remote_schema.sql) — using
  -- 'refund', which already exists there. balance_before/balance_after are NOT NULL on
  -- transactions, same as deduct_nfc_tap already fills them in, so we do the same here.
  insert into transactions (user_id, type, status, amount, direction, balance_before, balance_after, note, reference, created_at)
    values (v_user_id, 'refund', 'success', p_coins, 'credit', v_old_balance, v_new_balance, 'Car wash machine failure — refund', p_reference, now());

  return jsonb_build_object('ok', true, 'new_balance', v_new_balance);
end;
$$;

-- ============================================================================
-- God Mode access control — email-verified, single-use, short-lived codes
-- required before admin-credit will return the full financial overview
-- (pool ledger, VTPass balance, Flutterwave balance, stuck orders).
-- Being an 'admin' in profiles is necessary but not sufficient for God Mode.
-- ============================================================================
create table if not exists admin_verification_codes (
  id          bigint generated always as identity primary key,
  admin_id    uuid not null references auth.users(id),
  code_hash   text not null,
  attempts    int not null default 0,
  used_at     timestamptz,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_admin_verif_codes_admin on admin_verification_codes(admin_id, created_at);

alter table admin_verification_codes enable row level security;
-- No client policies at all — service-role only, touched exclusively by admin-credit.
