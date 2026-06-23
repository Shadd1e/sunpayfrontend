import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FLW_SECRET_KEY   = Deno.env.get('FLW_SECRET_KEY') ?? '';

const MIN_WITHDRAWAL = 5000;
const FEE_RATE       = 0.01; // 1%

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

    // Verify merchant role
    const { data: prof } = await supabase
      .from('profiles')
      .select('role, bank_code, account_number, account_name, bank_name')
      .eq('id', user.id)
      .single();
    if (!prof || prof.role !== 'merchant') {
      return new Response(JSON.stringify({ error: 'Merchant account required' }), { status: 403, headers: cors });
    }
    if (!prof.account_number) {
      return new Response(JSON.stringify({ error: 'No bank details on file' }), { status: 400, headers: cors });
    }

    const body = await req.json();
    // FIX M-6: Coerce to integer server-side
    const amount = Math.floor(Number(body.amount));
    if (!amount || amount < MIN_WITHDRAWAL) {
      return new Response(
        JSON.stringify({ error: `Minimum withdrawal is ${MIN_WITHDRAWAL} SunCoins` }),
        { status: 400, headers: cors },
      );
    }

    // Check for pending withdrawal
    const { data: pending } = await supabase
      .from('withdrawals')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .limit(1)
      .single();
    if (pending) {
      return new Response(JSON.stringify({ error: 'You already have a pending withdrawal' }), { status: 400, headers: cors });
    }

    // FIX H-1: Collision-safe reference
    const reference = `WD-${crypto.randomUUID()}`;

    const fee = Math.round(amount * FEE_RATE);
    const net = amount - fee;

    // FIX C-1 / C-2: Atomic deduction — check error before proceeding
    const { error: deductErr } = await supabase.rpc('deduct_wallet', {
      p_user_id: user.id,
      p_amount: amount,
    });
    if (deductErr) {
      const msg = deductErr.message ?? '';
      const isInsufficient = msg.toLowerCase().includes('insufficient') || msg.includes('balance');
      return new Response(
        JSON.stringify({ error: isInsufficient ? 'Insufficient balance' : 'Wallet deduction failed' }),
        { status: 400, headers: cors },
      );
    }

    // FIX H-2d / L-5: Include all required schema fields; amount positive + direction debit
    const { error: txErr } = await supabase.from('transactions').insert({
      user_id:     user.id,
      type:        'withdrawal',
      amount,
      direction:   'debit',
      description: `Withdrawal to ${prof.bank_name} ****${prof.account_number.slice(-4)}`,
      reference,
      status:      'pending',
    });
    if (txErr) {
      // Rollback wallet deduction if transaction record fails
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: amount });
      throw new Error(`Transaction record failed: ${txErr.message}`);
    }

    // Create withdrawal record
    const { error: wdErr } = await supabase.from('withdrawals').insert({
      user_id:        user.id,
      amount,
      fee,
      net_amount:     net,
      bank_code:      prof.bank_code,
      account_number: prof.account_number,
      account_name:   prof.account_name,
      bank_name:      prof.bank_name,
      reference,
      status:         'pending',
    });
    if (wdErr) {
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: amount });
      throw wdErr;
    }

    // Call Flutterwave transfer API
    const flwRes = await fetch('https://api.flutterwave.com/v3/transfers', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_bank:   prof.bank_code,
        account_number: prof.account_number,
        amount:         net,
        narration:      `SunPay withdrawal – ${reference}`,
        currency:       'NGN',
        reference,
        callback_url:   `${SUPABASE_URL}/functions/v1/flw-transfer-webhook`,
        meta:           [{ first_name: prof.account_name, sender: 'SunPay' }],
      }),
    });

    const flwJson = await flwRes.json();

    if (flwJson.status !== 'success') {
      // Refund on Flutterwave failure
      await supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: amount });
      await supabase
        .from('withdrawals')
        .update({ status: 'failed', notes: flwJson.message })
        .eq('reference', reference);
      await supabase
        .from('transactions')
        .update({ status: 'failed' })
        .eq('reference', reference);
      return new Response(JSON.stringify({ error: flwJson.message ?? 'Transfer failed' }), { status: 400, headers: cors });
    }

    await supabase
      .from('withdrawals')
      .update({ flw_transfer_id: String(flwJson.data?.id ?? ''), status: 'processing' })
      .eq('reference', reference);

    return new Response(JSON.stringify({ success: true, reference, net_amount: net }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
