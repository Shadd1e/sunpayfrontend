-- ════════════════════════════════════════════════════════════════════
-- SunPay Card: wash-time balance, loading from the wallet, usage tracking
-- Run ONCE in the Supabase SQL editor. It runs as one transaction, so if
-- anything fails (for example a column that differs from the list below),
-- nothing is changed. Fix the line it names and run it again.
--
-- ASSUMPTIONS about your existing tables (please check):
--   wallets(user_id, balance numeric, updated_at)
--   profiles(id, suspended boolean)
--   nfc_cards(id, user_id, card_no, is_frozen, linked_at)
--   transactions(user_id, type, status, amount, direction, balance_before,
--                balance_after, reference, description, metadata jsonb)
--     - 'successful' must be an accepted status value
--     - 'card_load' and 'nfc_tap' must be accepted type values
--       (if you have a CHECK constraint on type or status, add them)
-- ════════════════════════════════════════════════════════════════════
begin;

-- 1. Settings. PLACEHOLDER VALUES: change them in the table before launch.
create table if not exists public.card_settings (
  id                   boolean primary key default true check (id),   -- one row only
  price_per_minute_ngn numeric(12,2) not null default 100,
  min_load_ngn         integer       not null default 500,
  max_load_ngn         integer       not null default 20000,
  poll_active_seconds  integer       not null default 60,     -- cards with wash time left
  poll_idle_seconds    integer       not null default 600,    -- empty cards
  updated_at           timestamptz   not null default now()
);
insert into public.card_settings (id) values (true) on conflict (id) do nothing;
alter table public.card_settings enable row level security;
drop policy if exists card_settings_read on public.card_settings;
create policy card_settings_read on public.card_settings for select to authenticated using (true);

