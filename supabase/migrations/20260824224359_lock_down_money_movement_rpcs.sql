-- These functions are SECURITY DEFINER (or touch balances directly) and are
-- only ever meant to be called from edge functions using the service_role
-- key, which already do the real auth/limits/ownership checks before
-- calling in. They were previously executable by `anon`/`authenticated`
-- directly via PostgREST (/rest/v1/rpc/...), which let any caller bypass
-- those checks entirely:
--   - deduct_nfc_tap / refund_nfc_tap: no caller-identity check at all,
--     anyone could deduct/refund coins for any linked card.
--   - transfer_suncoins: p_sender_id is a raw argument with no check that
--     the caller IS that sender, so any authenticated user could drain
--     any other user's wallet.
--   - credit_wallet: already checks caller is admin internally, but is
--     locked down here too for defense in depth per the linter.
revoke execute on function public.deduct_nfc_tap(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.refund_nfc_tap(text, integer, text) from public, anon, authenticated;
revoke execute on function public.transfer_suncoins(uuid, uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.credit_wallet(uuid, integer) from public, anon, authenticated;

-- service_role (used by every edge function via SUPABASE_SERVICE_ROLE_KEY)
-- keeps access; postgres (owner/migrations) keeps access too.
grant execute on function public.deduct_nfc_tap(text, integer, integer) to service_role;
grant execute on function public.refund_nfc_tap(text, integer, text) to service_role;
grant execute on function public.transfer_suncoins(uuid, uuid, integer, text) to service_role;
grant execute on function public.credit_wallet(uuid, integer) to service_role;
;
