// supabase/functions/initiate-topup/index.ts
// Builds a Flutterwave payment link server-side and returns it to the client.
// The client sends { amount } only — tx_ref, redirect_url, and all secrets
// are set here so they cannot be tampered with client-side.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON    = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_KEY   = Deno.env.get('FLW_SECRET_KEY')!;

const cors = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // ── Auth guard ──────────────────────────────────────────────────────────────
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
  // ────────────────────────────────────────────────────────────────────────────

  try {
    const { amount } = await req.json();

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return new Response(JSON.stringify({ error: 'amount must be a positive number' }), {
        status: 400, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    // Fetch the user's email and profile for the payment payload
    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('full_name, phone')
      .eq('id', user.id)
      .single();

    const tx_ref = `SUNPAY-${user.id}-${Date.now()}`;

    const flwPayload = {
      tx_ref,
      amount,
      currency:     'NGN',
      redirect_url: 'sunpay://topup-complete',
      customer: {
        email:       user.email,
        name:        profile?.full_name ?? '',
        phonenumber: profile?.phone ?? '',
      },
      meta: {
        user_id: user.id,
      },
      customizations: {
        title: 'SunPay Top-Up',
        logo:  'https://ndvwrdunisfhvospvufo.supabase.co/storage/v1/object/public/assets/icon.png',
      },
    };

    const res = await fetch('https://api.flutterwave.com/v3/payments', {
      method:  'POST',
      headers: {
        Authorization:  `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(flwPayload),
    });

    const json = await res.json();

    if (json.status !== 'success' || !json.data?.link) {
      console.error('[initiate-topup] FLW error:', json);
      return new Response(JSON.stringify({ error: json.message ?? 'Failed to create payment link' }), {
        status: 502, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ link: json.data.link, tx_ref }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
