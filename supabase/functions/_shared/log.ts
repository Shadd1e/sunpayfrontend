// supabase/functions/_shared/log.ts
// Shared step-by-step logger for all money-movement edge functions.
// Every step of a bill order / topup / withdrawal writes here, so a single
// order_ref can be traced end-to-end without reading code.
//
// Writes to THREE places, by design:
//   1. console.*        — shows up in `supabase functions logs` tailing
//   2. app_logs table   — queryable, persisted, joinable to bill_orders
//   3. Sentry            — real-time alerting, only for warn/error, with
//                          order_ref as a tag so all events for one order
//                          group into a single Sentry issue/trace.
// The deno.land/x/sentry registry import is deprecated (unversioned URL,
// times out unpredictably during bundling) — Sentry's own docs now point
// at the npm build instead, which Supabase's build server resolves reliably.
import * as Sentry from 'npm:@sentry/deno@8.55.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendSlackEvent } from './slack.ts';

Sentry.init({
  dsn: Deno.env.get('SENTRY_DSN'),
  environment: Deno.env.get('SUPABASE_ENV') ?? 'production',
  tracesSampleRate: 0.2,
});

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

type Level = 'info' | 'warn' | 'error';

export async function logStep(params: {
  fn: string;                    // e.g. 'vtpass-bill', 'flw-bill-webhook'
  step: string;                  // e.g. 'pool_balance_checked', 'vtpass_call_failed'
  level: Level;
  order_ref?: string;            // the ONE id that ties an order across all rails
  user_id?: string;
  data?: Record<string, unknown>; // never put secrets/tokens/full card numbers here
}) {
  const { fn, step, level, order_ref, user_id, data } = params;
  const prefix = `[${fn}:${step}]`;

  console[level === 'warn' ? 'warn' : level === 'error' ? 'error' : 'log'](prefix, { order_ref, user_id, ...data });

  // Persisted, queryable trail — never let a logging failure break the caller
  try {
    await supabase.from('app_logs').insert({
      fn, step, level, order_ref, user_id, data: data ?? null,
      created_at: new Date().toISOString(),
    });
  } catch (_) { /* swallow — logging must never break money movement */ }

  // Real-time alerting only for things a human should react to
  // Slack is intentionally fire-and-forget. A Slack outage must never break money movement.
  try {
    await sendSlackEvent({ fn, step, level, order_ref, user_id, data });
  } catch (_) { /* swallow */ }

  if (level === 'warn' || level === 'error') {
    Sentry.withScope((scope) => {
      scope.setTag('fn', fn);
      scope.setTag('step', step);
      if (order_ref) scope.setTag('order_ref', order_ref);
      if (user_id) scope.setUser({ id: user_id });
      scope.setLevel(level === 'error' ? 'error' : 'warning');
      Sentry.captureMessage(`${prefix} ${JSON.stringify(data ?? {})}`);
    });
  }
}

// Wrap the top of every handler in this so uncaught exceptions ALSO reach
// Sentry with full context, not just the explicit logStep calls.
export async function withErrorCapture<T>(fn: string, order_ref: string | undefined, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e: any) {
    Sentry.withScope((scope) => {
      scope.setTag('fn', fn);
      if (order_ref) scope.setTag('order_ref', order_ref);
      Sentry.captureException(e);
    });
    await logStep({ fn, step: 'uncaught_exception', level: 'error', order_ref, data: { message: e.message } });
    throw e;
  }
}
