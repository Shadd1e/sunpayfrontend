// supabase/functions/breet-topup/index.ts
// Initiates a Breet crypto top-up request.
// Returns a payment address/URL for the client to display.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const BREET_API_KEY = Deno.env.get('BREET_API_KEY');
const BREET_API_URL = Deno.env.get('BREET_API_URL') ?? 'https://api.breet.io/v1';
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);
Deno.serve(async (req)=>{
  if (req.method !== 'POST') return new Response('Method not allowed', {
    status: 405
  });
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Unauthorized', {
    status: 401
  });
  const token = authHeader.replace('Bearer ', '');
  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) return new Response('Unauthorized', {
    status: 401
  });
  const security = await assertCanTransact(supabase, user.id);
  if (!security.allowed) return securityDeniedResponse(security.result);

  const body = await req.json();
  const { amount_ngn, currency = 'USDT' } = body;
  if (!amount_ngn || amount_ngn < 100) {
    return new Response(JSON.stringify({
      error: 'Minimum top-up is ₦100'
    }), {
      status: 400
    });
  }
  // Create a Breet payment request
  const breetRes = await fetch(`${BREET_API_URL}/payments/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${BREET_API_KEY}`
    },
    body: JSON.stringify({
      amount: amount_ngn,
      currency,
      metadata: {
        user_id: user.id,
        tx_ref: `SUNPAY-BREET-${user.id}-${Date.now()}`,
        source: 'sunpay'
      },
      redirect_url: 'sunpay://topup-complete'
    })
  });
  if (!breetRes.ok) {
    const err = await breetRes.text();
    console.error('[breet-topup] Breet API error:', err);
    return new Response(JSON.stringify({
      error: 'Payment initiation failed'
    }), {
      status: 502
    });
  }
  const breetData = await breetRes.json();
  return new Response(JSON.stringify({
    payment_url: breetData.data?.payment_url,
    address: breetData.data?.address,
    crypto_amount: breetData.data?.crypto_amount,
    currency,
    expires_at: breetData.data?.expires_at,
    reference: breetData.data?.reference
  }), {
    headers: {
      'Content-Type': 'application/json'
    }
  });
});
