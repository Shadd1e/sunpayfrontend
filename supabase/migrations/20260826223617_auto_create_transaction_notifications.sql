-- Automatically create a notification the moment a transaction reaches a
-- terminal successful state. This is the single source of truth for
-- category + related_transaction_id, so no edge function has to remember
-- to do it (and none can get it wrong or skip it).
--
-- Promotions / Offers & Rewards notifications are not transaction-driven —
-- they'll come from a future admin/marketing broadcast tool, which should
-- insert directly into notifications with the appropriate category.

create or replace function public.notify_on_transaction_success()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_label text;
  v_body text;
begin
  -- Only fire once, at the moment a transaction becomes successful.
  if new.status not in ('success', 'completed') then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return new;
  end if;

  v_label := case new.type
    when 'topup'             then 'Wallet Top-Up'
    when 'transfer_in'       then 'Money Received'
    when 'transfer_out'      then 'Transfer Sent'
    when 'nfc_tap'           then 'Car Wash Payment'
    when 'airtime'           then 'Airtime Purchase'
    when 'electricity'       then 'Electricity Payment'
    when 'cable_tv'          then 'Cable TV Payment'
    when 'data'              then 'Data Purchase'
    when 'refund'            then 'Refund'
    when 'bill_payment'      then 'Bill Payment'
    when 'checkout_payment'  then 'Payment'
    when 'admin_credit'      then 'Account Credit'
    when 'referral_bonus'    then 'Referral Bonus'
    when 'withdrawal'        then 'Withdrawal'
    when 'qr_payment'        then 'QR Payment'
    else initcap(replace(new.type::text, '_', ' '))
  end;

  v_body := case new.direction
    when 'credit' then '₦' || to_char(new.amount, 'FM999,999,999') || ' was added to your account.'
    else '₦' || to_char(new.amount, 'FM999,999,999') || ' was debited from your account.'
  end;

  insert into public.notifications (user_id, title, body, category, related_transaction_id, read)
  values (new.user_id, v_label, v_body, 'account_services', new.id, false);

  return new;
end;
$function$;

drop trigger if exists trg_notify_on_transaction_success on public.transactions;

create trigger trg_notify_on_transaction_success
  after insert or update of status on public.transactions
  for each row
  execute function public.notify_on_transaction_success();
;
