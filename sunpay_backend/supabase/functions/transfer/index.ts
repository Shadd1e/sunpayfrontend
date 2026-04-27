// supabase/functions/transfer/index.ts
// Authenticated endpoint — calls the atomic transfer_suncoins DB function.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // Verify JWT — get calling user
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Missing auth', { status: 401 });

  const userSupabase = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error: authErr } = await userSupabase.auth.getUser();
  if (authErr || !user) return new Response('Unauthorized', { status: 401 });

  const { recipient_sunpay_id, amount, note } = await req.json();

  if (!recipient_sunpay_id || !amount) {
    return new Response(JSON.stringify({ ok: false, error: 'Missing fields' }), { status: 400 });
  }

  if (typeof amount !== 'number' || amount <= 0) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid amount' }), { status: 400 });
  }

  // Resolve recipient sunpay_id → uuid
  const { data: recipient, error: recipientErr } = await supabase
    .from('profiles')
    .select('id, full_name, sunpay_id')
    .eq('sunpay_id', recipient_sunpay_id.toUpperCase())
    .single();

  if (recipientErr || !recipient) {
    return new Response(
      JSON.stringify({ ok: false, error: 'No SunPay account found for that ID' }),
      { status: 404 }
    );
  }

  if (recipient.id === user.id) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Cannot transfer to yourself' }),
      { status: 400 }
    );
  }

  // Call atomic DB function
  const { data: result, error: transferErr } = await supabase.rpc('transfer_suncoins', {
    p_sender_id:    user.id,
    p_recipient_id: recipient.id,
    p_amount:       amount,
    p_note:         note ?? null,
  });

  if (transferErr) {
    return new Response(JSON.stringify({ ok: false, error: transferErr.message }), { status: 500 });
  }

  if (!result.ok) {
    return new Response(JSON.stringify(result), { status: 400 });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      reference:   result.reference,
      new_balance: result.new_balance,
      recipient: {
        name:       recipient.full_name,
        sunpay_id:  recipient.sunpay_id,
      },
    }),
    { status: 200 }
  );
});
