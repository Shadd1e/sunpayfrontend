-- SECURITY FIX: the previous version trusted a client-supplied p_user_id.
-- Since this is called directly from the app (not just from service-role
-- edge functions), that let any authenticated user overwrite ANY other
-- user's security answer by passing an arbitrary id. Now it always uses
-- auth.uid() — the caller's own verified identity from their JWT — and
-- ignores any user_id the client might try to pass.

create or replace function public.set_security_answer(
  p_question_id smallint,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  if p_question_id not in (select id from public.security_questions where active) then
    return jsonb_build_object('ok', false, 'code', 'invalid_question');
  end if;

  if p_answer is null or length(trim(p_answer)) < 2 then
    return jsonb_build_object('ok', false, 'code', 'answer_too_short');
  end if;

  insert into public.user_security_answers (user_id, question_id, answer_hash, created_at, updated_at)
  values (
    v_user_id,
    p_question_id,
    crypt(lower(trim(p_answer)), gen_salt('bf')),
    now(),
    now()
  )
  on conflict (user_id) do update
    set question_id = excluded.question_id,
        answer_hash = excluded.answer_hash,
        updated_at = now();

  return jsonb_build_object('ok', true);
end;
$function$;

-- Drop the old 3-argument version so nothing can call the vulnerable signature.
drop function if exists public.set_security_answer(uuid, smallint, text);

-- Allow authenticated users to execute this directly (it enforces identity
-- internally via auth.uid(), so this is now safe to expose).
grant execute on function public.set_security_answer(smallint, text) to authenticated;
;
