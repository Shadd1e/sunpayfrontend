// Client-safe lifecycle event bridge.
// This endpoint intentionally accepts only a small allow-list of non-sensitive events.
// It is NOT an authorization mechanism and must never be used for financial state changes.
import { sendSlackEvent } from '../_shared/slack.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const ALLOWED = new Set([
  'registration_started',
  'registration_created',
  'registration_failed',
  'email_verification_sent',
  'email_verified',
  'email_verification_failed',
  'login_failed',
  'logout',
]);

function maskEmail(email: unknown) {
  if (typeof email !== 'string' || !email.includes('@')) return undefined;
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}•••@${domain}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), { status: 405, headers: cors });

  let body: any;
  try { body = await req.json(); } catch { return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), { status: 400, headers: cors }); }

  const event = String(body?.event ?? '');
  if (!ALLOWED.has(event)) return new Response(JSON.stringify({ ok: false, error: 'Unsupported event' }), { status: 400, headers: cors });

  await sendSlackEvent({
    fn: 'observability-event',
    step: event,
    level: event.endsWith('_failed') || event === 'login_failed' ? 'warn' : 'info',
    user_id: typeof body?.user_id === 'string' ? body.user_id : undefined,
    data: {
      email: maskEmail(body?.email),
      role: typeof body?.role === 'string' ? body.role : undefined,
    },
  });

  return new Response(JSON.stringify({ ok: true }), { headers: cors });
});
