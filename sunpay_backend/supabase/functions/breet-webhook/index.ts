// supabase/functions/breet-webhook/index.ts
// Receives Breet payment confirmation webhook.
// Verifies, credits SunCoins to user wallet, logs transaction.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL       = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET    = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BREET_WEBHOOK_SECRET = Deno.env.get('BREET_WEBHOOK_SECRET')!;
const BREET_API_KEY      = Deno.env.get('BREET_API_KEY')!;
const BREET_API_URL      = Deno.env.get('BREET_API_URL') ?? 'https://api.breet.io/v1';

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // Verify webhook signature
  const sig = req.headers.get('x-breet-signature');
  if (sig !== BREET_WEBHOOK_SECRET) {
    console.warn('[breet-webhook] Invalid signature');
    return new Response('Unauthorized', { status: 401 });
  }

  const body = await req.json();
  const { event, data } = body;

  if (event !== 'payment.completed' || data?.status !== 'successful') {
    return new Response(JSON.stringify({ ok: true, msg: 'ignored' }), { status: 200 });
  }

  const reference = data.reference as string;
  const amountNgn = Math.floor(data.amount_ngn as number);
  const userId    = data.metadata?.user_id as string;

  if (!reference || !userId || !amountNgn) {
    return new Response('Bad payload', { status: 400 });
  }

  // Idempotency check
  const { data: existing } = await supabase
    .from('topup_refs')
    .select('processed')
    .eq('flw_ref', reference)
    .single();

  if (existing?.processed) {
    return new Response(JSON.stringify({ ok: true, msg: 'already processed' }), { status: 200 });
  }

  // Verify with Breet directly
  const verifyRes = await fetch(`${BREET_API_URL}/payments/${reference}`, {
    headers: { 'Authorization': `Bearer ${BREET_API_KEY}` },
  });

  if (!verifyRes.ok) {
    console.error('[breet-webhook] Verification failed for', reference);
    return new Response('Verification failed', { status: 400 });
  }

  const verify = await verifyRes.json();
  if (verify.data?.status !== 'successful') {
    return new Response('Not confirmed', { status: 400 });
  }

  // Fetch wallet
  const { data: wallet, error: walletErr } = await supabase
    .from('wallets')
    .select('balance')
    .eq('user_id', userId)
    .single();

  if (walletErr || !wallet) {
    console.error('[breet-webhook] Wallet not found for', userId);
    return new Response('Wallet not found', { status: 404 });
  }

  const newBalance = (wallet.balance as number) + amountNgn;

  // Credit wallet
  const { error: updateErr } = await supabase
    .from('wallets')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  if (updateErr) {
    console.error('[breet-webhook] Wallet update error:', updateErr);
    return new Response('Wallet update failed', { status: 500 });
  }

  // Log transaction
  await supabase.from('transactions').insert({
    user_id:     userId,
    type:        'topup',
    amount:      amountNgn,
    description: `Crypto top-up via Breet (${data.currency ?? 'crypto'})`,
    created_at:  new Date().toISOString(),
  });

  // Mark as processed
  await supabase.from('topup_refs').upsert({
    flw_ref:    reference,
    processed:  true,
    created_at: new Date().toISOString(),
  });

  // Send push notification
  const { data: profileData } = await supabase
    .from('profiles')
    .select('push_token')
    .eq('id', userId)
    .single();

  if (profileData?.push_token) {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to:    profileData.push_token,
        title: 'Top Up Successful 🎉',
        body:  `₦${amountNgn.toLocaleString()} SunCoins added to your balance.`,
        sound: 'default',
      }),
    });
  }

  return new Response(JSON.stringify({ ok: true, new_balance: newBalance }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
