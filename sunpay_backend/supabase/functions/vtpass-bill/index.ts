// supabase/functions/vtpass-bill/index.ts
// Handles: airtime, electricity, cable TV, data
// Deducts SunCoins first, then calls VTPass.
// On VTPass failure: refunds SunCoins.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VTPASS_KEY      = Deno.env.get('VTPASS_API_KEY')!;
const VTPASS_PK       = Deno.env.get('VTPASS_PUBLIC_KEY')!;
const VTPASS_SK       = Deno.env.get('VTPASS_SECRET_KEY')!;
const VTPASS_BASE     = 'https://api-service.vtpass.com/api'; // use sandbox for testing

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

// Map tx type from service_id prefix
function getTxType(serviceId: string): string {
  if (serviceId.includes('airtime'))     return 'airtime';
  if (serviceId.includes('electric'))    return 'electricity';
  if (serviceId.includes('dstv') ||
      serviceId.includes('gotv') ||
      serviceId.includes('startimes'))   return 'cable_tv';
  return 'data';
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

  const {
    service_id,   // e.g. "mtn-airtime", "ikeja-electric", "dstv"
    variation_code, // plan code for data/cable
    amount,       // ₦ = SunCoins
    phone,        // beneficiary phone
    billersCode,  // meter number or smartcard number (for electricity/cable)
  } = await req.json();

  if (!service_id || !amount || !phone) {
    return new Response(JSON.stringify({ ok: false, error: 'Missing required fields' }), { status: 400 });
  }

  const coins = Math.floor(amount); // SunCoins = ₦ 1:1

  // Get wallet
  const { data: wallet } = await supabase
    .from('wallets')
    .select('balance')
    .eq('user_id', user.id)
    .single();

  if (!wallet) return new Response(JSON.stringify({ ok: false, error: 'Wallet not found' }), { status: 404 });
  if (wallet.balance < coins) {
    return new Response(JSON.stringify({ ok: false, error: 'Insufficient SunCoins balance' }), { status: 400 });
  }

  const balBefore = wallet.balance;
  const balAfter  = balBefore - coins;
  const txRef     = `SUNPAY-VT-${user.id.slice(0, 8)}-${Date.now()}`;
  const txType    = getTxType(service_id);

  // Deduct first
  await supabase
    .from('wallets')
    .update({ balance: balAfter, updated_at: new Date().toISOString() })
    .eq('user_id', user.id);

  // Pending transaction log
  const { data: txRow } = await supabase
    .from('transactions')
    .insert({
      user_id:        user.id,
      type:           txType,
      status:         'pending',
      amount:         coins,
      direction:      'debit',
      balance_before: balBefore,
      balance_after:  balAfter,
      reference:      txRef,
      metadata:       { service_id, phone, billersCode },
    })
    .select('id')
    .single();

  // Call VTPass
  const vtBody: Record<string, unknown> = {
    request_id:     txRef,
    serviceID:      service_id,
    amount,
    phone,
  };
  if (billersCode)    vtBody.billersCode    = billersCode;
  if (variation_code) vtBody.variation_code = variation_code;

  let vtRes: Response;
  let vtJson: any;

  try {
    vtRes = await fetch(`${VTPASS_BASE}/pay`, {
      method:  'POST',
      headers: {
        'api-key':    VTPASS_KEY,
        'public-key': VTPASS_PK,
        'secret-key': VTPASS_SK,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(vtBody),
    });
    vtJson = await vtRes.json();
  } catch (e) {
    // Network error — refund and fail
    await supabase.from('wallets').update({ balance: balBefore }).eq('user_id', user.id);
    await supabase.from('transactions').update({ status: 'failed' }).eq('id', txRow?.id);
    return new Response(JSON.stringify({ ok: false, error: 'VTPass unreachable. Refunded.' }), { status: 502 });
  }

  const vtCode = vtJson?.code;
  const success = vtCode === '000' || vtCode === '099';

  if (!success) {
    // VTPass failed — refund SunCoins
    await supabase.from('wallets').update({ balance: balBefore }).eq('user_id', user.id);
    await supabase.from('transactions')
      .update({ status: 'failed', metadata: { service_id, phone, vtpass_response: vtJson } })
      .eq('id', txRow?.id);

    return new Response(
      JSON.stringify({ ok: false, error: vtJson?.response_description ?? 'VTPass payment failed. Refunded.' }),
      { status: 400 }
    );
  }

  // Success — update transaction
  await supabase.from('transactions')
    .update({
      status: 'success',
      metadata: { service_id, phone, billersCode, vtpass_ref: vtJson?.requestId, vtpass_response: vtJson },
    })
    .eq('id', txRow?.id);

  return new Response(
    JSON.stringify({
      ok:          true,
      reference:   txRef,
      new_balance: balAfter,
      vtpass:      vtJson?.content ?? {},
    }),
    { status: 200 }
  );
});
