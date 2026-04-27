import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const REFERRAL_BONUS   = 100;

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

    const { referral_code } = await req.json();
    if (!referral_code?.trim()) {
      return new Response(JSON.stringify({ error: 'referral_code is required' }), { status: 400, headers: cors });
    }

    // Prevent self-referral — check if current user owns this code
    const { data: selfCheck } = await supabase.from('profiles').select('id').eq('referral_code', referral_code.trim()).eq('id', user.id).single();
    if (selfCheck) {
      return new Response(JSON.stringify({ error: 'You cannot use your own referral code' }), { status: 400, headers: cors });
    }

    // Check if user already used a referral code
    const { data: currentUser } = await supabase.from('profiles').select('referral_used').eq('id', user.id).single();
    if (currentUser?.referral_used) {
      return new Response(JSON.stringify({ error: 'You have already used a referral code' }), { status: 400, headers: cors });
    }

    // Find referrer
    const { data: referrer } = await supabase.from('profiles').select('id').eq('referral_code', referral_code.trim()).single();
    if (!referrer) {
      return new Response(JSON.stringify({ error: 'Invalid referral code' }), { status: 400, headers: cors });
    }

    const now = new Date().toISOString();

    // Credit both users
    await Promise.all([
      supabase.rpc('credit_wallet', { p_user_id: user.id, p_amount: REFERRAL_BONUS }),
      supabase.rpc('credit_wallet', { p_user_id: referrer.id, p_amount: REFERRAL_BONUS }),
    ]);

    // Log transactions for both
    await supabase.from('transactions').insert([
      {
        user_id: user.id,
        type: 'referral_bonus',
        amount: REFERRAL_BONUS,
        description: 'Referral bonus — welcome reward',
        created_at: now,
      },
      {
        user_id: referrer.id,
        type: 'referral_bonus',
        amount: REFERRAL_BONUS,
        description: 'Referral bonus — friend joined',
        created_at: now,
      },
    ]);

    // Mark referral as used
    await supabase.from('profiles').update({ referral_used: true }).eq('id', user.id);

    return new Response(JSON.stringify({ success: true, bonus: REFERRAL_BONUS }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
