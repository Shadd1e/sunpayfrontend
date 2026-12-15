// supabase/functions/crypto-bill-webhook/index.ts
// Breet webhook for a ONE-OFF bill payment via crypto (not a general wallet
// topup — that's still handled by breet-webhook, unchanged).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { secretMatches } from '../_shared/webhookAuth.ts';
import { fulfillFromPool } from '../_shared/fulfillFromPool.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BREET_WEBHOOK_SECRET = Deno.env.get('BREET_WEBHOOK_SECRET') ?? '';
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Acceptable slippage between the locked quote and what Breet actually
// confirms was received, before we treat it as under/over-payment.
const SLIPPAGE_TOLERANCE = 0.01; // 1%

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const sig = req.headers.get('x-breet-signature');
  if (!secretMatches(sig, BREET_WEBHOOK_SECRET)) {
    await logStep({ fn: 'crypto-bill-webhook', step: 'unauthorized', level: 'warn' });
    return new Response('Unauthorized', { status: 401 });
  }

  const body = await req.json();
  const { event, data } = body;
  const order_ref = data?.reference; // BILL-<uuid>, set as the Breet payment reference at quote time

  return await withErrorCapture('crypto-bill-webhook', order_ref, async () => {
    if (event !== 'payment.confirmed') {
      await logStep({ fn: 'crypto-bill-webhook', step: 'ignored_event', level: 'info', order_ref, data: { event } });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    const { data: order } = await supabase.from('bill_orders').select('*').eq('order_ref', order_ref).single();
    if (!order) {
      await logStep({ fn: 'crypto-bill-webhook', step: 'order_not_found', level: 'error', order_ref });
      return new Response('Order not found', { status: 404 });
    }
    if (order.pay_method !== 'crypto') {
      await logStep({ fn: 'crypto-bill-webhook', step: 'wrong_pay_method', level: 'error', order_ref });
      return new Response('Pay method mismatch', { status: 400 });
    }
    if (order.status === 'quoted' && new Date() > new Date(order.quote_expires_at)) {
      // Payment arrived after the locked quote expired — the rate may no
      // longer be fair to either side. Flag for manual review rather than
      // silently fulfilling at a stale rate.
      await logStep({ fn: 'crypto-bill-webhook', step: 'payment_after_quote_expiry', level: 'error', order_ref, data: { receivedAmount: data.amount_ngn_equivalent } });
      await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'quoted', p_to_status: 'awaiting_pool', p_actor: 'crypto-bill-webhook', p_note: 'paid after quote expiry, needs manual review' });
      return new Response(JSON.stringify({ ok: true, msg: 'flagged for review' }), { status: 200 });
    }

    // Idempotency
    const transitioned = await supabase.rpc('transition_bill_order', {
      p_order_ref: order_ref, p_from_status: 'quoted', p_to_status: 'paid', p_actor: 'crypto-bill-webhook',
    });
    if (!transitioned.data?.order_ref) {
      await logStep({ fn: 'crypto-bill-webhook', step: 'duplicate_webhook_ignored', level: 'info', order_ref });
      return new Response(JSON.stringify({ ok: true, msg: 'already processed' }), { status: 200 });
    }

    // Reconcile received amount against the LOCKED quote, not a fresh rate.
    const expectedNgn = order.amount_ngn;
    const receivedNgn = Number(data.amount_ngn_equivalent);
    const diff = (receivedNgn - expectedNgn) / expectedNgn;

    await supabase.from('bill_orders').update({ provider_ref: data.reference }).eq('order_ref', order_ref);

    if (diff < -SLIPPAGE_TOLERANCE) {
      // Underpaid beyond tolerance -> do not fulfill, hold for admin/refund.
      await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'paid', p_to_status: 'awaiting_pool', p_actor: 'crypto-bill-webhook', p_note: 'underpaid' });
      await logStep({ fn: 'crypto-bill-webhook', step: 'underpaid', level: 'error', order_ref, data: { expectedNgn, receivedNgn } });
      return new Response(JSON.stringify({ ok: true, msg: 'underpaid, held for review' }), { status: 200 });
    }

    // Pool gets credited for what was actually received; fulfillment still
    // only draws amount_ngn (the quoted price) regardless of any overpay.
    await supabase.rpc('credit_pool', { p_order_ref: order_ref, p_amount: Math.floor(receivedNgn), p_type: 'crypto_bill_topup' });
    await logStep({ fn: 'crypto-bill-webhook', step: 'pool_credited', level: 'info', order_ref, data: { receivedNgn } });

    if (diff > SLIPPAGE_TOLERANCE) {
      // Overpaid beyond tolerance -> credit the difference to the user's
      // SunCredits wallet as a courtesy credit. CONFIRM this policy before
      // relying on it — flagged as an open item in the spec.
      const overpay = Math.floor(receivedNgn - expectedNgn);
      await supabase.rpc('credit_wallet', { p_user_id: order.user_id, p_amount: overpay });
      await logStep({ fn: 'crypto-bill-webhook', step: 'overpaid_credited_as_suncredits', level: 'warn', order_ref, user_id: order.user_id, data: { overpay } });
    }

    const outcome = await fulfillFromPool(supabase, order, 'crypto-bill-webhook');

    return new Response(JSON.stringify({ ok: true, outcome: outcome.status }), { status: 200 });
  });
});
