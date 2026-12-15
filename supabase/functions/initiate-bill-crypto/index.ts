import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';
import { logStep, withErrorCapture } from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BREET_API_KEY = Deno.env.get('BREET_API_KEY')!;
const BREET_API_URL = Deno.env.get('BREET_API_URL') ?? 'https://api.breet.io/v1';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Unauthorized' }, 401);
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: 'Unauthorized' }, 401);
  let body: any; try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const order_ref = body?.order_ref;
  if (typeof order_ref !== 'string' || !order_ref) return json({ error: 'order_ref is required' }, 400);

  return await withErrorCapture('initiate-bill-crypto', order_ref, async () => {
    const security = await assertCanTransact(admin, user.id);
    if (!security.allowed) return securityDeniedResponse(security.result, cors);
    const { data: order, error } = await admin.from('bill_orders').select('*').eq('order_ref', order_ref).maybeSingle();
    if (error || !order || order.user_id !== user.id) return json({ error: 'Order not found' }, 404);
    if (order.pay_method !== 'crypto') return json({ error: 'This order is not a crypto order' }, 400);
    if (order.status !== 'quoted') return json({ error: 'Order is no longer available for payment' }, 409);
    if (new Date(order.quote_expires_at).getTime() <= Date.now()) return json({ error: 'Quote expired, please start again' }, 410);

    const payload = {
      amount: Number(order.amount_ngn),
      currency: order.crypto_currency ?? 'USDT',
      reference: order.order_ref,
      metadata: { order_ref: order.order_ref, user_id: user.id, purpose: 'bill_payment', source: 'sunpay' },
      redirect_url: 'sunpay://bill-payment-complete',
    };
    const res = await fetch(`${BREET_API_URL}/payments/create`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${BREET_API_KEY}` }, body: JSON.stringify(payload) });
    let data: any = {}; try { data = await res.json(); } catch {}
    if (!res.ok) {
      await logStep({ fn: 'initiate-bill-crypto', step: 'breet_create_failed', level: 'error', order_ref, user_id: user.id, data: { http_status: res.status, message: data?.message } });
      return json({ error: data?.message ?? 'Could not start crypto checkout' }, 502);
    }
    const result = data?.data ?? data;
    const providerRef = result?.reference ?? order.order_ref;
    await admin.from('bill_orders').update({ provider_ref: providerRef }).eq('order_ref', order_ref);
    await logStep({ fn: 'initiate-bill-crypto', step: 'checkout_created', level: 'info', order_ref, user_id: user.id, data: { currency: payload.currency, amount: order.amount_ngn, provider_ref: providerRef } });
    return json({ ok: true, order_ref, reference: providerRef, payment_url: result?.payment_url ?? result?.url, address: result?.address, crypto_amount: result?.crypto_amount, currency: payload.currency, expires_at: result?.expires_at ?? order.quote_expires_at });
  });
});
