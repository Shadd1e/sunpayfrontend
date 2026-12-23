-- 1) credit_wallet: Edge Functions call it with the service_role key, where auth.uid() is null,
--    so the admin-only check made every server-side credit/refund fail with 'not authorized'.
--    Allow service_role (trusted server code); everyone else must still be an admin.
create or replace function public.credit_wallet(p_user_id uuid, p_amount integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and admin_role is not null
  ) then
    raise exception 'not authorized';
  end if;

  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;

  update wallets
  set balance    = balance + p_amount,
      updated_at = now()
  where user_id = p_user_id;

  if not found then
    raise exception 'Wallet not found for user %', p_user_id;
  end if;
end;
$function$;

-- 2) Atomic wallet debit for a bill order. Locks the wallet row, checks balance,
--    deducts, and writes the transactions row (with balance_before/after, which are NOT NULL).
create or replace function public.wallet_debit_for_bill(
  p_user_id uuid, p_amount integer, p_order_ref text, p_tx_type text
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_bal integer;
  v_id uuid;
  v_type tx_type;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount');
  end if;

  v_type := case when p_tx_type in ('airtime','data','electricity','cable_tv') then p_tx_type::tx_type else 'bill_payment'::tx_type end;

  select balance into v_bal from wallets where user_id = p_user_id for update;
  if v_bal is null then
    return jsonb_build_object('ok', false, 'error', 'wallet_not_found');
  end if;

  if exists (select 1 from transactions where reference = p_order_ref and direction = 'debit') then
    return jsonb_build_object('ok', false, 'error', 'already_debited');
  end if;

  if v_bal < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'balance', v_bal);
  end if;

  update wallets set balance = balance - p_amount, updated_at = now() where user_id = p_user_id;

  insert into transactions (user_id, type, status, amount, direction, balance_before, balance_after, reference, description, metadata)
  values (p_user_id, v_type, 'pending', p_amount, 'debit', v_bal, v_bal - p_amount, p_order_ref,
          'Bill payment', jsonb_build_object('order_ref', p_order_ref))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'tx_id', v_id, 'balance_before', v_bal, 'balance_after', v_bal - p_amount);
end;
$function$;

-- 3) Mark the pending wallet debit successful once the bill is delivered.
create or replace function public.wallet_complete_bill(p_order_ref text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_count integer;
begin
  update transactions set status = 'success'
   where reference = p_order_ref and direction = 'debit' and status = 'pending';
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', true, 'updated', v_count);
end;
$function$;

-- 4) Refund a pending wallet debit (idempotent: only works while the debit is still pending).
create or replace function public.wallet_refund_for_bill(p_order_ref text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_tx transactions;
  v_bal integer;
begin
  select * into v_tx from transactions
   where reference = p_order_ref and direction = 'debit' and status = 'pending'
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'nothing_to_refund');
  end if;

  select balance into v_bal from wallets where user_id = v_tx.user_id for update;
  if v_bal is null then
    return jsonb_build_object('ok', false, 'error', 'wallet_not_found');
  end if;

  update wallets set balance = balance + v_tx.amount, updated_at = now() where user_id = v_tx.user_id;
  update transactions set status = 'failed' where id = v_tx.id;

  insert into transactions (user_id, type, status, amount, direction, balance_before, balance_after, reference, description, metadata)
  values (v_tx.user_id, 'refund', 'success', v_tx.amount, 'credit', v_bal, v_bal + v_tx.amount,
          p_order_ref || '-REFUND', 'Refund for failed bill payment', jsonb_build_object('order_ref', p_order_ref));

  return jsonb_build_object('ok', true, 'refunded', v_tx.amount, 'balance_after', v_bal + v_tx.amount);
end;
$function$;

-- Server-only: only the service_role (Edge Functions) may call the wallet helpers.
revoke all on function public.wallet_debit_for_bill(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.wallet_complete_bill(text) from public, anon, authenticated;
revoke all on function public.wallet_refund_for_bill(text) from public, anon, authenticated;
grant execute on function public.wallet_debit_for_bill(uuid, integer, text, text) to service_role;
grant execute on function public.wallet_complete_bill(text) to service_role;
grant execute on function public.wallet_refund_for_bill(text) to service_role;;
