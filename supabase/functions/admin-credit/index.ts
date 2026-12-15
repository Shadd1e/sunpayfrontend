// supabase/functions/admin-credit/index.ts
// Two things live here now:
//   1. action: 'credit_user' (default, unchanged behavior) — manually credit
//      a user's (or all users') SunCredits wallet.
//   2. God Mode — a full financial overview (internal pool ledger, live
//      VTPass balance, live Flutterwave balance, stuck orders). Being an
//      'admin' in `profiles` is necessary but NOT sufficient to reach this:
//      it additionally requires a 6-digit code emailed to the admin's own
//      registered address, single-use, 5-minute expiry, rate-limited
//      requests, and a capped number of guesses per code. Every step is
//      logged — including failed attempts — since this is the most
//      sensitive read in the system.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { sendEmail } from '../_shared/email.ts';
import { vtpassBalance } from '../_shared/vtpass.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CODE_TTL_MS = 5 * 60 * 1000;        // 5 min
const MAX_CODE_REQUESTS_PER_WINDOW = 3;   // per 15 min
const CODE_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;            // per code, before it's locked

async function sha256Hex(input: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000)); // 6 digits
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const userClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: cors });

  const { data: callerProfile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  if (!callerProfile || callerProfile.role !== 'admin') {
    await logStep({ fn: 'admin-credit', step: 'forbidden_non_admin', level: 'warn', user_id: user.id });
    return new Response(JSON.stringify({ error: 'Forbidden — admin role required' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } });
  }

  return await withErrorCapture('admin-credit', undefined, async () => {
    const body = await req.json();
    const action = body.action ?? 'credit_user'; // default preserves old callers that never sent `action`

    // ── God Mode, step 1: request a code, emailed to the admin's OWN
    // registered address (never a client-supplied one — that would let
    // someone redirect the code to themselves). ──────────────────────────
    if (action === 'request_god_mode_code') {
      const since = new Date(Date.now() - CODE_REQUEST_WINDOW_MS).toISOString();
      const { count } = await supabase
        .from('admin_verification_codes')
        .select('*', { count: 'exact', head: true })
        .eq('admin_id', user.id)
        .gte('created_at', since);
      if ((count ?? 0) >= MAX_CODE_REQUESTS_PER_WINDOW) {
        await logStep({ fn: 'admin-credit', step: 'god_mode_code_rate_limited', level: 'warn', user_id: user.id });
        return new Response(JSON.stringify({ error: 'Too many requests, try again later' }), { status: 429, headers: cors });
      }

      if (!user.email) {
        return new Response(JSON.stringify({ error: 'No verified email on this admin account' }), { status: 400, headers: cors });
      }

      const code = generateCode();
      const code_hash = await sha256Hex(code);
      const expires_at = new Date(Date.now() + CODE_TTL_MS).toISOString();

      await supabase.from('admin_verification_codes').insert({ admin_id: user.id, code_hash, expires_at });

      try {
        await sendEmail(user.email, 'Your SunPay God Mode access code',
          `<p>Your verification code is <strong>${code}</strong>. It expires in 5 minutes and can only be used once.</p>
           <p>If you didn't request this, someone else may be trying to access sensitive financial data on your admin account — rotate your password and let the team know.</p>`);
      } catch (e: any) {
        await logStep({ fn: 'admin-credit', step: 'god_mode_code_email_failed', level: 'error', user_id: user.id, data: { message: e.message } });
        return new Response(JSON.stringify({ error: 'Could not send verification email, try again' }), { status: 502, headers: cors });
      }

      await logStep({ fn: 'admin-credit', step: 'god_mode_code_sent', level: 'info', user_id: user.id });
      return new Response(JSON.stringify({ ok: true, message: 'Code sent to your registered email' }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    // ── God Mode, step 2: verify the code, then return the full financial
    // overview. ─────────────────────────────────────────────────────────
    if (action === 'god_mode_overview') {
      const { code } = body;
      if (!code) return new Response(JSON.stringify({ error: 'code is required' }), { status: 400, headers: cors });

      const { data: pending } = await supabase
        .from('admin_verification_codes')
        .select('*')
        .eq('admin_id', user.id)
        .is('used_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (!pending || new Date(pending.expires_at) < new Date()) {
        await logStep({ fn: 'admin-credit', step: 'god_mode_no_valid_code', level: 'warn', user_id: user.id });
        return new Response(JSON.stringify({ error: 'No valid code — request a new one' }), { status: 401, headers: cors });
      }
      if (pending.attempts >= MAX_VERIFY_ATTEMPTS) {
        await logStep({ fn: 'admin-credit', step: 'god_mode_code_locked_too_many_attempts', level: 'error', user_id: user.id });
        return new Response(JSON.stringify({ error: 'Code locked after too many attempts — request a new one' }), { status: 401, headers: cors });
      }

      const submittedHash = await sha256Hex(String(code));
      if (submittedHash !== pending.code_hash) {
        await supabase.from('admin_verification_codes').update({ attempts: pending.attempts + 1 }).eq('id', pending.id);
        await logStep({ fn: 'admin-credit', step: 'god_mode_wrong_code', level: 'warn', user_id: user.id, data: { attempt: pending.attempts + 1 } });
        return new Response(JSON.stringify({ error: 'Incorrect code' }), { status: 401, headers: cors });
      }

      await supabase.from('admin_verification_codes').update({ used_at: new Date().toISOString() }).eq('id', pending.id);
      await logStep({ fn: 'admin-credit', step: 'god_mode_access_granted', level: 'warn', user_id: user.id });

      // ── Gather everything in parallel ───────────────────────────────────
      const [poolRow, recentPoolTx, vtpassReal, flwReal, stuckOrders, orderCounts] = await Promise.all([
        supabase.from('pool_account').select('*').eq('id', 1).single(),
        supabase.from('pool_transactions').select('*').order('created_at', { ascending: false }).limit(50),
        vtpassBalance().catch(() => null),
        fetch('https://api.flutterwave.com/v3/balances', { headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` } })
          .then((r) => r.json()).catch(() => null),
        supabase.from('bill_orders').select('*').eq('status', 'awaiting_pool').order('created_at', { ascending: false }),
        supabase.from('bill_orders').select('status').then((r) => {
          const counts: Record<string, number> = {};
          for (const row of r.data ?? []) counts[row.status] = (counts[row.status] ?? 0) + 1;
          return counts;
        }),
      ]);

      return new Response(JSON.stringify({
        ok: true,
        pool: poolRow.data,
        recent_pool_transactions: recentPoolTx.data,
        vtpass_real_balance: vtpassReal,
        flutterwave_balances: flwReal?.data ?? null,
        orders_awaiting_pool: stuckOrders.data,
        order_status_counts: orderCounts,
      }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    // ── Original behavior: credit a user (or all users). Unchanged logic,
    // just moved under the explicit 'credit_user' action and using the
    // shared logger against the current app_logs schema. ──────────────────
    if (action === 'credit_user') {
      const { user_id, all_users, amount, note } = body;
      const coins = Math.floor(Number(amount));
      if (!coins || coins <= 0) {
        return new Response(JSON.stringify({ error: 'amount must be a positive number' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      const now = new Date().toISOString();

      if (all_users) {
        const { data: users } = await supabase.from('profiles').select('id');
        if (!users?.length) return new Response(JSON.stringify({ credited: 0 }), { headers: cors });

        let credited = 0;
        for (const u of users) {
          const { error: creditErr } = await supabase.rpc('credit_wallet', { p_user_id: u.id, p_amount: coins });
          if (creditErr) {
            await logStep({ fn: 'admin-credit', step: 'bulk_credit_user_failed', level: 'error', user_id: u.id, data: { message: creditErr.message, by: user.id } });
            continue;
          }
          await supabase.from('transactions').insert({ user_id: u.id, type: 'admin_credit', amount: coins, direction: 'credit', description: note ?? 'Admin credit', status: 'completed', created_at: now });
          credited++;
        }

        await logStep({ fn: 'admin-credit', step: 'bulk_credit_completed', level: 'info', user_id: user.id, data: { amount: coins, note, credited, attempted: users.length } });
        return new Response(JSON.stringify({ success: true, credited }), { headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      if (!user_id) {
        return new Response(JSON.stringify({ error: 'user_id or all_users required' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      const { error: creditErr } = await supabase.rpc('credit_wallet', { p_user_id: user_id, p_amount: coins });
      if (creditErr) {
        await logStep({ fn: 'admin-credit', step: 'credit_failed', level: 'error', user_id, data: { message: creditErr.message, by: user.id } });
        return new Response(JSON.stringify({ error: `Failed to credit wallet: ${creditErr.message}` }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      await supabase.from('transactions').insert({ user_id, type: 'admin_credit', amount: coins, direction: 'credit', description: note ?? 'Admin credit', status: 'completed', created_at: now });
      await logStep({ fn: 'admin-credit', step: 'credit_completed', level: 'info', user_id, data: { amount: coins, note, by: user.id } });

      return new Response(JSON.stringify({ success: true, user_id, amount: coins }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${action}` }), { status: 400, headers: cors });
  });
});
