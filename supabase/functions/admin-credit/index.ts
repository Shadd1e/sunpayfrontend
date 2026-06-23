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
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // FIX C-5: Verify caller is a real authenticated user with role='admin' in the profiles table,
  // rather than checking if the Authorization header contains the service role key.
  const userClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });
  }

  const { data: callerProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (!callerProfile || callerProfile.role !== 'admin') {
    return new Response(
      JSON.stringify({ error: 'Forbidden — admin role required' }),
      { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } },
    );
  }

  try {
    const { user_id, all_users, amount, note } = await req.json();

    // FIX M-6 pattern: coerce to integer
    const coins = Math.floor(Number(amount));
    if (!coins || coins <= 0) {
      return new Response(
        JSON.stringify({ error: 'amount must be a positive number' }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    const now = new Date().toISOString();

    if (all_users) {
      const { data: users } = await supabase.from('profiles').select('id');
      if (!users || users.length === 0) {
        return new Response(JSON.stringify({ credited: 0 }), { headers: cors });
      }

      for (const u of users) {
        // FIX C-1: Check each credit_wallet call
        const { error: creditErr } = await supabase.rpc('credit_wallet', {
          p_user_id: u.id,
          p_amount: coins,
        });
        if (creditErr) {
          console.error(`[admin-credit] failed to credit ${u.id}:`, creditErr.message);
          continue;
        }
        // FIX H-2d / L-5: direction + status required; 'admin_credit' added to enum in migration 003
        await supabase.from('transactions').insert({
          user_id:     u.id,
          type:        'admin_credit',
          amount:      coins,
          direction:   'credit',
          description: note ?? 'Admin credit',
          status:      'completed',
          created_at:  now,
        });
      }

      await supabase.from('app_logs').insert({
        level:      'info',
        event:      'admin_credit',
        data:       { all_users: true, amount: coins, note, count: users.length, by: user.id },
        created_at: now,
      });

      return new Response(JSON.stringify({ success: true, credited: users.length }), {
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    if (!user_id) {
      return new Response(
        JSON.stringify({ error: 'user_id or all_users required' }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    // FIX C-1: Check credit_wallet error
    const { error: creditErr } = await supabase.rpc('credit_wallet', {
      p_user_id: user_id,
      p_amount: coins,
    });
    if (creditErr) {
      return new Response(
        JSON.stringify({ error: `Failed to credit wallet: ${creditErr.message}` }),
        { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    }

    await supabase.from('transactions').insert({
      user_id:     user_id,
      type:        'admin_credit',
      amount:      coins,
      direction:   'credit',
      description: note ?? 'Admin credit',
      status:      'completed',
      created_at:  now,
    });

    await supabase.from('app_logs').insert({
      level:      'info',
      event:      'admin_credit',
      data:       { user_id, amount: coins, note, by: user.id },
      created_at: now,
    });

    return new Response(JSON.stringify({ success: true, user_id, amount: coins }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
