-- Minimal, non-enumerating referral-code validation for the pre-auth signup flow.
-- Returns only a boolean; never exposes the referrer's profile or user ID.
create or replace function public.validate_referral_code(p_referral_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_referral_code is null or length(trim(p_referral_code)) = 0 then false
    else exists (
      select 1
        from public.profiles p
       where upper(trim(p.referral_code)) = upper(trim(p_referral_code))
    )
  end;
$$;

revoke all on function public.validate_referral_code(text) from public;
grant execute on function public.validate_referral_code(text) to anon, authenticated;
