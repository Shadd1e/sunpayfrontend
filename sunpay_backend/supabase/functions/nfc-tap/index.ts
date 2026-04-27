// supabase/functions/nfc-tap/index.ts
// Called when a user initiates a car wash payment from the app.
// 1. Checks card is linked + not frozen
// 2. Converts SunCoins → seconds
// 3. Pushes seconds to car wash machine API
// 4. Deducts SunCoins via atomic DB function
// 5. Returns result to app

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Car wash machine API
const CARWASH_BASE    = Deno.env.get('CARWASH_API_BASE')!;   // http://v26.chapi-overall.skymii.com/openapi
const CARWASH_SIGN    = Deno.env.get('CARWASH_SIGN')!;        // sign token from machine provider

const DEFAULT_SECONDS_PER_COIN = 0.36;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

async function getCardBalance(cardNo: string): Promise<number | null> {
  const res = await fetch(`${CARWASH_BASE}/card?cardNo=${cardNo}&sign=${CARWASH_SIGN}`);
  const json = await res.json();
  if (json.code > 0) return json.data as number; // balance in seconds
  return null;
}

async function pushSecondsToMachine(cardNo: string, seconds: number): Promise<boolean> {
  const res = await fetch(`${CARWASH_BASE}/card?sign=${CARWASH_SIGN}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ cardNo, duration: seconds }),
  });
  const json = await res.json();
  return json.code > 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // Auth
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Missing auth', { status: 401 });

  const userSupabase = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error: authErr } = await userSupabase.auth.getUser();
  if (authErr || !user) return new Response('Unauthorized', { status: 401 });

  const { coins } = await req.json(); // how many SunCoins the user wants to spend

  if (!coins || typeof coins !== 'number' || coins <= 0) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid coin amount' }), { status: 400 });
  }

  // Read conversion rate from settings table, fall back to default
  const { data: settingRow } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'seconds_per_coin')
    .single();
  const SECONDS_PER_COIN = parseFloat(settingRow?.value ?? '') || DEFAULT_SECONDS_PER_COIN;

  // Get user's linked NFC card
  const { data: card, error: cardErr } = await supabase
    .from('nfc_cards')
    .select('card_no, is_frozen')
    .eq('user_id', user.id)
    .single();

  if (cardErr || !card) {
    return new Response(
      JSON.stringify({ ok: false, error: 'No NFC card linked to your account' }),
      { status: 404 }
    );
  }

  if (card.is_frozen) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Your card is frozen. Unfreeze it first.' }),
      { status: 403 }
    );
  }

  // Convert coins → seconds
  const seconds = Math.floor(coins * SECONDS_PER_COIN);
  if (seconds < 1) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Too few SunCoins for a wash' }),
      { status: 400 }
    );
  }

  // Push time to machine
  const pushed = await pushSecondsToMachine(card.card_no, seconds);

  if (!pushed) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Failed to communicate with car wash machine. Try again.' }),
      { status: 502 }
    );
  }

  // Deduct SunCoins atomically
  const { data: result, error: deductErr } = await supabase.rpc('deduct_nfc_tap', {
    p_card_no: card.card_no,
    p_coins:   coins,
    p_seconds: seconds,
  });

  if (deductErr || !result?.ok) {
    // Seconds already pushed to machine — attempt rollback
    await pushSecondsToMachine(card.card_no, -seconds).catch(() => null);
    return new Response(
      JSON.stringify({ ok: false, error: result?.error ?? 'Deduction failed. Time reversed.' }),
      { status: 400 }
    );
  }

  return new Response(
    JSON.stringify({
      ok:          true,
      coins_spent: coins,
      seconds:     seconds,
      new_balance: result.new_balance,
      reference:   result.reference,
    }),
    { status: 200 }
  );
});
