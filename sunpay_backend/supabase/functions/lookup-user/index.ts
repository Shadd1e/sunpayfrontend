// supabase/functions/lookup-user/index.ts
// Used by Transfer screen to resolve a SunPay ID → name before sending.
// Returns only name + sunpay_id — never exposes UUID or phone to client.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });

  // Auth required — only logged-in users can look up others
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Missing auth', { status: 401 });

  const userSupabase = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error: authErr } = await userSupabase.auth.getUser();
  if (authErr || !user) return new Response('Unauthorized', { status: 401 });

  const url      = new URL(req.url);
  const sunpayId = url.searchParams.get('id')?.toUpperCase().trim();

  if (!sunpayId) {
    return new Response(JSON.stringify({ ok: false, error: 'Missing id param' }), { status: 400 });
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, sunpay_id')
    .eq('sunpay_id', sunpayId)
    .single();

  if (error || !profile) {
    return new Response(
      JSON.stringify({ ok: false, error: 'No SunPay account found for that ID' }),
      { status: 404 }
    );
  }

  // Don't return self
  const { data: self } = await supabase
    .from('profiles')
    .select('sunpay_id')
    .eq('id', user.id)
    .single();

  if (self?.sunpay_id === sunpayId) {
    return new Response(
      JSON.stringify({ ok: false, error: 'That is your own account' }),
      { status: 400 }
    );
  }

  return new Response(
    JSON.stringify({
      ok:        true,
      name:      profile.full_name,
      sunpay_id: profile.sunpay_id,
    }),
    { status: 200 }
  );
});
