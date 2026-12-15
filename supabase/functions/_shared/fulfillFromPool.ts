// supabase/functions/_shared/fulfillFromPool.ts
// Shared "pool pays VTPass" logic used by flw-bill-webhook and
// crypto-bill-webhook, once their respective payment has already been
// verified and credited to the pool. NOT used by bill-pay-suncredits,
// which deducts a wallet first (see that function for the SunCredits path).
import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep } from './log.ts';
import { vtpassPurchase } from './vtpass.ts';

export async function fulfillFromPool(
  supabase: SupabaseClient,
  order: { order_ref: string; amount_ngn: number; service_id: string; billers_code: string | null; phone_or_meter: string; variation_code: string | null },
  fn: string,
) {
  // Hard pool-capacity check + debit, atomic
  try {
    await supabase.rpc('debit_pool', { p_order_ref: order.order_ref, p_amount: order.amount_ngn, p_type: 'vtpass_debit' });
  } catch (_e) {
    await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'paid', p_to_status: 'awaiting_pool', p_actor: fn });
    await logStep({ fn, step: 'pool_insufficient', level: 'error', order_ref: order.order_ref, data: { amount: order.amount_ngn } });
    return { status: 'awaiting_pool' as const };
  }

  await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'paid', p_to_status: 'fulfilling', p_actor: fn });

  const vtpassRequestId = `SP-${order.order_ref}`;
  const result = await vtpassPurchase({
    request_id: vtpassRequestId,
    serviceID: order.service_id,
    billersCode: order.billers_code ?? order.phone_or_meter,
    variation_code: order.variation_code ?? undefined,
    amount: order.amount_ngn,
    phone: order.phone_or_meter,
  });

  await supabase.from('bill_orders').update({ vtpass_request_id: vtpassRequestId }).eq('order_ref', order.order_ref);

  if (result.timedOut) {
    await logStep({ fn, step: 'vtpass_timeout', level: 'error', order_ref: order.order_ref });
    return { status: 'pending' as const }; // vtpass-status-reconcile resolves this
  }

  if (!result.ok || result.data?.content?.transactions?.status !== 'delivered') {
    await supabase.rpc('credit_pool', { p_order_ref: order.order_ref, p_amount: order.amount_ngn, p_type: 'vtpass_refund' });
    await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'fulfilling', p_to_status: 'failed', p_actor: fn, p_data: result.data });
    await logStep({ fn, step: 'vtpass_failed_pool_refunded', level: 'error', order_ref: order.order_ref, data: { response: result.data } });
    // NOTE: the user already paid real money (Flutterwave/crypto) for a
    // one-off bill — refunding the POOL is not the same as refunding the
    // USER. Whoever calls this must separately handle a user-facing refund
    // (flag for admin review) since there's no wallet to credit back here.
    return { status: 'failed' as const };
  }

  await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'fulfilling', p_to_status: 'fulfilled', p_actor: fn });
  await logStep({ fn, step: 'fulfilled', level: 'info', order_ref: order.order_ref, data: { amount: order.amount_ngn } });
  return { status: 'fulfilled' as const };
}
