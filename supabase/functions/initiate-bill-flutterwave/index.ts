// supabase/functions/initiate-bill-flutterwave/index.ts
// Creates a Flutterwave checkout link for an already-quoted bill order.
// The webhook receives the SAME order_ref as tx_ref, verifies payment, then
// credits the provider pool and fulfills the bill exactly once.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';
import { logStep, withErrorCapture } from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ ok: false, error: 'Unauthorized' }, 401);

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ ok: false, error: 'Unauthorized' }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const order_ref = body?.order_ref;
  if (typeof order_ref !== 'string' || !order_ref) return json({ ok: false, error: 'order_ref is required' }, 400);

  return await withErrorCapture('initiate-bill-flutterwave', order_ref, async () => {
    const security = await assertCanTransact(admin, user.id);
    if (!security.allowed) {
      await logStep({ fn: 'initiate-bill-flutterwave', step: 'security_denied', level: 'warn', order_ref, user_id: user.id, data: { code: security.result.code } });
      return securityDeniedResponse(security.result, cors);
    }

    const { data: order, error: orderError } = await admin
      .from('bill_orders').select('*').eq('order_ref', order_ref).maybeSingle();
    if (orderError || !order || order.user_id !== user.id) return json({ ok: false, error: 'Order not found' }, 404);
    if (order.pay_method !== 'flutterwave') return json({ ok: false, error: 'This order is not a Flutterwave order' }, 400);
    if (order.status !== 'quoted') return json({ ok: false, error: 'Order is no longer available for payment' }, 409);
    if (new Date(order.quote_expires_at).getTime() <= Date.now()) return json({ ok: false, error: 'Quote expired, please start again' }, 410);

    const { data: profile } = await admin.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle();
    const payload = {
      tx_ref: order.order_ref,
      amount: Math.floor(Number(order.amount_ngn)),
      currency: 'NGN',
      redirect_url: 'sunpay://bill-payment-complete',
      customer: { email: user.email ?? '', name: profile?.full_name ?? '', phonenumber: profile?.phone ?? '' },
      meta: { user_id: user.id, purpose: 'bill_payment', order_ref: order.order_ref, service_type: order.service_type, source: 'sunpay' },
      customizations: { title: 'SunPay Bill Payment', logo: 'https://ndvwrdunisfhvospvufo.supabase.co/storage/v1/object/public/assets/icon.png' },
    };

    const response = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST', headers: { Authorization: `Bearer ${FLW_SECRET_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    let result: any = {};
    try { result = await response.json(); } catch {}
    if (!response.ok || result?.status !== 'success' || !result?.data?.link) {
      await logStep({ fn: 'initiate-bill-flutterwave', step: 'flutterwave_create_failed', level: 'error', order_ref, user_id: user.id, data: { http_status: response.status, message: result?.message } });
      return json({ ok: false, error: result?.message ?? 'Could not start bank checkout' }, 502);
    }

    await logStep({ fn: 'initiate-bill-flutterwave', step: 'checkout_created', level: 'info', order_ref, user_id: user.id, data: { amount: order.amount_ngn } });
    return json({ ok: true, order_ref, link: result.data.link, amount: order.amount_ngn });
  });
});
