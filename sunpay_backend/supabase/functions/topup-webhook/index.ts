// supabase/functions/topup-webhook/index.ts
// Flutterwave POSTs here after a successful payment.
// Verifies, credits SunCoins, logs transaction.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_HASH = Deno.env.get('FLW_SECRET_HASH')!;
const FLW_SECRET_KEY  = Deno.env.get('FLW_SECRET_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // Verify it's genuinely from Flutterwave
  const hash = req.headers.get('verif-hash');
  if (hash !== FLW_SECRET_HASH) return new Response('Unauthorized', { status: 401 });

  const body = await req.json();
  const { event, data } = body;

  if (event !== 'charge.completed' || data?.status !== 'successful') {
    return new Response(JSON.stringify({ ok: true, msg: 'ignored' }), { status: 200 });
  }

  const flwRef = data.flw_ref as string;
  const txRef  = data.tx_ref as string;   // format: SUNPAY-{userId}-{timestamp}
  const amount = Math.floor(data.amount as number); // ₦ amount = SunCoins 1:1

  // Idempotency check — never double-credit
  const { data: existing } = await supabase
    .from('topup_refs')
    .select('processed')
    .eq('flw_ref', flwRef)
    .single();

  if (existing?.processed) {
    return new Response(JSON.stringify({ ok: true, msg: 'already processed' }), { status: 200 });
  }

  // Verify with Flutterwave directly (never trust the webhook payload alone)
  const verifyRes = await fetch(`https://api.flutterwave.com/v3/transactions/${data.id}/verify`, {
    headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` },
  });
  const verify = await verifyRes.json();

  if (verify.data?.status !== 'successful' || verify.data?.amount < amount) {
    return new Response('Verification failed', { status: 400 });
  }

  // Extract userId from tx_ref: SUNPAY-{userId}-{timestamp}
  const userId = txRef.split('-')[1];
  if (!userId) return new Response('Bad tx_ref format', { status: 400 });

  // Get wallet
  const { data: wallet, error: walletFetchErr } = await supabase
    .from('wallets')
    .select('balance')
    .eq('user_id', userId)
    .single();

  if (walletFetchErr || !wallet) return new Response('Wallet not found', { status: 404 });

  const balBefore = wallet.balance;
  const balAfter  = balBefore + amount;

  // Credit wallet
  await supabase
    .from('wallets')
    .update({ balance: balAfter, updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  // Log transaction
  await supabase.from('transactions').insert({
    user_id:        userId,
    type:           'topup',
    status:         'success',
    amount,
    direction:      'credit',
    balance_before: balBefore,
    balance_after:  balAfter,
    reference:      flwRef,
    metadata:       { flw_ref: flwRef, tx_ref: txRef, channel: data.payment_type },
  });

  // Mark ref as processed
  await supabase.from('topup_refs').upsert({
    flw_ref:   flwRef,
    user_id:   userId,
    amount,
    processed: true,
  });

  return new Response(JSON.stringify({ ok: true, credited: amount }), { status: 200 });
});
