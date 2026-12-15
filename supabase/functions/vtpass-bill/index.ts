import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { assertCanTransact, securityDeniedResponse } from '../_shared/security.ts';
import { vtpassPurchase } from '../_shared/vtpass.ts';
import { logStep, withErrorCapture } from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VTPASS_BASE = Deno.env.get('VTPASS_BASE_URL') ?? 'https://vtpass.com/api';
const VTPASS_USER = Deno.env.get('VTPASS_USERNAME')!;
const VTPASS_PASS = Deno.env.get('VTPASS_PASSWORD')!;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const auth = () => 'Basic ' + btoa(`${VTPASS_USER}:${VTPASS_PASS}`);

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

  if (body?.action === 'get-variations') {
    const service_id = String(body?.service_id ?? '');
    if (!service_id) return json({ error: 'service_id is required' }, 400);
    const res = await fetch(`${VTPASS_BASE}/service-variations?serviceID=${encodeURIComponent(service_id)}`, { headers: { Authorization: auth() } });
    let data: any = {}; try { data = await res.json(); } catch {}
    if (!res.ok) return json({ error: 'Could not load plans' }, 502);
    return json(data);
  }

  const serviceID = String(body?.serviceID ?? body?.service_id ?? '');
  const billersCode = String(body?.billersCode ?? body?.phone_or_meter ?? body?.phone ?? '');
  const phone = String(body?.phone ?? body?.billersCode ?? '').replace(/\D/g, '');
  const amount = Number(body?.amount);
  const variation_code = body?.variation_code ? String(body.variation_code) : undefined;
  if (!serviceID || !billersCode || !phone || !Number.isFinite(amount) || amount < 1) return json({ error: 'Missing or invalid bill details' }, 400);

  const order_ref = `DIRECT-${crypto.randomUUID()}`;
  return await withErrorCapture('vtpass-bill', order_ref, async () => {
    const security = await assertCanTransact(admin, user.id);
    if (!security.allowed) return securityDeniedResponse(security.result, cors);
    const { error: deductError } = await admin.rpc('deduct_wallet', { p_user_id: user.id, p_amount: Math.floor(amount) });
    if (deductError) return json({ error: 'Insufficient SunCredits' }, 402);
    let poolDebited = false;
    try {
      const { error: poolError } = await admin.rpc('debit_pool', { p_order_ref: order_ref, p_amount: Math.floor(amount), p_type: 'vtpass_direct_debit' });
      if (poolError) throw poolError;
      poolDebited = true;
      const request_id = `SP-${order_ref}`;
      const result = await vtpassPurchase({ request_id, serviceID, billersCode, variation_code, amount: Math.floor(amount), phone });
      const delivered = result.ok && result.data?.content?.transactions?.status === 'delivered';
      if (!delivered) {
        if (poolDebited) await admin.rpc('credit_pool', { p_order_ref: order_ref, p_amount: Math.floor(amount), p_type: 'vtpass_direct_refund' });
        await admin.rpc('credit_wallet', { p_user_id: user.id, p_amount: Math.floor(amount) });
        await logStep({ fn: 'vtpass-bill', step: result.timedOut ? 'vtpass_timeout_refunded' : 'vtpass_failed_refunded', level: 'error', order_ref, user_id: user.id, data: { response: result.data } });
        return json({ error: result.timedOut ? 'Provider timed out. Your SunCredits have been refunded.' : 'Purchase failed. Your SunCredits have been refunded.' }, 502);
      }
      await admin.from('transactions').insert({ user_id: user.id, type: 'bill_payment', status: 'success', amount: Math.floor(amount), direction: 'debit', reference: order_ref, metadata: { serviceID, billersCode, variation_code, vtpass_request_id: request_id, provider_response: result.data } });
      await logStep({ fn: 'vtpass-bill', step: 'fulfilled', level: 'info', order_ref, user_id: user.id, data: { amount, serviceID } });
      return json({ ok: true, status: 'fulfilled', order_ref, request_id, data: result.data });
    } catch (e: any) {
      if (poolDebited) await admin.rpc('credit_pool', { p_order_ref: order_ref, p_amount: Math.floor(amount), p_type: 'vtpass_direct_refund' });
      await admin.rpc('credit_wallet', { p_user_id: user.id, p_amount: Math.floor(amount) });
      await logStep({ fn: 'vtpass-bill', step: 'failed_refunded', level: 'error', order_ref, user_id: user.id, data: { message: e?.message } });
      return json({ error: 'Purchase failed. Your SunCredits have been refunded.' }, 502);
    }
  });
});
