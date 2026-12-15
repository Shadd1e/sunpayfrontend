// supabase/functions/process-referral/index.ts
// Unchanged core logic (self-referral + double-use guards were already
// solid). ADDED: a daily global cap on referral bonuses paid out, since
// referral SunCredits are minted for free and drain real pool cash once
// spent — uncapped, this is a direct route to draining the pool via fake
// accounts. This is a blunt first line of defense, not full fraud
// detection (phone/device verification would be a stronger follow-up).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const REFERRAL_BONUS = 100;
const DAILY_REFERRAL_PAYOUT_CAP = 20000; // = 100 referral pairs/day; tune to real volume

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const userClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } });

  return await withErrorCapture('process-referral', undefined, async () => {
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

    const { referral_code } = await req.json();
    if (!referral_code?.trim()) {
      return new Response(JSON.stringify({ error: 'referral_code is required' }), { status: 400, headers: cors });
    }

    // Daily payout cap — cheap circuit breaker against Sybil/fake-account farming.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from('transactions')
      .select('*', { count: 'exact', head: true })
      .eq('type', 'referral_bonus')
      .gte('created_at', since);
    const todaysPayout = (count ?? 0) * REFERRAL_BONUS;
    if (todaysPayout >= DAILY_REFERRAL_PAYOUT_CAP) {
      await logStep({ fn: 'process-referral', step: 'daily_cap_reached', level: 'error', user_id: user.id, data: { todaysPayout, cap: DAILY_REFERRAL_PAYOUT_CAP } });
      return new Response(JSON.stringify({ error: 'Referral bonuses temporarily paused, try again later' }), { status: 503, headers: cors });
    }

    const { data: selfCheck } = await supabase.from('profiles').select('id').eq('referral_code', referral_code.trim()).eq('id', user.id).single();
    if (selfCheck) {
      return new Response(JSON.stringify({ error: 'You cannot use your own referral code' }), { status: 400, headers: cors });
    }

    const { data: currentUser } = await supabase.from('profiles').select('referral_used').eq('id', user.id).single();
    if (currentUser?.referral_used) {
      return new Response(JSON.stringify({ error: 'You have already used a referral code' }), { status: 400, headers: cors });
    }

    const { data: referrer } = await supabase.from('profiles').select('id').eq('referral_code', referral_code.trim()).single();
    if (!referrer) {
      return new Response(JSON.stringify({ error: 'Invalid referral code' }), { status: 400, headers: cors });
    }

    const { error: creditNewErr } = await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: REFERRAL_BONUS });
    if (creditNewErr) {
      await logStep({ fn: 'process-referral', step: 'credit_new_user_failed', level: 'error', user_id: user.id, data: { message: creditNewErr.message } });
      throw new Error(`Failed to credit new user: ${creditNewErr.message}`);
    }

    const { error: creditRefErr } = await supabase.rpc('credit_wallet', { p_user_id: referrer.id, p_amount: REFERRAL_BONUS });
    if (creditRefErr) {
      await supabase.rpc('deduct_wallet', { p_user_id: user.id, p_amount: REFERRAL_BONUS });
      await logStep({ fn: 'process-referral', step: 'credit_referrer_failed_rolled_back', level: 'error', user_id: user.id, data: { referrerId: referrer.id, message: creditRefErr.message } });
      throw new Error(`Failed to credit referrer: ${creditRefErr.message}`);
    }

    const { data: newUserWallet } = await supabase.from('wallets').select('balance').eq('user_id', user.id).single();
    const { data: referrerWallet } = await supabase.from('wallets').select('balance').eq('user_id', referrer.id).single();
    const now = new Date().toISOString();

    const { error: txErr } = await supabase.from('transactions').insert([
      { user_id: user.id, type: 'referral_bonus', amount: REFERRAL_BONUS, direction: 'credit', balance_before: (newUserWallet?.balance ?? REFERRAL_BONUS) - REFERRAL_BONUS, balance_after: newUserWallet?.balance ?? REFERRAL_BONUS, note: 'Referral bonus — welcome reward', status: 'success', created_at: now },
      { user_id: referrer.id, type: 'referral_bonus', amount: REFERRAL_BONUS, direction: 'credit', balance_before: (referrerWallet?.balance ?? REFERRAL_BONUS) - REFERRAL_BONUS, balance_after: referrerWallet?.balance ?? REFERRAL_BONUS, note: 'Referral bonus — friend joined', status: 'success', created_at: now },
    ]);
    if (txErr) {
      await logStep({ fn: 'process-referral', step: 'transaction_insert_failed', level: 'error', user_id: user.id, data: { message: txErr.message } });
    }

    await supabase.from('profiles').update({ referral_used: true }).eq('id', user.id);
    await logStep({ fn: 'process-referral', step: 'completed', level: 'info', user_id: user.id, data: { referrerId: referrer.id, bonus: REFERRAL_BONUS } });

    return new Response(JSON.stringify({ success: true, bonus: REFERRAL_BONUS }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  });
});
