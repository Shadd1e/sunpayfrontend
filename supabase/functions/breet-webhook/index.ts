// supabase/functions/breet-webhook/index.ts
// GENERAL WALLET TOPUP via Breet crypto — NOT a bill payment.
// Bill payments via crypto use crypto-bill-webhook, which credits the pool.
// No merchant logic here — merchants are retired.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { secretMatches } from '../_shared/webhookAuth.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BREET_WEBHOOK_SECRET = Deno.env.get('BREET_WEBHOOK_SECRET') ?? '';
const BREET_API_KEY = Deno.env.get('BREET_API_KEY')!;
const BREET_API_URL = Deno.env.get('BREET_API_URL') ?? 'https://api.breet.io/v1';
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const sig = req.headers.get('x-breet-signature');
  if (!secretMatches(sig, BREET_WEBHOOK_SECRET)) {
    await logStep({ fn: 'breet-webhook', step: 'unauthorized', level: 'warn' });
    return new Response('Unauthorized', { status: 401 });
  }

  const body = await req.json();
  const { event, data } = body;
  const reference = data?.reference;

  return await withErrorCapture('breet-webhook', reference, async () => {
    if (event !== 'payment.completed' || data?.status !== 'successful') {
      await logStep({ fn: 'breet-webhook', step: 'ignored_event', level: 'info', order_ref: reference, data: { event, status: data?.status } });
      return new Response(JSON.stringify({ ok: true, msg: 'ignored' }), { status: 200 });
    }

    const amountNgn = Math.floor(data.amount_ngn);
    const userId = data.metadata?.user_id;
    if (!reference || !userId || !amountNgn) {
      await logStep({ fn: 'breet-webhook', step: 'bad_payload', level: 'error', order_ref: reference, data: { hasUserId: !!userId, amountNgn } });
      return new Response('Bad payload', { status: 400 });
    }

    const { data: existing } = await supabase.from('topup_refs').select('processed').eq('flw_ref', reference).single();
    if (existing?.processed) {
      await logStep({ fn: 'breet-webhook', step: 'duplicate_ignored', level: 'info', order_ref: reference, user_id: userId });
      return new Response(JSON.stringify({ ok: true, msg: 'already processed' }), { status: 200 });
    }

    const verifyRes = await fetch(`${BREET_API_URL}/payments/${reference}`, { headers: { Authorization: `Bearer ${BREET_API_KEY}` } });
    if (!verifyRes.ok) {
      await logStep({ fn: 'breet-webhook', step: 'verify_request_failed', level: 'error', order_ref: reference, user_id: userId });
      return new Response('Verification failed', { status: 400 });
    }
    const verify = await verifyRes.json();
    if (verify.data?.status !== 'successful') {
      await logStep({ fn: 'breet-webhook', step: 'verify_not_confirmed', level: 'error', order_ref: reference, user_id: userId, data: { verified: verify.data } });
      return new Response('Not confirmed', { status: 400 });
    }

    const { data: wallet, error: walletErr } = await supabase.from('wallets').select('balance').eq('user_id', userId).single();
    if (walletErr || !wallet) {
      await logStep({ fn: 'breet-webhook', step: 'wallet_not_found', level: 'error', order_ref: reference, user_id: userId, data: { amountNgn } });
      return new Response('Wallet not found', { status: 404 });
    }

    const newBalance = wallet.balance + amountNgn;
    const { error: updateErr } = await supabase.from('wallets').update({ balance: newBalance, updated_at: new Date().toISOString() }).eq('user_id', userId);
    if (updateErr) {
      await logStep({ fn: 'breet-webhook', step: 'wallet_update_failed', level: 'error', order_ref: reference, user_id: userId, data: { message: updateErr.message } });
      return new Response('Wallet update failed', { status: 500 });
    }

    const { error: txErr } = await supabase.from('transactions').insert({
      user_id: userId, type: 'topup', status: 'success', amount: amountNgn, direction: 'credit',
      balance_before: wallet.balance, balance_after: newBalance, reference,
      description: `Crypto top-up via Breet (${data.currency ?? 'crypto'})`, created_at: new Date().toISOString(),
    });
    if (txErr) {
      await logStep({ fn: 'breet-webhook', step: 'transaction_log_insert_failed', level: 'error', order_ref: reference, user_id: userId, data: { message: txErr.message } });
    }

    // FIX: previously omitted user_id/amount from this upsert, leaving them
    // null — now recorded properly for reconciliation.
    await supabase.from('topup_refs').upsert({ flw_ref: reference, user_id: userId, amount: amountNgn, processed: true, created_at: new Date().toISOString() });
    await logStep({ fn: 'breet-webhook', step: 'credited', level: 'info', order_ref: reference, user_id: userId, data: { amountNgn, newBalance } });

    const { data: profileData } = await supabase.from('profiles').select('push_token').eq('id', userId).single();
    if (profileData?.push_token) {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: profileData.push_token, title: 'Top Up Successful 🎉', body: `₦${amountNgn.toLocaleString()} SunCoins added to your balance.`, sound: 'default' }),
      });
    }

    return new Response(JSON.stringify({ ok: true, new_balance: newBalance }), { headers: { 'Content-Type': 'application/json' } });
  });
});
