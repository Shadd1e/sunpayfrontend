// supabase/functions/pool-vtpass-balance-check/index.ts
// Cron (every ~30 min). VTPass has NO API to receive funds automatically —
// topping it up is a manual bank-transfer + "Payment Notification" process
// on vtpass.com. This function cannot fix a low balance; it can only detect
// one early and page a human before it becomes a customer-facing outage.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { vtpassBalance } from '../_shared/vtpass.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

Deno.serve(async (_req) => {
  return await withErrorCapture('pool-vtpass-balance-check', undefined, async () => {
    const [realBalance, poolRow] = await Promise.all([
      vtpassBalance(),
      supabase.from('pool_account').select('*').eq('id', 1).single(),
    ]);

    if (realBalance == null) {
      await logStep({ fn: 'pool-vtpass-balance-check', step: 'balance_check_failed', level: 'error' });
      return new Response(JSON.stringify({ ok: false }), { status: 502 });
    }

    const pool = poolRow.data;
    await logStep({
      fn: 'pool-vtpass-balance-check', step: 'checked', level: 'info',
      data: { vtpassRealBalance: realBalance, internalPoolBalance: pool?.balance, threshold: pool?.threshold },
    });

    if (realBalance < (pool?.threshold ?? 0)) {
      // level=error -> reaches Sentry -> route this alert rule to Slack/PagerDuty.
      await logStep({
        fn: 'pool-vtpass-balance-check', step: 'vtpass_balance_low_needs_manual_topup', level: 'error',
        data: { vtpassRealBalance: realBalance, threshold: pool?.threshold, message: 'Manual bank transfer + Payment Notification required on vtpass.com' },
      });
    }

    return new Response(JSON.stringify({ ok: true, vtpassRealBalance: realBalance }), { status: 200 });
  });
});