-- 2. Cached balance on the card row. Wash time is held in SECONDS (the provider's unit).
alter table public.nfc_cards
  add column if not exists balance_seconds    integer,
  add column if not exists balance_checked_at timestamptz,
  add column if not exists held_seconds       integer not null default 0;  -- time set aside while frozen

-- The app must no longer change card rows directly (freeze now goes through a function).
revoke update on public.nfc_cards from authenticated, anon;

-- 3. Journal of every action that moves money or wash time.
create table if not exists public.card_ops (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null,
  card_no               text not null,
  kind                  text not null check (kind in ('load', 'hold', 'release')),
  seconds               integer not null check (seconds >= 0),
  amount_ngn            numeric(12,2),
  status                text not null default 'pending' check (status in ('pending', 'done', 'failed', 'review')),
  balance_before        integer,
  balance_after         integer,
  wallet_balance_before numeric,
  wallet_balance_after  numeric,
  error                 text,
  transaction_id        uuid,
  created_at            timestamptz not null default now(),
  finished_at           timestamptz
);
-- One unfinished action per card at a time (also blocks double-taps and double-credits).
create unique index if not exists card_ops_one_open_per_card
  on public.card_ops (card_no) where status in ('pending', 'review');
alter table public.card_ops enable row level security;
drop policy if exists card_ops_read_own on public.card_ops;
create policy card_ops_read_own on public.card_ops for select to authenticated using (user_id = auth.uid());

-- 4. Start a load: checks the wallet, takes the money, opens a journal row.
create or replace function public.card_op_begin_load(
  p_user uuid, p_card_no text, p_amount numeric, p_seconds integer, p_balance_before integer
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_wallet numeric; v_op uuid;
begin
  if not exists (select 1 from nfc_cards where user_id = p_user and card_no = p_card_no) then
    raise exception 'no_card';
  end if;
  if exists (select 1 from profiles where id = p_user and coalesce(suspended, false)) then
    raise exception 'suspended';
  end if;
  select balance into v_wallet from wallets where user_id = p_user for update;
  if not found then raise exception 'no_wallet'; end if;
  if v_wallet < p_amount then raise exception 'insufficient_funds'; end if;
  begin
    insert into card_ops (user_id, card_no, kind, seconds, amount_ngn, balance_before,
                          wallet_balance_before, wallet_balance_after)
    values (p_user, p_card_no, 'load', p_seconds, p_amount, p_balance_before,
            v_wallet, v_wallet - p_amount)
    returning id into v_op;
  exception when unique_violation then
    raise exception 'card_busy';
  end;
  update wallets set balance = balance - p_amount, updated_at = now() where user_id = p_user;
  return v_op;
end $$;

-- 5. Start a freeze ('hold') or unfreeze ('release'): no money moves, wash time does.
create or replace function public.card_op_begin_move(
  p_user uuid, p_card_no text, p_kind text, p_seconds integer, p_balance_before integer
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_op uuid;
begin
  if p_kind not in ('hold', 'release') then raise exception 'bad_kind'; end if;
  if not exists (select 1 from nfc_cards where user_id = p_user and card_no = p_card_no) then
    raise exception 'no_card';
  end if;
  if p_kind = 'release'
     and exists (select 1 from profiles where id = p_user and coalesce(suspended, false)) then
    raise exception 'suspended';
  end if;
  begin
    insert into card_ops (user_id, card_no, kind, seconds, balance_before)
    values (p_user, p_card_no, p_kind, p_seconds, p_balance_before)
    returning id into v_op;
  exception when unique_violation then
    raise exception 'card_busy';
  end;
  return v_op;
end $$;

-- 6. The provider confirmed: finish the journal row and update the card / History.
create or replace function public.card_op_complete(p_op uuid, p_balance_after integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare o card_ops%rowtype; v_tx uuid;
begin
  select * into o from card_ops where id = p_op for update;
  if not found then raise exception 'op_not_found'; end if;
  if o.status not in ('pending', 'review') then raise exception 'op_already_%', o.status; end if;

  if o.kind = 'load' then
    insert into transactions (user_id, type, status, amount, direction, balance_before, balance_after,
                              reference, description, metadata)
    values (o.user_id, 'card_load', 'successful', o.amount_ngn, 'debit',
            o.wallet_balance_before, o.wallet_balance_after,
            'CARDLOAD-' || upper(substr(replace(o.id::text, '-', ''), 1, 12)),
            'SunPay Card top-up',
            jsonb_build_object('seconds', o.seconds, 'card_last4', right(o.card_no, 4), 'op_id', o.id))
    returning id into v_tx;
    update nfc_cards set balance_seconds = p_balance_after, balance_checked_at = now()
      where card_no = o.card_no;
  elsif o.kind = 'hold' then
    update nfc_cards set is_frozen = true, held_seconds = held_seconds + o.seconds,
           balance_seconds = p_balance_after, balance_checked_at = now()
      where card_no = o.card_no;
  else
    update nfc_cards set is_frozen = false, held_seconds = greatest(0, held_seconds - o.seconds),
           balance_seconds = p_balance_after, balance_checked_at = now()
      where card_no = o.card_no;
  end if;

  update card_ops set status = 'done', balance_after = p_balance_after,
         finished_at = now(), transaction_id = v_tx
   where id = p_op;
  return jsonb_build_object('transaction_id', v_tx);
end $$;

-- 7. The provider refused: close the journal row and give the money back.
create or replace function public.card_op_fail(p_op uuid, p_error text)
returns void
language plpgsql security definer set search_path = public as $$
declare o card_ops%rowtype;
begin
  select * into o from card_ops where id = p_op for update;
  if not found then raise exception 'op_not_found'; end if;
  if o.status not in ('pending', 'review') then return; end if;     -- safe to call twice
  if o.kind = 'load' then
    update wallets set balance = balance + o.amount_ngn, updated_at = now() where user_id = o.user_id;
  end if;
  update card_ops set status = 'failed', error = left(p_error, 500), finished_at = now() where id = p_op;
end $$;

-- 8. We cannot tell whether the provider applied it: keep the money held and flag it.
create or replace function public.card_op_review(p_op uuid, p_error text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update card_ops set status = 'review', error = left(p_error, 500)
   where id = p_op and status = 'pending';
end $$;

-- 9. A fresh balance reading. If it dropped, the card was used: record an ESTIMATED wash.
create or replace function public.card_record_balance(p_card_no text, p_balance integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare c nfc_cards%rowtype; v_used integer := 0; v_wallet numeric;
begin
  select * into c from nfc_cards where card_no = p_card_no for update;
  if not found then return 0; end if;
  -- While a load/freeze is in progress its own completion updates the balance.
  if exists (select 1 from card_ops where card_no = p_card_no and status in ('pending', 'review')) then
    return 0;
  end if;
  if c.balance_seconds is not null and p_balance < c.balance_seconds then
    v_used := c.balance_seconds - p_balance;
    select balance into v_wallet from wallets where user_id = c.user_id;
    insert into transactions (user_id, type, status, amount, direction, balance_before, balance_after,
                              reference, description, metadata)
    values (c.user_id, 'nfc_tap', 'successful', 0, 'debit', v_wallet, v_wallet,
            'WASH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
            'Car wash (estimated)',
            jsonb_build_object('seconds', v_used, 'estimated', true, 'card_last4', right(c.card_no, 4)));
  end if;
  update nfc_cards set balance_seconds = p_balance, balance_checked_at = now() where card_no = p_card_no;
  return v_used;
end $$;

-- Only the server functions may call these.
revoke all on function public.card_op_begin_load(uuid, text, numeric, integer, integer) from public, anon, authenticated;
revoke all on function public.card_op_begin_move(uuid, text, text, integer, integer)    from public, anon, authenticated;
revoke all on function public.card_op_complete(uuid, integer)                           from public, anon, authenticated;
revoke all on function public.card_op_fail(uuid, text)                                  from public, anon, authenticated;
revoke all on function public.card_op_review(uuid, text)                                from public, anon, authenticated;
revoke all on function public.card_record_balance(text, integer)                        from public, anon, authenticated;
grant execute on function public.card_op_begin_load(uuid, text, numeric, integer, integer) to service_role;
grant execute on function public.card_op_begin_move(uuid, text, text, integer, integer)    to service_role;
grant execute on function public.card_op_complete(uuid, integer)                           to service_role;
grant execute on function public.card_op_fail(uuid, text)                                  to service_role;
grant execute on function public.card_op_review(uuid, text)                                to service_role;
grant execute on function public.card_record_balance(text, integer)                        to service_role;

commit;
