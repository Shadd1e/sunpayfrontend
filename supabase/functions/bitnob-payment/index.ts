import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL      = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const BITNOB_API_KEY    = Deno.env.get('BITNOB_API_KEY') ?? '';
const BITNOB_BASE_URL   = Deno.env.get('BITNOB_ENV') === 'live'
  ? 'https://api.bitnob.co'
  : 'https://sandboxapi.bitnob.co';

// Approximate exchange rates (SunCoin = ₦1)
// Crypto amounts are calculated from NGN equivalent
const USD_TO_NGN = 1600;

const CURRENCY_CONFIG: Record<string, { label: string; minUSD: number }> = {
  USDT_TRON: { label: 'USDT (Tron)',    minUSD: 1 },
  USDT_ETH:  { label: 'USDT (ERC-20)', minUSD: 1 },
  USDC:      { label: 'USDC',          minUSD: 1 },
  BTC:       { label: 'Bitcoin',       minUSD: 1 },
  ETH:       { label: 'Ethereum',      minUSD: 1 },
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

    const { suncoins_amount, merchant_id, currency } = await req.json();

    if (!suncoins_amount || !merchant_id || !currency || !CURRENCY_CONFIG[currency]) {
      return new Response(JSON.stringify({ error: 'suncoins_amount, merchant_id, and valid currency required' }), {
        status: 400, headers: cors,
      });
    }

    const ngnAmount  = suncoins_amount; // 1 SC = ₦1
    const usdAmount  = ngnAmount / USD_TO_NGN;
    const reference  = `CRYPTO-${user.id.slice(0, 8)}-${Date.now()}`;
    const expiresAt  = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // Map currency to Bitnob network/asset
    const bitnobCurrency = currency.startsWith('USDT_') ? 'USDT'
      : currency === 'USDC' ? 'USDC'
      : currency === 'BTC'  ? 'BTC'
      : 'ETH';
    const bitnobNetwork = currency === 'USDT_TRON' ? 'TRON'
      : currency === 'USDT_ETH' ? 'ETHEREUM'
      : currency === 'USDC' ? 'ETHEREUM'
      : currency === 'BTC' ? 'BITCOIN'
      : 'ETHEREUM';

    // Generate address via Bitnob
    const bitnobRes = await fetch(`${BITNOB_BASE_URL}/api/v1/addresses/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${BITNOB_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customerEmail: `${user.id}@sunpay.internal`,
        label: reference,
        currency: bitnobCurrency,
        network: bitnobNetwork,
      }),
    });

    const bitnobJson = await bitnobRes.json();
    if (!bitnobJson.status || !bitnobJson.data?.address) {
      return new Response(JSON.stringify({ error: bitnobJson.message ?? 'Failed to generate address' }), {
        status: 400, headers: cors,
      });
    }

    const address = bitnobJson.data.address;

    // Save crypto transaction record
    await supabase.from('crypto_transactions').insert({
      reference,
      user_id: user.id,
      merchant_id,
      currency,
      suncoins_amount,
      ngn_amount: ngnAmount,
      usd_amount: usdAmount,
      address,
      status: 'pending',
      expires_at: expiresAt,
    });

    return new Response(JSON.stringify({
      reference,
      address,
      currency,
      usd_amount: usdAmount,
      expires_at: expiresAt,
    }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
