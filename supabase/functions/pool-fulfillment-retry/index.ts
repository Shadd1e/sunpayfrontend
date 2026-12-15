// supabase/functions/pool-fulfillment-retry/index.ts
// Cron (every ~5 min). Retries orders parked in 'awaiting_pool' once the
// pool has recovered. Gives up after 60 min and requires manual admin
// resolution — capped so a broken order doesn't retry forever unattended.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { fulfillFromPool } from '../_shared/fulfillFromPool.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const RETRY_CAP_MS = 60 * 60 * 1000; // 60 min — confirmed default, adjust if needed

Deno.serve(async (_req) => {
  return await withErrorCapture('pool-fulfillment-retry', undefined, async () => {
    const { data: stuck } = await supabase.from('bill_orders').select('*').eq('status', 'awaiting_pool');
    if (!stuck?.length) return new Response(JSON.stringify({ ok: true, retried: 0 }), { status: 200 });

    const { data: pool } = await supabase.from('pool_account').select('balance').eq('id', 1).single();

    let retried = 0, expired = 0;
    for (const order of stuck) {
      const age = Date.now() - new Date(order.created_at).getTime();

      if (age > RETRY_CAP_MS) {
        // Give up auto-retrying; page admin exactly once per order, not every cron run.
        const { data: alreadyFlagged } = await supabase
          .from('bill_order_events')
          .select('id')
          .eq('order_ref', order.order_ref)
          .eq('note', 'retry_cap_exceeded_needs_manual_review')
          .limit(1);
        if (!alreadyFlagged?.length) {
          await supabase.from('bill_order_events').insert({
            order_ref: order.order_ref, from_status: 'awaiting_pool', to_status: 'awaiting_pool',
            actor: 'pool-fulfillment-retry', note: 'retry_cap_exceeded_needs_manual_review',
          });
          await logStep({ fn: 'pool-fulfillment-retry', step: 'retry_cap_exceeded', level: 'error', order_ref: order.order_ref, data: { ageMinutes: Math.round(age / 60000) } });
        }
        expired++;
        continue;
      }

      if (pool && pool.balance >= order.amount_ngn) {
        // For suncredits orders, wallet was already deducted — this retry only
        // re-attempts the pool debit + VTPass call, same as fulfillFromPool does
        // for flw/crypto orders. Transition back to 'paid' first so fulfillFromPool's
        // 'paid' -> 'fulfilling' guard applies uniformly.
        const back = await supabase.rpc('transition_bill_order', {
          p_order_ref: order.order_ref, p_from_status: 'awaiting_pool', p_to_status: 'paid', p_actor: 'pool-fulfillment-retry',
        });
        if (back.data?.order_ref) {
          await fulfillFromPool(supabase, order, 'pool-fulfillment-retry');
          retried++;
        }
      }
    }

    await logStep({ fn: 'pool-fulfillment-retry', step: 'run_complete', level: 'info', data: { retried, expired, checked: stuck.length } });
    return new Response(JSON.stringify({ ok: true, retried, expired }), { status: 200 });
  });
});
