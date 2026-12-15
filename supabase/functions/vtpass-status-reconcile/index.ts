// supabase/functions/vtpass-status-reconcile/index.ts
// Cron (every ~5 min). A VTPass request that timed out on OUR side may have
// still succeeded on THEIRS. Never assume failure from a timeout — always
// ask VTPass directly via requery before refunding or retrying.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { vtpassRequery } from '../_shared/vtpass.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const STUCK_THRESHOLD_MS = 2 * 60 * 1000; // 2 min in 'fulfilling' with a request_id = worth checking

Deno.serve(async (_req) => {
  return await withErrorCapture('vtpass-status-reconcile', undefined, async () => {
    const { data: stuck } = await supabase
      .from('bill_orders')
      .select('*')
      .eq('status', 'fulfilling')
      .not('vtpass_request_id', 'is', null);

    if (!stuck?.length) return new Response(JSON.stringify({ ok: true, checked: 0 }), { status: 200 });

    let resolved = 0;
    for (const order of stuck) {
      const age = Date.now() - new Date(order.created_at).getTime();
      if (age < STUCK_THRESHOLD_MS) continue;

      const result = await vtpassRequery(order.vtpass_request_id);
      const status = result?.content?.transactions?.status;

      if (status === 'delivered') {
        await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'fulfilling', p_to_status: 'fulfilled', p_actor: 'vtpass-status-reconcile', p_note: 'confirmed via requery' });
        await logStep({ fn: 'vtpass-status-reconcile', step: 'resolved_delivered', level: 'info', order_ref: order.order_ref });
        resolved++;
      } else if (status === 'failed' || status === 'reversed') {
        await supabase.rpc('credit_pool', { p_order_ref: order.order_ref, p_amount: order.amount_ngn, p_type: 'vtpass_refund' });
        if (order.pay_method === 'suncredits') {
          await supabase.rpc('credit_wallet', { p_user_id: order.user_id, p_amount: order.amount_ngn });
        }
        await supabase.rpc('transition_bill_order', { p_order_ref: order.order_ref, p_from_status: 'fulfilling', p_to_status: 'failed', p_actor: 'vtpass-status-reconcile', p_note: 'confirmed failed via requery' });
        await logStep({ fn: 'vtpass-status-reconcile', step: 'resolved_failed_refunded', level: 'warn', order_ref: order.order_ref });
        resolved++;
      } else {
        // Still genuinely pending on VTPass's side — leave it, check again next run.
        await logStep({ fn: 'vtpass-status-reconcile', step: 'still_pending', level: 'info', order_ref: order.order_ref, data: { vtpassStatus: status } });
      }
    }

    return new Response(JSON.stringify({ ok: true, checked: stuck.length, resolved }), { status: 200 });
  });
});
