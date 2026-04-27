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

  // Only service role key may call this endpoint
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.includes(SERVICE_ROLE_KEY)) {
    return new Response(JSON.stringify({ error: 'Forbidden — service role required' }), {
      status: 403, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  try {
    const { user_id, all_users, amount, note } = await req.json();

    if (!amount || amount <= 0) {
      return new Response(JSON.stringify({ error: 'amount must be a positive number' }), {
        status: 400, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    const now = new Date().toISOString();

    if (all_users) {
      // Credit every active user
      const { data: users } = await supabase.from('profiles').select('id');
      if (!users || users.length === 0) {
        return new Response(JSON.stringify({ credited: 0 }), { headers: cors });
      }

      for (const u of users) {
        await supabase.rpc('credit_wallet', { p_user_id: u.id, p_amount: amount });
        await supabase.from('transactions').insert({
          user_id: u.id,
          type: 'admin_credit',
          amount,
          description: note ?? 'Admin credit',
          created_at: now,
        });
      }

      await supabase.from('app_logs').insert({
        level: 'info',
        event: 'admin_credit',
        data: { all_users: true, amount, note, count: users.length },
        created_at: now,
      });

      return new Response(JSON.stringify({ success: true, credited: users.length }), {
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    if (!user_id) {
      return new Response(JSON.stringify({ error: 'user_id or all_users required' }), {
        status: 400, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    // Credit single user
    await supabase.rpc('credit_wallet', { p_user_id: user_id, p_amount: amount });
    await supabase.from('transactions').insert({
      user_id,
      type: 'admin_credit',
      amount,
      description: note ?? 'Admin credit',
      created_at: now,
    });

    await supabase.from('app_logs').insert({
      level: 'info',
      event: 'admin_credit',
      data: { user_id, amount, note },
      created_at: now,
    });

    return new Response(JSON.stringify({ success: true, user_id, amount }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
