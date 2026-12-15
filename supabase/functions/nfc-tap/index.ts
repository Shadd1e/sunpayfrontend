// supabase/functions/nfc-tap/index.ts
// Called when a user initiates a car wash payment from the app.
// FIX: deduct SunCoins FIRST (atomic, reversible if it fails), THEN push
// seconds to the machine. The old order pushed time before confirming the
// user could pay, then tried to "un-push" negative seconds on failure —
// unreliable if the wash had already started, and gave free time away on
// any deduction failure. Now nothing physical happens until payment is
// confirmed, and if the machine push fails afterward, we refund the coins
// we already took instead of trying to claw back time from a machine.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CARWASH_BASE = Deno.env.get('CARWASH_API_BASE')!;
const CARWASH_SIGN = Deno.env.get('CARWASH_SIGN')!;
const DEFAULT_SECONDS_PER_COIN = 0.36;
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

async function pushSecondsToMachine(cardNo: string, seconds: number) {
  const res = await fetch(`${CARWASH_BASE}/card?sign=${CARWASH_SIGN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cardNo, duration: seconds }),
  });
  const json = await res.json();
  return json.code > 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Missing auth', { status: 401 });

  const userSupabase = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userSupabase.auth.getUser();
  if (authErr || !user) return new Response('Unauthorized', { status: 401 });

  const { coins } = await req.json();
  if (!coins || typeof coins !== 'number' || coins <= 0) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid coin amount' }), { status: 400 });
  }

  return await withErrorCapture('nfc-tap', undefined, async () => {
    const security = await assertCanTransact(supabase, user.id);
    if (!security.allowed) {
      await logStep({ fn: 'nfc-tap', step: 'security_blocked', level: 'warn', user_id: user.id, data: { code: security.result.code, error: security.error } });
      return securityDeniedResponse(security.result);
    }
    const { data: settingRow } = await supabase.from('settings').select('value').eq('key', 'seconds_per_coin').single();
    const SECONDS_PER_COIN = parseFloat(settingRow?.value ?? '') || DEFAULT_SECONDS_PER_COIN;

    const { data: card, error: cardErr } = await supabase.from('nfc_cards').select('card_no, is_frozen').eq('user_id', user.id).single();
    if (cardErr || !card) {
      return new Response(JSON.stringify({ ok: false, error: 'No NFC card linked to your account' }), { status: 404 });
    }
    if (card.is_frozen) {
      return new Response(JSON.stringify({ ok: false, error: 'Your card is frozen. Unfreeze it first.' }), { status: 403 });
    }

    const seconds = Math.floor(coins * SECONDS_PER_COIN);
    if (seconds < 1) {
      return new Response(JSON.stringify({ ok: false, error: 'Too few SunCoins for a wash' }), { status: 400 });
    }

    // ── FIX: deduct first ──────────────────────────────────────────────────
    const { data: result, error: deductErr } = await supabase.rpc('deduct_nfc_tap', {
      p_card_no: card.card_no, p_coins: coins, p_seconds: seconds,
    });
    if (deductErr || !result?.ok) {
      await logStep({ fn: 'nfc-tap', step: 'deduct_failed', level: 'warn', user_id: user.id, data: { coins, message: deductErr?.message ?? result?.error } });
      return new Response(JSON.stringify({ ok: false, error: result?.error ?? 'Insufficient balance' }), { status: 400 });
    }
    await logStep({ fn: 'nfc-tap', step: 'coins_deducted', level: 'info', user_id: user.id, data: { coins, seconds, reference: result.reference } });

    // ── Then, and only then, push time to the machine ──────────────────────
    const pushed = await pushSecondsToMachine(card.card_no, seconds);
    if (!pushed) {
      // Machine failed AFTER we already took payment -> refund the coins.
      await supabase.rpc('refund_nfc_tap', { p_card_no: card.card_no, p_coins: coins, p_reference: result.reference });
      await logStep({ fn: 'nfc-tap', step: 'machine_push_failed_refunded', level: 'error', user_id: user.id, data: { coins, seconds, reference: result.reference } });
      return new Response(JSON.stringify({ ok: false, error: 'Failed to communicate with car wash machine. You have been refunded.' }), { status: 502 });
    }

    await logStep({ fn: 'nfc-tap', step: 'seconds_pushed', level: 'info', user_id: user.id, data: { coins, seconds } });

    return new Response(JSON.stringify({
      ok: true, coins_spent: coins, seconds, new_balance: result.new_balance, reference: result.reference,
    }), { status: 200 });
  });
});
