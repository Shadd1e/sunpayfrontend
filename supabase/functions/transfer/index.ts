// supabase/functions/transfer/index.ts
// Authenticated endpoint — calls the atomic transfer_suncoins DB function.
// Unchanged logic, added structured logging (this had none before).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response('Missing auth', { status: 401 });

  const userSupabase = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userSupabase.auth.getUser();
  if (authErr || !user) return new Response('Unauthorized', { status: 401 });

  const { recipient_sunpay_id, amount, note } = await req.json();

  return await withErrorCapture('transfer', undefined, async () => {
    const security = await assertCanTransact(supabase, user.id);
    if (!security.allowed) {
      await logStep({ fn: 'transfer', step: 'security_blocked', level: 'warn', user_id: user.id, data: { code: security.result.code, error: security.error } });
      return securityDeniedResponse(security.result);
    }
    if (!recipient_sunpay_id || !amount) {
      return new Response(JSON.stringify({ ok: false, error: 'Missing fields' }), { status: 400 });
    }
    // Integers only, matching the rest of the system's amount convention.
    if (!Number.isInteger(amount) || amount <= 0) {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid amount' }), { status: 400 });
    }

    const { data: recipient, error: recipientErr } = await supabase
      .from('profiles').select('id, full_name, sunpay_id').eq('sunpay_id', recipient_sunpay_id.toUpperCase()).single();
    if (recipientErr || !recipient) {
      await logStep({ fn: 'transfer', step: 'recipient_not_found', level: 'warn', user_id: user.id, data: { recipient_sunpay_id } });
      return new Response(JSON.stringify({ ok: false, error: 'No SunPay account found for that ID' }), { status: 404 });
    }
    if (recipient.id === user.id) {
      return new Response(JSON.stringify({ ok: false, error: 'Cannot transfer to yourself' }), { status: 400 });
    }

    const { data: result, error: transferErr } = await supabase.rpc('transfer_suncoins', {
      p_sender_id: user.id, p_recipient_id: recipient.id, p_amount: amount, p_note: note ?? null,
    });

    if (transferErr) {
      await logStep({ fn: 'transfer', step: 'rpc_error', level: 'error', user_id: user.id, data: { message: transferErr.message, amount } });
      return new Response(JSON.stringify({ ok: false, error: transferErr.message }), { status: 500 });
    }
    if (!result.ok) {
      await logStep({ fn: 'transfer', step: 'transfer_rejected', level: 'warn', user_id: user.id, data: { reason: result.error, amount } });
      return new Response(JSON.stringify(result), { status: 400 });
    }

    await logStep({ fn: 'transfer', step: 'completed', level: 'info', user_id: user.id, data: { amount, recipient: recipient.sunpay_id, reference: result.reference } });

    return new Response(JSON.stringify({
      ok: true, reference: result.reference, new_balance: result.new_balance,
      recipient: { name: recipient.full_name, sunpay_id: recipient.sunpay_id },
    }), { status: 200 });
  });
});
