// supabase/functions/bill-pay-suncredits/index.ts
// Fulfills a bill_orders row where pay_method = 'suncredits'.
// deduct wallet -> debit pool -> call VTPass -> mark fulfilled.
// Every step refunds what it took if a later step fails.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';
import { vtpassPurchase } from '../_shared/vtpass.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const { order_ref } = await req.json();
  if (!order_ref) return new Response(JSON.stringify({ error: 'order_ref is required' }), { status: 400, headers: cors });

  return await withErrorCapture('bill-pay-suncredits', order_ref, async () => {
    const security = await assertCanTransact(supabase, user.id);
    if (!security.allowed) {
      await logStep({ fn: 'bill-pay-suncredits', step: 'security_blocked', level: 'warn', order_ref, user_id: user.id, data: { code: security.result.code, error: security.error } });
      return securityDeniedResponse(security.result, cors);
    }
    const { data: order } = await supabase.from('bill_orders').select('*').eq('order_ref', order_ref).single();

    if (!order || order.user_id !== user.id) {
      return new Response(JSON.stringify({ error: 'Order not found' }), { status: 404, headers: cors });
    }
    if (order.pay_method !== 'suncredits') {
      return new Response(JSON.stringify({ error: 'This order is not a SunCredits order' }), { status: 400, headers: cors });
    }
    if (new Date(order.quote_expires_at) < new Date()) {
      await logStep({ fn: 'bill-pay-suncredits', step: 'quote_expired', level: 'warn', order_ref, user_id: user.id });
      return new Response(JSON.stringify({ error: 'Quote expired, please request a new one' }), { status: 410, headers: cors });
    }

    // Atomic: quoted -> paid. If this doesn't match, someone already acted on this order.
    const transitioned = await supabase.rpc('transition_bill_order', {
      p_order_ref: order_ref, p_from_status: 'quoted', p_to_status: 'paid',
      p_actor: 'bill-pay-suncredits',
    });
    if (!transitioned.data?.order_ref) {
      await logStep({ fn: 'bill-pay-suncredits', step: 'transition_rejected_already_processed', level: 'warn', order_ref, user_id: user.id });
      return new Response(JSON.stringify({ error: 'Order already processed' }), { status: 409, headers: cors });
    }

    // Deduct wallet
    const { error: deductErr } = await supabase.rpc('deduct_wallet', { p_user_id: user.id, p_amount: order.amount_ngn });
    if (deductErr) {
      await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'paid', p_to_status: 'failed', p_actor: 'bill-pay-suncredits', p_note: 'wallet deduction failed' });
      await logStep({ fn: 'bill-pay-suncredits', step: 'wallet_deduct_failed', level: 'warn', order_ref, user_id: user.id, data: { message: deductErr.message } });
      return new Response(JSON.stringify({ error: 'Insufficient balance' }), { status: 402, headers: cors });
    }
    await logStep({ fn: 'bill-pay-suncredits', step: 'wallet_deducted', level: 'info', order_ref, user_id: user.id, data: { amount: order.amount_ngn } });

    // Hard pool-capacity check + debit, atomic
    let poolDebited = false;
    try {
      await supabase.rpc('debit_pool', { p_order_ref: order_ref, p_amount: order.amount_ngn, p_type: 'vtpass_debit' });
      poolDebited = true;
    } catch (e: any) {
      // Pool can't cover it -> refund wallet, park for retry, page admin
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: order.amount_ngn });
      await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'paid', p_to_status: 'awaiting_pool', p_actor: 'bill-pay-suncredits' });
      await logStep({ fn: 'bill-pay-suncredits', step: 'pool_insufficient', level: 'error', order_ref, user_id: user.id, data: { amount: order.amount_ngn } });
      return new Response(JSON.stringify({ error: 'High demand right now — we\'ll retry automatically shortly.' }), { status: 503, headers: cors });
    }

    await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'paid', p_to_status: 'fulfilling', p_actor: 'bill-pay-suncredits' });

    // Call VTPass
    const vtpassRequestId = `SP-${order_ref}`;
    const result = await vtpassPurchase({
      request_id: vtpassRequestId,
      serviceID: order.service_id,
      billersCode: order.billers_code ?? order.phone_or_meter,
      variation_code: order.variation_code ?? undefined,
      amount: order.amount_ngn,
      phone: order.phone_or_meter,
    });

    await supabase.from('bill_orders').update({ vtpass_request_id: vtpassRequestId }).eq('order_ref', order_ref);

    if (result.timedOut) {
      // Leave in 'fulfilling' — vtpass-status-reconcile will resolve this via requery, not a guess.
      await logStep({ fn: 'bill-pay-suncredits', step: 'vtpass_timeout', level: 'error', order_ref, user_id: user.id });
      return new Response(JSON.stringify({ status: 'pending', message: 'Processing — check back shortly' }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    if (!result.ok || result.data?.content?.transactions?.status !== 'delivered') {
      // Definitive failure -> refund both wallet and pool
      await supabase.rpc('credit_pool', { p_order_ref: order_ref, p_amount: order.amount_ngn, p_type: 'vtpass_refund' });
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: order.amount_ngn });
      await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'fulfilling', p_to_status: 'failed', p_actor: 'bill-pay-suncredits', p_data: result.data });
      await logStep({ fn: 'bill-pay-suncredits', step: 'vtpass_failed_refunded', level: 'error', order_ref, user_id: user.id, data: { response: result.data } });
      return new Response(JSON.stringify({ error: 'Purchase failed, you have been refunded' }), { status: 502, headers: cors });
    }

    await supabase.rpc('transition_bill_order', { p_order_ref: order_ref, p_from_status: 'fulfilling', p_to_status: 'fulfilled', p_actor: 'bill-pay-suncredits' });
    await logStep({ fn: 'bill-pay-suncredits', step: 'fulfilled', level: 'info', order_ref, user_id: user.id, data: { amount: order.amount_ngn } });

    return new Response(JSON.stringify({ status: 'fulfilled', order_ref }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  });
});
