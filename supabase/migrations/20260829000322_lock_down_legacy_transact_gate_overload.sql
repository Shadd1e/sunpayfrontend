-- The original single-argument overload is still in active use by other
-- edge functions (transfer, nfc-tap, etc.) that haven't been updated to
-- pass an amount yet. Don't drop it — just close the same public-execute
-- exposure the newer overload had.

revoke execute on function public.assert_user_can_transact(uuid) from public, anon, authenticated;
grant execute on function public.assert_user_can_transact(uuid) to service_role;
;
