// functions/checkout-confirm/index.ts
// Handles both Flutterwave webhook POSTs and direct frontend calls after card payment.
// Credits merchant wallets only after verifying with Flutterwave.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FLW_SECRET_KEY   = Deno.env.get('FLW_SECRET_KEY') ?? '';
const FLW_SECRET_HASH  = Deno.env.get('FLW_SECRET_HASH') ?? '';
const FLW_BASE         = 'https://api.flutterwave.com/v3';

const cors = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  try {
    const body    = await req.text();
    const payload = JSON.parse(body);

    // Determine if this is a Flutterwave webhook or a direct frontend call
    const isWebhook = !!req.headers.get('verif-hash');

    if (isWebhook) {
      // Hard-check: reject if FLW_SECRET_HASH is not configured or doesn't match.
      // An empty FLW_SECRET_HASH must NOT pass — that would let anyone forge a webhook.
      const hashHeader = req.headers.get('verif-hash');
      if (!FLW_SECRET_HASH || hashHeader !== FLW_SECRET_HASH) {
        return new Response(JSON.stringify({ error: 'Invalid hash' }), {
          status: 401, headers: cors,
        });
      }

      // Only handle successful charges
      if (payload.event !== 'charge.completed') {
        return new Response(JSON.stringify({ received: true }), { headers: cors });
      }

      const txData = payload.data;
      if (txData.status !== 'successful') {
        return new Response(JSON.stringify({ received: true }), { headers: cors });
      }

      await processPayment({
        supabase,
        txRef:         txData.tx_ref,
        flwTxId:       txData.id,
        amount:        txData.charged_amount,
        currency:      txData.currency,
        paymentType:   txData.payment_type,
        customerEmail: txData.customer?.email ?? '',
      });

      return new Response(JSON.stringify({ received: true }), { headers: cors });
    }

    // Direct call from frontend after card payment
    const { tx_ref, flw_tx_id, merchant_sunpay_id, amount } = payload;

    if (!tx_ref || !flw_tx_id) {
      return new Response(JSON.stringify({ error: 'tx_ref and flw_tx_id required' }), {
        status: 400, headers: cors,
      });
    }

    // Verify with Flutterwave
    const verifyRes  = await fetch(`${FLW_BASE}/transactions/${flw_tx_id}/verify`, {
      headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` },
    });
    const verifyJson = await verifyRes.json();

    if (verifyJson.data?.status !== 'successful') {
      return new Response(JSON.stringify({ error: 'Payment not confirmed by Flutterwave' }), {
        status: 400, headers: cors,
      });
    }

    const confirmedAmount = verifyJson.data.charged_amount;

    // Guard: only credit if tx_ref not already processed
    const { data: existing } = await supabase
      .from('checkout_payments')
      .select('id, status')
      .eq('tx_ref', tx_ref)
      .single();

    if (existing?.status === 'credited') {
      return new Response(JSON.stringify({ ok: true, already_processed: true }), { headers: cors });
    }

    await processPayment({
      supabase,
      txRef:            tx_ref,
      flwTxId:          flw_tx_id,
      amount:           confirmedAmount,
      currency:         'NGN',
      paymentType:      verifyJson.data.payment_type,
      customerEmail:    verifyJson.data.customer?.email ?? '',
      merchantSunpayId: merchant_sunpay_id,
    });

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});

async function processPayment({
  supabase,
  txRef,
  flwTxId,
  amount,
  currency,
  paymentType,
  customerEmail,
  merchantSunpayId,
}: {
  supabase: ReturnType<typeof createClient>;
  txRef: string;
  flwTxId: number;
  amount: number;
  currency: string;
  paymentType: string;
  customerEmail: string;
  merchantSunpayId?: string;
}) {
  const sunpayId = merchantSunpayId;

  if (!sunpayId) {
    // Log without crediting — webhook path may not have merchant context
    await supabase.from('checkout_payments').upsert({
      tx_ref:         txRef,
      flw_tx_id:      String(flwTxId),
      amount,
      currency,
      payment_type:   paymentType,
      customer_email: customerEmail,
      status:         'confirmed',
      confirmed_at:   new Date().toISOString(),
    });
    return;
  }

  // Look up merchant
  const { data: merchant } = await supabase
    .from('profiles')
    .select('id, business_name')
    .eq('sunpay_id', sunpayId)
    .single();

  if (!merchant) return;

  // Idempotency check
  const { data: existing } = await supabase
    .from('checkout_payments')
    .select('id, status')
    .eq('tx_ref', txRef)
    .single();

  if (existing?.status === 'credited') return;

  // Credit merchant wallet (1 SC = ₦1)
  const scAmount = amount;
  await supabase.rpc('credit_wallet', { p_user_id: merchant.id, p_amount: scAmount });


  // Get balance for transaction record
  const { data: merchantWallet } = await supabase
    .from('wallets')
    .select('balance')
    .eq('user_id', merchant.id)
    .single();

  const balAfter  = merchantWallet?.balance ?? 0;
  const balBefore = balAfter - scAmount;

  await supabase.from('transactions').insert({
    user_id:        merchant.id,
    type:           'qr_payment',
    amount:         scAmount,
    direction:      'credit',
    balance_before: balBefore,
    balance_after:  balAfter,
    note:           `QR payment via ${paymentType}`,
    reference:      txRef,
    status:         'success',
  });

  // Record checkout payment
  await supabase.from('checkout_payments').upsert({
    tx_ref:         txRef,
    flw_tx_id:      String(flwTxId),
    merchant_id:    merchant.id,
    amount,
    currency,
    payment_type:   paymentType,
    customer_email: customerEmail,
    status:         'credited',
    confirmed_at:   new Date().toISOString(),
  });
}
