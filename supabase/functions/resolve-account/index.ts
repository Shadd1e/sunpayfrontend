import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { bank_code, account_number } = await req.json();

    if (!bank_code || !account_number || account_number.length !== 10) {
      return new Response(JSON.stringify({ error: 'bank_code and 10-digit account_number required' }), {
        status: 400, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    const res = await fetch('https://api.flutterwave.com/v3/accounts/resolve', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ account_number, account_bank: bank_code }),
    });

    const json = await res.json();

    if (json.status !== 'success') {
      return new Response(JSON.stringify({ error: json.message ?? 'Account not found' }), {
        status: 400, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ data: { account_name: json.data.account_name } }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
