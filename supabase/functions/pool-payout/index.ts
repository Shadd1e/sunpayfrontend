// supabase/functions/pool-payout/index.ts
// Cron (weekly/monthly — your call). Sweeps pool surplus above `target` to
// the business account via Flutterwave transfer. This is the ONLY outbound
// transfer left in the system now that merchant-withdraw is retired.
//
// STUB: the profit formula is still an open item (see spec §8.3). Wire in
// your real calculation before enabling this on a schedule — right now it
// only sweeps balance strictly above `pool_account.target`, with no concept
// of "profit" vs "just excess float." Do not point this at a live Flutterwave
// transfer call until the formula is confirmed.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY')!;
const PAYOUT_BANK_ACCOUNT = Deno.env.get('PAYOUT_BANK_ACCOUNT')!; // business settlement account
const PAYOUT_BANK_CODE = Deno.env.get('PAYOUT_BANK_CODE')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

Deno.serve(async (_req) => {
  return await withErrorCapture('pool-payout', undefined, async () => {
    const { data: pool } = await supabase.from('pool_account').select('*').eq('id', 1).single();
    if (!pool) return new Response(JSON.stringify({ ok: false, error: 'pool not found' }), { status: 500 });

    // TODO: replace with real profit formula (confirm with product/finance):
    //   e.g. SunCredits sold − VTPass cost − processing fees, over the period,
    //   NOT simply "whatever's above target" — that conflates float with profit.
    const surplus = Math.max(0, pool.balance - pool.target);

    if (surplus < 1) {
      await logStep({ fn: 'pool-payout', step: 'no_surplus', level: 'info', data: { balance: pool.balance, target: pool.target } });
      return new Response(JSON.stringify({ ok: true, payout: 0 }), { status: 200 });
    }

    await logStep({ fn: 'pool-payout', step: 'surplus_identified_awaiting_formula_confirmation', level: 'warn', data: { surplus, balance: pool.balance, target: pool.target } });

    // Intentionally NOT calling Flutterwave's transfer API yet — uncomment
    // once the profit formula above is confirmed and this has been tested
    // against Flutterwave's sandbox.
    //
    // const transferRes = await fetch('https://api.flutterwave.com/v3/transfers', {
    //   method: 'POST',
    //   headers: { Authorization: `Bearer ${FLW_SECRET_KEY}`, 'Content-Type': 'application/json' },
    //   body: JSON.stringify({
    //     account_bank: PAYOUT_BANK_CODE,
    //     account_number: PAYOUT_BANK_ACCOUNT,
    //     amount: surplus,
    //     currency: 'NGN',
    //     reference: `PAYOUT-${Date.now()}`,
    //     narration: 'SunPay pool payout',
    //   }),
    // });

    return new Response(JSON.stringify({ ok: true, payout: surplus, status: 'formula_not_confirmed_no_transfer_sent' }), { status: 200 });
  });
});
