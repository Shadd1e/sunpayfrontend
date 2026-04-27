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

    const { merchant_id, stars, comment } = await req.json();

    if (!merchant_id || !stars || stars < 1 || stars > 5) {
      return new Response(JSON.stringify({ error: 'merchant_id and stars (1–5) required' }), { status: 400, headers: cors });
    }

    // Insert rating
    const { error: insertErr } = await supabase.from('ratings').insert({
      merchant_id,
      user_id: user.id,
      stars,
      comment: comment ?? null,
    });
    if (insertErr) throw insertErr;

    // Recompute merchant's avg_rating and total_ratings
    const { data: ratings } = await supabase.from('ratings').select('stars').eq('merchant_id', merchant_id);
    if (ratings && ratings.length > 0) {
      const avg = ratings.reduce((s: number, r: any) => s + r.stars, 0) / ratings.length;
      await supabase.from('profiles').update({
        avg_rating: Math.round(avg * 10) / 10,
        total_ratings: ratings.length,
      }).eq('id', merchant_id);
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
