-- daily_limit is the user's own spending limit (Settings), so they may change it.
-- All other privileged columns stay protected.
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.role                 is distinct from old.role
     or new.is_verified       is distinct from old.is_verified
     or new.admin_role        is distinct from old.admin_role
     or new.suspended         is distinct from old.suspended
     or new.withdrawal_threshold is distinct from old.withdrawal_threshold
     or new.avg_rating        is distinct from old.avg_rating
     or new.total_ratings     is distinct from old.total_ratings
     or new.sunpay_id         is distinct from old.sunpay_id
     or new.referral_code     is distinct from old.referral_code
     or new.referral_used     is distinct from old.referral_used
     or new.referred_by_user_id is distinct from old.referred_by_user_id
  then
    raise exception 'Not allowed to modify privileged profile fields directly';
  end if;

  return new;
end;
$$;
