-- These three all accept a raw p_user_id and were only ever meant to be
-- called from edge functions using the service-role key. Postgres grants
-- EXECUTE to PUBLIC by default on function creation, which left them
-- callable by anon/authenticated clients directly — letting anyone probe
-- or pollute another user's trust tier, risk classification, or
-- security_events log. Restrict to service_role only.

revoke execute on function public.assert_user_can_transact(uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.get_user_trust_tier(uuid) from public, anon, authenticated;
revoke execute on function public.classify_transaction_risk(uuid, integer) from public, anon, authenticated;

grant execute on function public.assert_user_can_transact(uuid, integer, text) to service_role;
grant execute on function public.get_user_trust_tier(uuid) to service_role;
grant execute on function public.classify_transaction_risk(uuid, integer) to service_role;

-- set_security_answer is safe to call directly from the app (it now uses
-- auth.uid() internally, ignoring any client-supplied id) — but there's no
-- reason an unauthenticated client should be able to call it at all.
revoke execute on function public.set_security_answer(smallint, text) from public, anon;
grant execute on function public.set_security_answer(smallint, text) to authenticated;
;
