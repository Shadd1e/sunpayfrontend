import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), { status: 405, headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401, headers: cors });

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401, headers: cors });
  }

  let reason = 'user_reported_not_me';
  try {
    const body = await req.json();
    if (typeof body?.reason === 'string' && body.reason.trim()) reason = body.reason.trim().slice(0, 200);
  } catch {
    // Body is optional; keep the safe default reason.
  }

  const { data, error } = await userClient.rpc('suspend_my_transactions', {
    p_reason: reason,
  });

  if (error) {
    console.error('security-suspend failed', error);
    return new Response(JSON.stringify({ ok: false, error: 'Unable to suspend transactions right now.' }), { status: 500, headers: cors });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: cors });
});
