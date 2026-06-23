import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL      = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const VTPASS_API_KEY    = Deno.env.get('VTPASS_API_KEY') ?? '';
const VTPASS_PUBLIC_KEY = Deno.env.get('VTPASS_PUBLIC_KEY') ?? '';
const VTPASS_SECRET_KEY = Deno.env.get('VTPASS_SECRET_KEY') ?? '';

const VTPASS_BASE = Deno.env.get('VTPASS_ENV') === 'live'
  ? 'https://api-service.vtpass.com/api'
  : 'https://sandbox.vtpass.com/api';

const vtpassHeaders = {
  'api-key':    VTPASS_API_KEY,
  'public-key': VTPASS_PUBLIC_KEY,
  'secret-key': VTPASS_SECRET_KEY,
  'Content-Type': 'application/json',
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const userClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: authHeader } },
  });

  try {
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

    const body = await req.json();
    const { action, service_id, phone, amount, billersCode, variation_code } = body;

    // ── GET VARIATIONS ───────────────────────────────────────────────────────
    if (action === 'get-variations') {
      if (!service_id) {
        return new Response(JSON.stringify({ error: 'service_id required' }), { status: 400, headers: cors });
      }
      const vRes = await fetch(`${VTPASS_BASE}/service-variations?serviceID=${service_id}`, {
        headers: vtpassHeaders,
      });
      const vJson = await vRes.json();
      return new Response(JSON.stringify(vJson), {
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    // ── PAY ──────────────────────────────────────────────────────────────────
    const coins = Math.floor(Number(amount));
    if (!service_id || !phone || !coins || coins <= 0) {
      return new Response(JSON.stringify({ error: 'service_id, phone, and amount required' }), {
        status: 400, headers: cors,
      });
    }

    // Atomic deduction — raises exception on insufficient balance
    const { error: deductErr } = await supabase.rpc('deduct_wallet', {
      p_user_id: user.id,
      p_amount: coins,
    });
    if (deductErr) {
      const msg = deductErr.message ?? '';
      const isInsufficient = msg.toLowerCase().includes('insufficient') || msg.includes('balance');
      return new Response(
        JSON.stringify({ error: isInsufficient ? 'Insufficient balance' : 'Wallet deduction failed' }),
        { status: 400, headers: cors },
      );
    }

    // Collision-safe reference
    const reference = `VTP-${crypto.randomUUID()}`;

    const vtpassRes = await fetch(`${VTPASS_BASE}/pay`, {
      method: 'POST',
      headers: vtpassHeaders,
      body: JSON.stringify({
        request_id: reference,
        serviceID: service_id,
        phone,
        amount: coins,
        ...(billersCode    ? { billersCode }    : {}),
        ...(variation_code ? { variation_code } : {}),
      }),
    });

    const vtpassJson = await vtpassRes.json();

    const delivered =
      vtpassJson.code === '000' ||
      vtpassJson.content?.transactions?.status === 'delivered';

    if (!delivered) {
      // VTPass failed — refund immediately
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: coins });
      return new Response(
        JSON.stringify({ error: vtpassJson.response_description ?? 'Payment failed. Your balance has been refunded.' }),
        { status: 400, headers: cors },
      );
    }

    // Map service_id to tx_type enum
    const txType = service_id.includes('airtime')
      ? 'airtime'
      : service_id.includes('electric')
      ? 'electricity'
      : service_id.includes('dstv') || service_id.includes('gotv') || service_id.includes('startimes')
      ? 'cable_tv'
      : 'data';

    // Fetch current balance (already deducted) to derive balance_before
    const { data: walletAfter } = await supabase
      .from('wallets')
      .select('balance')
      .eq('user_id', user.id)
      .single();

    const balanceAfter  = walletAfter?.balance ?? 0;
    const balanceBefore = balanceAfter + coins;

    const { error: txErr } = await supabase.from('transactions').insert({
      user_id:        user.id,
      type:           txType,
      amount:         coins,
      direction:      'debit',
      balance_before: balanceBefore,
      balance_after:  balanceAfter,
      reference,
      note:           `${service_id} — ${phone}`,
      status:         'success',
    });

    if (txErr) {
      console.error('[vtpass-bill] transaction insert error:', txErr.message);
    }

    return new Response(JSON.stringify({ success: true, reference, data: vtpassJson }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });

  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});