-- ============================================================================
-- SunPay Identity + SunPay Secure foundation
-- Migration 0002
--
-- CRITICAL: this creates assert_user_can_transact(), which transfer,
-- bill-quote, bill-pay-suncredits, initiate-topup, breet-topup, nfc-tap,
-- resolve-account, initiate-bill-flutterwave and initiate-bill-crypto all
-- already call. Every one of those has been failing (503 "This
-- transaction cannot be completed right now") because this function did
-- not exist until now.
--
-- Tier model:
--   Tier 1 = email confirmed (Supabase Auth)
--   Tier 2 = face verified AND (NIN OR BVN) verified
--   No Tier 3 is defined.
--
-- Security model:
--   - A user can self-suspend transaction activity immediately.
--   - Unsuspension is NOT exposed to the client; it requires a trusted
--     server/admin/support flow later.
--   - Money-moving Edge Functions call assert_user_can_transact() using the
--     service role before value is moved.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Identity verification state
-- --------------------------------------------------------------------------
create table if not exists public.identity_verifications (
  user_id           uuid primary key references auth.users(id) on delete cascade,

  face_status       text not null default 'not_started'
                    check (face_status in ('not_started','pending','verified','failed')),
  face_verified_at  timestamptz,
  face_provider     text,
  face_reference    text,

  nin_status        text not null default 'not_started'
                    check (nin_status in ('not_started','pending','verified','failed')),
  nin_verified_at   timestamptz,
  nin_provider      text,
  nin_reference     text,

  bvn_status        text not null default 'not_started'
                    check (bvn_status in ('not_started','pending','verified','failed')),
  bvn_verified_at   timestamptz,
  bvn_provider      text,
  bvn_reference     text,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_identity_verifications_face
  on public.identity_verifications(face_status);
create index if not exists idx_identity_verifications_nin
  on public.identity_verifications(nin_status);
create index if not exists idx_identity_verifications_bvn
  on public.identity_verifications(bvn_status);

alter table public.identity_verifications enable row level security;

-- Provider references are deliberately not exposed through direct table reads.
-- The app gets a safe status projection through get_my_trust_status() below.
drop policy if exists "users read own identity verification" on public.identity_verifications;

-- --------------------------------------------------------------------------
-- Security state on profiles
-- --------------------------------------------------------------------------
-- Existing profiles.suspended is retained as the authoritative transaction
-- suspension flag. These extra fields make the state auditable without
-- changing the meaning of the existing column.
alter table public.profiles
  alter column suspended set default false;

update public.profiles
   set suspended = false
 where suspended is null;

alter table public.profiles
  alter column suspended set not null;

alter table public.profiles
  add column if not exists transaction_suspended_at timestamptz,
  add column if not exists transaction_suspension_reason text;

-- --------------------------------------------------------------------------
-- Security audit events
-- --------------------------------------------------------------------------
create table if not exists public.security_events (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  event_type    text not null,
  reason        text,
  actor_type    text not null default 'user'
                check (actor_type in ('user','system','admin','support')),
  actor_id      uuid references auth.users(id),
  metadata      jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists idx_security_events_user_created
  on public.security_events(user_id, created_at desc);
create index if not exists idx_security_events_type_created
  on public.security_events(event_type, created_at desc);

alter table public.security_events enable row level security;

drop policy if exists "users read own security events" on public.security_events;
create policy "users read own security events"
on public.security_events
for select
 to authenticated
using (auth.uid() = user_id);


-- --------------------------------------------------------------------------
-- Create an identity row for every new Auth user.
-- --------------------------------------------------------------------------
create or replace function public.ensure_identity_verification_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.identity_verifications (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_auth_user_identity_verification on auth.users;
create trigger trg_auth_user_identity_verification
after insert on auth.users
for each row execute function public.ensure_identity_verification_row();

-- --------------------------------------------------------------------------
-- Updated-at trigger for identity state
-- --------------------------------------------------------------------------
create or replace function public.touch_identity_verification_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_identity_verifications_updated_at on public.identity_verifications;
create trigger trg_identity_verifications_updated_at
before update on public.identity_verifications
for each row execute function public.touch_identity_verification_updated_at();

-- --------------------------------------------------------------------------
-- Trust tier
-- --------------------------------------------------------------------------
-- Tier 1: email confirmed.
-- Tier 2: face verified AND NIN or BVN verified.
-- No other tier is returned.
create or replace function public.get_user_trust_tier(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email_confirmed boolean := false;
  v_face_verified boolean := false;
  v_nin_verified boolean := false;
  v_bvn_verified boolean := false;
begin
  if p_user_id is null then
    return 0;
  end if;

  select (email_confirmed_at is not null)
    into v_email_confirmed
    from auth.users
   where id = p_user_id;

  if not found or not v_email_confirmed then
    return 0;
  end if;

  select
    face_status = 'verified',
    nin_status = 'verified',
    bvn_status = 'verified'
    into v_face_verified, v_nin_verified, v_bvn_verified
    from public.identity_verifications
   where user_id = p_user_id;

  if v_face_verified and (v_nin_verified or v_bvn_verified) then
    return 2;
  end if;

  return 1;
end;
$$;

revoke all on function public.get_user_trust_tier(uuid) from public;
grant execute on function public.get_user_trust_tier(uuid) to service_role;

-- Safe client-readable projection. Never returns provider references or raw
-- identity numbers.
create or replace function public.get_my_trust_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_tier integer;
  v_email_confirmed boolean := false;
  v_face_status text := 'not_started';
  v_nin_status text := 'not_started';
  v_bvn_status text := 'not_started';
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select (email_confirmed_at is not null) into v_email_confirmed
    from auth.users where id = v_user_id;

  select face_status, nin_status, bvn_status
    into v_face_status, v_nin_status, v_bvn_status
    from public.identity_verifications
   where user_id = v_user_id;

  v_tier := public.get_user_trust_tier(v_user_id);

  return jsonb_build_object(
    'tier', v_tier,
    'email_verified', coalesce(v_email_confirmed, false),
    'face_status', v_face_status,
    'nin_status', v_nin_status,
    'bvn_status', v_bvn_status,
    'identity_verified', v_tier = 2
  );
end;
$$;

revoke all on function public.get_my_trust_status() from public;
grant execute on function public.get_my_trust_status() to authenticated;

-- --------------------------------------------------------------------------
-- User self-suspension
-- --------------------------------------------------------------------------
-- This is intentionally one-way for normal users. A compromised session can
-- trigger the protective action, but cannot use the same client path to
-- remove the protection.
create or replace function public.suspend_my_transactions(p_reason text default 'user_reported_not_me')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_reason text := coalesce(nullif(trim(p_reason), ''), 'user_reported_not_me');
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  update public.profiles
     set suspended = true,
         transaction_suspended_at = coalesce(transaction_suspended_at, now()),
         transaction_suspension_reason = v_reason
   where id = v_user_id;

  if not found then
    raise exception 'profile_not_found';
  end if;

  insert into public.security_events (user_id, event_type, reason, actor_type, actor_id)
  values (v_user_id, 'transactions_suspended', v_reason, 'user', v_user_id);

  -- Freeze the currently linked NFC/card instrument too, if one exists.
  update public.nfc_cards
     set is_frozen = true
   where user_id = v_user_id;

  return jsonb_build_object(
    'ok', true,
    'suspended', true,
    'user_id', v_user_id
  );
end;
$$;

revoke all on function public.suspend_my_transactions(text) from public;
grant execute on function public.suspend_my_transactions(text) to authenticated;

-- --------------------------------------------------------------------------
-- Service/admin recovery path
-- --------------------------------------------------------------------------
-- Not granted to authenticated users. This is intentionally available only
-- to trusted server-side code so a stolen session cannot unsuspend itself.
create or replace function public.set_transaction_suspension(
  p_user_id uuid,
  p_suspended boolean,
  p_reason text default null,
  p_actor_type text default 'system',
  p_actor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if p_user_id is null then
    raise exception 'user_id_required';
  end if;

  if p_actor_type not in ('system','admin','support') then
    raise exception 'invalid_actor_type';
  end if;

  update public.profiles
     set suspended = p_suspended,
         transaction_suspended_at = case
           when p_suspended then coalesce(transaction_suspended_at, now())
           else null
         end,
         transaction_suspension_reason = case
           when p_suspended then v_reason
           else null
         end
   where id = p_user_id;

  if not found then
    raise exception 'profile_not_found';
  end if;

  if p_suspended then
    update public.nfc_cards set is_frozen = true where user_id = p_user_id;
  end if;

  insert into public.security_events (user_id, event_type, reason, actor_type, actor_id)
  values (
    p_user_id,
    case when p_suspended then 'transactions_suspended' else 'transactions_unsuspended' end,
    v_reason,
    p_actor_type,
    p_actor_id
  );

  return jsonb_build_object('ok', true, 'suspended', p_suspended, 'user_id', p_user_id);
end;
$$;

revoke all on function public.set_transaction_suspension(uuid, boolean, text, text, uuid) from public;
grant execute on function public.set_transaction_suspension(uuid, boolean, text, text, uuid) to service_role;

-- --------------------------------------------------------------------------
-- Transaction gate
-- --------------------------------------------------------------------------
-- Called by money-moving Edge Functions with the service-role client.
-- It is deliberately not callable from the public/authenticated API.
create or replace function public.assert_user_can_transact(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_suspended boolean;
  v_tier integer;
begin
  if p_user_id is null then
    raise exception 'user_id_required';
  end if;

  select suspended into v_suspended
    from public.profiles
   where id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_not_found');
  end if;

  if coalesce(v_suspended, false) then
    return jsonb_build_object(
      'ok', false,
      'code', 'transactions_suspended',
      'message', 'Transactions are temporarily suspended on this account.'
    );
  end if;

  v_tier := public.get_user_trust_tier(p_user_id);

  return jsonb_build_object(
    'ok', true,
    'trust_tier', v_tier
  );
end;
$$;

revoke all on function public.assert_user_can_transact(uuid) from public;
grant execute on function public.assert_user_can_transact(uuid) to service_role;

-- Keep raw verification/provider fields out of client writes.
revoke insert, update, delete on public.identity_verifications from authenticated, anon;
revoke insert, update, delete on public.security_events from authenticated, anon;

-- Explicitly preserve service-role access to the security tables.
grant select, insert, update, delete on public.identity_verifications to service_role;
grant select, insert on public.security_events to service_role;

-- Ensure the sequence backing security_events is usable by service-role inserts.
grant usage, select on sequence public.security_events_id_seq to service_role;
;
