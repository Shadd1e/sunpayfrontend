import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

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
      .select('role')
      .eq('id', user.id)
      .single();

    if (!prof || prof.role !== 'merchant') {
      return new Response(JSON.stringify({ error: 'Merchant account required' }), { status: 403, headers: cors });
    }

    const body = await req.json();
    // Accept both 'title' (new screen) and 'label' (old api wrapper) for compatibility
    const title  = (body.title ?? body.label ?? '').toString().trim();
    const amount = parseFloat(body.amount ?? 0);

    if (!title) {
      return new Response(JSON.stringify({ error: 'Title is required' }), { status: 400, headers: cors });
    }
    if (!amount || amount < 1) {
      return new Response(JSON.stringify({ error: 'Amount must be at least ₦1' }), { status: 400, headers: cors });
    }

    // Count existing QR codes — unverified merchants capped at 5
    const { count } = await supabase
      .from('merchant_qr_codes')
      .select('id', { count: 'exact', head: true })
      .eq('merchant_id', user.id);

    // Check verification status from merchant_profiles if it exists
    const { data: merchantProf } = await supabase
      .from('merchant_profiles')
      .select('is_verified')
      .eq('user_id', user.id)
      .single();

    const isVerified = merchantProf?.is_verified ?? false;

    if (!isVerified && (count ?? 0) >= 5) {
      return new Response(
        JSON.stringify({ error: 'Unverified merchants can create up to 5 QR codes. Complete verification to create more.' }),
        { status: 403, headers: cors },
      );
    }

    const { data, error } = await supabase
      .from('merchant_qr_codes')
      .insert({
        merchant_id: user.id,
        title,
        amount,
        is_active: true,
      })
      .select()
      .single();

    if (error) throw error;

    return new Response(JSON.stringify({ data }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });

  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});