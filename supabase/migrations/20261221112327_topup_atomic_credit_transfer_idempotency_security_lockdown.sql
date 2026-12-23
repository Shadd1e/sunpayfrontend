-- 1) Atomic, idempotent wallet top-up credit (used by topup-webhook) -------------
create or replace function public.credit_wallet_topup(
  p_user_id uuid,
  p_flw_ref text,
  p_tx_ref  text,
  p_amount  integer,
  p_flw_id  text default null,
  p_channel text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_processed boolean;
  v_ref_user  uuid;
  v_after     integer;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  insert into public.topup_refs (flw_ref, user_id, amount, processed)
  values (p_flw_ref, p_user_id, p_amount, false)
  on conflict (flw_ref) do nothing;

  -- Row lock: a concurrent retry of the same webhook waits here, then sees processed = true.
  select processed, user_id into v_processed, v_ref_user
    from public.topup_refs where flw_ref = p_flw_ref for update;

  if v_ref_user is distinct from p_user_id then
    raise exception 'topup_user_mismatch';
  end if;

  if coalesce(v_processed, false) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  update public.wallets
     set balance = balance + p_amount, updated_at = now()
   where user_id = p_user_id
   returning balance into v_after;

  if not found then
    raise exception 'wallet_not_found';   -- rolls back the topup_refs insert too
  end if;

  insert into public.transactions
    (user_id, type, status, amount, direction, balance_before, balance_after, reference, metadata)
  values
    (p_user_id, 'topup', 'success', p_amount, 'credit', v_after - p_amount, v_after, p_flw_ref,
     jsonb_build_object('flw_ref', p_flw_ref, 'tx_ref', p_tx_ref,
                        'flutterwave_transaction_id', p_flw_id, 'channel', p_channel))
  on conflict (reference) do nothing;

  update public.topup_refs
     set processed = true, amount = p_amount
   where flw_ref = p_flw_ref;

  return jsonb_build_object('ok', true, 'duplicate', false,
                            'credited', p_amount, 'balance_after', v_after);
end;
$$;

revoke all on function public.credit_wallet_topup(uuid, text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.credit_wallet_topup(uuid, text, text, integer, text, text) to service_role;

-- 2) Transfer idempotency ------------------------------------------------------
create table if not exists public.transfer_idempotency (
  user_id         uuid        not null,
  idempotency_key text        not null,
  request_hash    text        not null,
  response        jsonb       not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  primary key (user_id, idempotency_key)
);
alter table public.transfer_idempotency enable row level security;
revoke all on public.transfer_idempotency from anon, authenticated;

create or replace function public.transfer_suncoins_idempotent(
  p_idempotency_key text,
  p_sender_id       uuid,
  p_recipient_id    uuid,
  p_amount          integer,
  p_note            text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash          text;
  v_rows          integer;
  v_existing_hash text;
  v_existing      jsonb;
  v_result        jsonb;
begin
  v_hash := md5(p_recipient_id::text || '|' || p_amount::text || '|' || coalesce(p_note, ''));

  insert into public.transfer_idempotency (user_id, idempotency_key, request_hash)
  values (p_sender_id, p_idempotency_key, v_hash)
  on conflict do nothing;
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    select request_hash, response into v_existing_hash, v_existing
      from public.transfer_idempotency
     where user_id = p_sender_id and idempotency_key = p_idempotency_key;

    if v_existing_hash is distinct from v_hash then
      return jsonb_build_object('ok', false, 'code', 'idempotency_key_reused',
        'error', 'This request key was already used for a different transfer.');
    end if;
    return v_existing || jsonb_build_object('replayed', true);
  end if;

  v_result := public.transfer_suncoins(p_sender_id, p_recipient_id, p_amount, p_note);

  if coalesce((v_result ->> 'ok')::boolean, false) then
    update public.transfer_idempotency
       set response = v_result
     where user_id = p_sender_id and idempotency_key = p_idempotency_key;
  else
    -- Nothing moved, so let the customer retry with the same key.
    delete from public.transfer_idempotency
     where user_id = p_sender_id and idempotency_key = p_idempotency_key;
  end if;

  return v_result;
end;
$$;

revoke all on function public.transfer_suncoins_idempotent(text, uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.transfer_suncoins_idempotent(text, uuid, uuid, integer, text) to service_role;

-- 3) Security question tables: lock down -------------------------------------
alter table public.security_questions enable row level security;
revoke all on public.security_questions from anon, authenticated;
grant select on public.security_questions to authenticated;
drop policy if exists "authenticated read active security questions" on public.security_questions;
create policy "authenticated read active security questions"
  on public.security_questions for select to authenticated using (active);

-- The app only needs to know that an answer exists, never the hash.
revoke all on public.user_security_answers from anon, authenticated;
grant select (user_id, question_id, created_at, updated_at) on public.user_security_answers to authenticated;;
