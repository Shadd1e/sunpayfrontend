-- Remove the standalone tier column added earlier: it duplicated
-- get_user_trust_tier() and could drift out of sync / be spoofed.
-- get_user_trust_tier() (backed by identity_verifications, verified by
-- Prembly for NIN/BVN) remains the single source of truth for tier.
alter table public.profiles drop column if exists tier;

-- ============================================================
-- 1. Trust tier: drop the facial verification requirement.
--    Tier 2 now only requires NIN or BVN verified (via Prembly).
--    Self-serve: no admin approval step, this just reflects
--    whatever identity_verifications already says.
-- ============================================================
create or replace function public.get_user_trust_tier(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email_confirmed boolean := false;
  v_nin_verified boolean := false;
  v_bvn_verified boolean := false;
begin
  if p_user_id is null then
    return 0;
  end if;

  select (email_confirmed_at is not null)
    into v_email_confirmed
    from auth.users
   where id = p_user_id;

  if not found or not v_email_confirmed then
    return 0;
  end if;

  select
    nin_status = 'verified',
    bvn_status = 'verified'
    into v_nin_verified, v_bvn_verified
    from public.identity_verifications
   where user_id = p_user_id;

  if v_nin_verified or v_bvn_verified then
    return 2;
  end if;

  return 1;
end;
$function$;

-- ============================================================
-- 2. Risk classification: safe / risky / high.
--    Amount-based, plus a light velocity check (3+ transactions
--    over ₦50,000 in the last hour bumps straight to high).
--    Deliberately simple — this is a flag, not a fraud engine.
-- ============================================================
create or replace function public.classify_transaction_risk(
  p_user_id uuid,
  p_amount integer
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_recent_large_count integer;
begin
  select count(*)
    into v_recent_large_count
    from public.transactions
   where user_id = p_user_id
     and direction = 'debit'
     and amount > 50000
     and created_at > now() - interval '1 hour';

  if p_amount > 300000 or v_recent_large_count >= 3 then
    return 'high';
  elsif p_amount >= 50000 then
    return 'risky';
  else
    return 'safe';
  end if;
end;
$function$;

-- ============================================================
-- 3. Transaction gate: tier caps + risk-based security question
--    challenge. Tier 1 = ₦500,000 per transaction AND ₦500,000
--    per day. Tier 2 = no cap. High-risk transactions require a
--    correct Sunpay Secure answer before proceeding.
-- ============================================================
create or replace function public.assert_user_can_transact(
  p_user_id uuid,
  p_amount integer default null,
  p_security_answer text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_suspended boolean;
  v_tier integer;
  v_daily_total integer;
  v_risk text;
  v_question_id smallint;
  v_question text;
  v_answer_hash text;
begin
  if p_user_id is null then
    raise exception 'user_id_required';
  end if;

  select suspended into v_suspended
    from public.profiles
   where id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'profile_not_found');
  end if;

  if coalesce(v_suspended, false) then
    return jsonb_build_object(
      'ok', false,
      'code', 'transactions_suspended',
      'message', 'Transactions are temporarily suspended on this account.'
    );
  end if;

  v_tier := public.get_user_trust_tier(p_user_id);

  -- Amount is optional for callers that only want a suspension/tier check
  -- (kept backward compatible with existing callers passing no amount).
  if p_amount is not null then

    if v_tier < 2 and p_amount > 500000 then
      return jsonb_build_object(
        'ok', false,
        'code', 'tier_limit_exceeded',
        'message', 'This exceeds your Tier 1 limit of ₦500,000 per transaction. Upgrade to Tier 2 for unlimited transactions.',
        'trust_tier', v_tier
      );
    end if;

    if v_tier < 2 then
      select coalesce(sum(amount), 0)
        into v_daily_total
        from public.transactions
       where user_id = p_user_id
         and direction = 'debit'
         and status in ('success', 'completed')
         and created_at >= date_trunc('day', now());

      if v_daily_total + p_amount > 500000 then
        return jsonb_build_object(
          'ok', false,
          'code', 'daily_limit_exceeded',
          'message', 'This would exceed your Tier 1 daily limit of ₦500,000. Upgrade to Tier 2 for unlimited transactions.',
          'trust_tier', v_tier
        );
      end if;
    end if;

    v_risk := public.classify_transaction_risk(p_user_id, p_amount);

    if v_risk = 'high' then
      select usa.question_id, sq.question, usa.answer_hash
        into v_question_id, v_question, v_answer_hash
        from public.user_security_answers usa
        join public.security_questions sq on sq.id = usa.question_id
       where usa.user_id = p_user_id;

      if not found then
        return jsonb_build_object(
          'ok', false,
          'code', 'security_setup_required',
          'message', 'For your security, set up Sunpay Secure before continuing with this transaction.',
          'trust_tier', v_tier,
          'risk_level', v_risk
        );
      end if;

      if p_security_answer is null then
        return jsonb_build_object(
          'ok', false,
          'code', 'security_answer_required',
          'message', 'This transaction needs extra verification.',
          'trust_tier', v_tier,
          'risk_level', v_risk,
          'question_id', v_question_id,
          'question', v_question
        );
      end if;

      if crypt(lower(trim(p_security_answer)), v_answer_hash) != v_answer_hash then
        insert into public.security_events (user_id, event_type, reason, actor_type)
        values (p_user_id, 'security_answer_incorrect', 'High-risk transaction security answer mismatch', 'system');

        return jsonb_build_object(
          'ok', false,
          'code', 'security_answer_incorrect',
          'message', 'That answer doesn''t match. Please try again.',
          'trust_tier', v_tier,
          'risk_level', v_risk
        );
      end if;
    end if;

    if v_risk in ('high') or (v_risk = 'risky' and p_amount > 200000) then
      insert into public.security_events (user_id, event_type, reason, actor_type, metadata)
      values (
        p_user_id,
        'high_risk_transaction_flagged',
        'Amount-and/or-velocity based risk flag',
        'system',
        jsonb_build_object('amount', p_amount, 'risk_level', v_risk)
      );
    end if;

    return jsonb_build_object(
      'ok', true,
      'trust_tier', v_tier,
      'risk_level', v_risk
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'trust_tier', v_tier
  );
end;
$function$;

-- ============================================================
-- 4. Helper to set/update a user's Sunpay Secure question+answer.
--    Answer is bcrypt-hashed via pgcrypto, never stored in plaintext.
-- ============================================================
create or replace function public.set_security_answer(
  p_user_id uuid,
  p_question_id smallint,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_question_id not in (select id from public.security_questions where active) then
    return jsonb_build_object('ok', false, 'code', 'invalid_question');
  end if;

  if p_answer is null or length(trim(p_answer)) < 2 then
    return jsonb_build_object('ok', false, 'code', 'answer_too_short');
  end if;

  insert into public.user_security_answers (user_id, question_id, answer_hash, created_at, updated_at)
  values (
    p_user_id,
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
;
