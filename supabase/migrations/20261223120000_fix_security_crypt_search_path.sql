-- crypt() and gen_salt() live in the extensions schema.
alter function public.set_security_answer(smallint, text) set search_path = public, extensions;
alter function public.assert_user_can_transact(uuid, integer, text) set search_path = public, extensions;
