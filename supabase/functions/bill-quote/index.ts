// supabase/functions/bill-quote/index.ts
// Step 1 of every bill purchase, regardless of payment method.
// Creates a locked bill_orders row: verifies meter/smartcard for electricity/
// cable, locks a crypto rate if paying with crypto, and soft-checks the pool
// before any money moves.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VTPASS_BASE = Deno.env.get('VTPASS_BASE_URL') ?? 'https://vtpass.com/api';
const VTPASS_USER = Deno.env.get('VTPASS_USERNAME')!;
const VTPASS_PASS = Deno.env.get('VTPASS_PASSWORD')!;
const BREET_API_KEY = Deno.env.get('BREET_API_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const QUOTE_TTL_MS = 10 * 60 * 1000; // 10 min

function vtpassAuth() {
  return 'Basic ' + btoa(`${VTPASS_USER}:${VTPASS_PASS}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const order_ref = `BILL-${crypto.randomUUID()}`;

  return await withErrorCapture('bill-quote', order_ref, async () => {
    const security = await assertCanTransact(supabase, user.id);
    if (!security.allowed) {
      await logStep({ fn: 'bill-quote', step: 'security_blocked', level: 'warn', order_ref, user_id: user.id, data: { code: security.result.code, error: security.error } });
      return securityDeniedResponse(security.result, cors);
    }

    const body = await req.json();
    const {
      service_type,      // 'airtime' | 'data' | 'electricity' | 'cable_tv'
      service_id,         // vtpass serviceID e.g. 'mtn', 'ikeja-electric', 'dstv'
      phone_or_meter,
      variation_code,
      billers_code,
      amount_ngn,
      pay_method,         // 'suncredits' | 'flutterwave' | 'crypto'
      crypto_currency,    // required if pay_method === 'crypto'
    } = body;

    if (!service_type || !service_id || !phone_or_meter || !amount_ngn || !pay_method) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), { status: 400, headers: cors });
    }
    if (!Number.isInteger(amount_ngn) || amount_ngn < 1) {
      return new Response(JSON.stringify({ error: 'amount_ngn must be a positive integer' }), { status: 400, headers: cors });
    }

    await logStep({ fn: 'bill-quote', step: 'started', level: 'info', order_ref, user_id: user.id, data: { service_type, pay_method, amount_ngn } });

    // ── Step 1: verify meter/smartcard for electricity/cable ──────────────
    let verified_name: string | null = null;
    if (service_type === 'electricity' || service_type === 'cable_tv') {
      try {
        const verifyRes = await fetch(`${VTPASS_BASE}/merchant-verify`, {
          method: 'POST',
          headers: { Authorization: vtpassAuth(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ billersCode: billers_code ?? phone_or_meter, serviceID: service_id }),
        });
        const verifyData = await verifyRes.json();
        if (verifyData.code !== '000' || !verifyData.content?.Customer_Name) {
          await logStep({ fn: 'bill-quote', step: 'meter_verify_failed', level: 'warn', order_ref, user_id: user.id, data: { service_id } });
          return new Response(JSON.stringify({ error: 'Could not verify meter/smartcard number' }), { status: 400, headers: cors });
        }
        verified_name = verifyData.content.Customer_Name;
        await logStep({ fn: 'bill-quote', step: 'meter_verified', level: 'info', order_ref, user_id: user.id, data: { verified_name } });
      } catch (e: any) {
        await logStep({ fn: 'bill-quote', step: 'meter_verify_error', level: 'error', order_ref, user_id: user.id, data: { message: e.message } });
        return new Response(JSON.stringify({ error: 'Verification service unavailable, try again shortly' }), { status: 502, headers: cors });
      }
    }

    // ── Step 2: lock a crypto rate if needed ───────────────────────────────
    let locked_rate: number | null = null;
    if (pay_method === 'crypto') {
      if (!crypto_currency) {
        return new Response(JSON.stringify({ error: 'crypto_currency is required for crypto payments' }), { status: 400, headers: cors });
      }
      try {
        const rateRes = await fetch(`https://api.breet.co/v1/rates?currency=${crypto_currency}&fiat=NGN`, {
          headers: { Authorization: `Bearer ${BREET_API_KEY}` },
        });
        const rateData = await rateRes.json();
        locked_rate = rateData?.data?.rate;
        if (!locked_rate) throw new Error('No rate returned');
        await logStep({ fn: 'bill-quote', step: 'crypto_rate_locked', level: 'info', order_ref, user_id: user.id, data: { crypto_currency, locked_rate } });
      } catch (e: any) {
        await logStep({ fn: 'bill-quote', step: 'crypto_rate_fetch_failed', level: 'error', order_ref, user_id: user.id, data: { message: e.message } });
        return new Response(JSON.stringify({ error: 'Could not fetch a live rate, try again shortly' }), { status: 502, headers: cors });
      }
    }

    // ── Step 3: soft pool-capacity check (reject obviously-doomed orders early) ─
    if (pay_method !== 'suncredits') {
      const { data: pool } = await supabase.from('pool_account').select('balance').eq('id', 1).single();
      if (pool && pool.balance < amount_ngn) {
        await logStep({ fn: 'bill-quote', step: 'soft_pool_check_failed', level: 'warn', order_ref, user_id: user.id, data: { poolBalance: pool.balance, amount_ngn } });
        return new Response(JSON.stringify({ error: 'Temporarily unavailable due to high demand. Please try again shortly.' }), { status: 503, headers: cors });
      }
    }

    // ── Step 4: create the locked order ────────────────────────────────────
    const quote_expires_at = new Date(Date.now() + QUOTE_TTL_MS).toISOString();
    const { data: order, error: createErr } = await supabase.rpc('create_bill_order', {
      p_order_ref: order_ref,
      p_user_id: user.id,
      p_service_type: service_type,
      p_service_id: service_id,
      p_phone_or_meter: phone_or_meter,
      p_variation_code: variation_code ?? null,
      p_billers_code: billers_code ?? null,
      p_amount_ngn: amount_ngn,
      p_pay_method: pay_method,
      p_crypto_currency: crypto_currency ?? null,
      p_locked_rate: locked_rate,
      p_quote_expires_at: quote_expires_at,
      p_verified_name: verified_name,
    });

    if (createErr) {
      await logStep({ fn: 'bill-quote', step: 'order_create_failed', level: 'error', order_ref, user_id: user.id, data: { message: createErr.message } });
      return new Response(JSON.stringify({ error: 'Could not create order' }), { status: 500, headers: cors });
    }

    await logStep({ fn: 'bill-quote', step: 'order_created', level: 'info', order_ref, user_id: user.id });

    return new Response(JSON.stringify({
      order_ref, verified_name, locked_rate, quote_expires_at, amount_ngn,
    }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  });
});
