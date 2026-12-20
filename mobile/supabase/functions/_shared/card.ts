// Shared code for the card functions: provider calls, load / freeze logic, replies.
// The provider URL (including its secret sign) lives only in the CARD_API_URL secret.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
export const fail = (code: string, message: string) => reply({ ok: false, code, message });

export const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
export type Admin = ReturnType<typeof admin>;

export async function requireUser(req: Request, db: Admin): Promise<string | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

// ─── Provider API ─────────────────────────────────────────────────
// GET  {url}&cardNo=X                          -> { code, data: { balance, balanceUnit } }
// POST {url}  { cardNo, duration: seconds }    -> { code, data: <current balance> }
export class ProviderError extends Error {
  constructor(message: string, public definitive: boolean) { super(message); }
}

async function call(method: 'GET' | 'POST', cardNo: string, duration?: number): Promise<any> {
  const base = Deno.env.get('CARD_API_URL');
  if (!base) throw new ProviderError('CARD_API_URL is not set', true);
  const url = new URL(base);
  if (method === 'GET') url.searchParams.set('cardNo', cardNo);

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify({ cardNo, duration }) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new ProviderError(`network: ${(e as Error).message}`, false);   // outcome unknown
  }
  if (!res.ok) throw new ProviderError(`HTTP ${res.status}`, res.status < 500);

  let body: any;
  try { body = await res.json(); } catch { throw new ProviderError('unreadable response', false); }
  if (typeof body?.code !== 'number' || body.code <= 0) {
    throw new ProviderError(String(body?.message ?? 'provider refused'), true);
  }
  return body.data;
}

/** Remaining wash time in seconds. */
export async function getBalance(cardNo: string): Promise<number> {
  const data = await call('GET', cardNo);
  const unit = typeof data === 'object' && data ? String(data.balanceUnit ?? 'sec').toLowerCase() : 'sec';
  if (unit !== 'sec') throw new ProviderError(`unexpected balance unit "${unit}"`, true);
  const n = Number(typeof data === 'object' && data ? data.balance : data);
  if (!Number.isFinite(n)) throw new ProviderError('balance missing in response', true);
  return Math.round(n);
}

/** Adds (positive) or removes (negative) seconds. Returns the new balance if the provider says it. */
async function adjust(cardNo: string, seconds: number): Promise<number | null> {
  const data = await call('POST', cardNo, seconds);
  const n = Number(data);
  return Number.isFinite(n) ? Math.round(n) : null;
}

type Applied =
  | { state: 'ok'; balance: number }
  | { state: 'failed'; error: string }      // provider clearly refused: nothing was applied
  | { state: 'unknown'; error: string };    // could not tell: do NOT retry (the POST is not repeat-safe)

async function applyDelta(cardNo: string, before: number, delta: number): Promise<Applied> {
  try {
    const bal = await adjust(cardNo, delta);
    return { state: 'ok', balance: bal ?? before + delta };
  } catch (e) {
    const err = e as ProviderError;
    if (err instanceof ProviderError && err.definitive) return { state: 'failed', error: err.message };
    // Timeout or server error: look at the card to see whether it landed.
    try {
      const now = await getBalance(cardNo);
      const landed = delta > 0 ? now > before : now < before;
      if (landed) return { state: 'ok', balance: now };
    } catch { /* fall through */ }
    return { state: 'unknown', error: err.message };
  }
}

// ─── Card + settings ──────────────────────────────────────────────
export type CardRow = {
  user_id: string; card_no: string; is_frozen: boolean; held_seconds: number;
  balance_seconds: number | null; balance_checked_at: string | null;
};
export async function getCardRow(db: Admin, userId: string): Promise<CardRow | null> {
  const { data, error } = await db
    .from('nfc_cards')
    .select('user_id, card_no, is_frozen, held_seconds, balance_seconds, balance_checked_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as CardRow | null;
}

function rpcError(message: string) {
  if (message.includes('insufficient_funds')) return fail('insufficient_funds', 'Your SunPay balance is too low for this amount.');
  if (message.includes('card_busy'))   return fail('card_busy', 'Another card action is still being processed. Please try again in a minute.');
  if (message.includes('suspended'))   return fail('suspended', 'Your account is paused. Please contact support.');
  if (message.includes('no_card'))     return fail('no_card', 'No SunPay Card is linked to your account.');
  console.error('card rpc error:', message);
  return fail('error', 'Something went wrong. Please try again.');
}

const UNAVAILABLE = fail('provider_unavailable', "We couldn't reach the card service. Nothing was charged. Please try again shortly.");

// ─── Load the card from the wallet ────────────────────────────────
export async function runLoad(db: Admin, userId: string, amount: number): Promise<Response> {
  const { data: s } = await db.from('card_settings').select('*').maybeSingle();
  if (!s) return fail('error', 'Card settings are missing.');
  if (!Number.isInteger(amount) || amount < s.min_load_ngn || amount > s.max_load_ngn) {
    return fail('amount_out_of_range', `Enter an amount between ₦${s.min_load_ngn} and ₦${s.max_load_ngn}.`);
  }
  const seconds = Math.floor((amount / Number(s.price_per_minute_ngn)) * 60);
  if (seconds < 60) return fail('amount_out_of_range', 'That amount is too small to add any wash time.');

  const card = await getCardRow(db, userId);
  if (!card) return fail('no_card', 'No SunPay Card is linked to your account.');
  if (card.is_frozen) return fail('card_frozen', 'Your card is frozen. Unfreeze it before loading.');

  // Read the card first: if the provider is down we stop before any money moves.
  let before: number;
  try { before = await getBalance(card.card_no); } catch { return UNAVAILABLE; }

  const { data: opId, error } = await db.rpc('card_op_begin_load', {
    p_user: userId, p_card_no: card.card_no, p_amount: amount, p_seconds: seconds, p_balance_before: before,
  });
  if (error) return rpcError(error.message);

  const r = await applyDelta(card.card_no, before, seconds);
  if (r.state === 'failed') {
    await db.rpc('card_op_fail', { p_op: opId, p_error: r.error });
    return fail('provider_rejected', "The card service didn't accept the top-up. You have not been charged.");
  }
  if (r.state === 'unknown') {
    await db.rpc('card_op_review', { p_op: opId, p_error: r.error });
    return fail('review', "We're still confirming your card top-up. If it didn't go through, your money will be returned. Please don't try again yet.");
  }
  const { error: doneErr } = await db.rpc('card_op_complete', { p_op: opId, p_balance_after: r.balance });
  if (doneErr) {
    console.error('card_op_complete failed after provider credit', opId, doneErr.message);
    return fail('review', "Your card was topped up, but we're finishing the record. It will show shortly. Please don't try again.");
  }
  return reply({ ok: true, seconds, balance_seconds: r.balance });
}

// ─── Freeze (hold the wash time) and unfreeze (give it back) ──────
export async function moveBalance(db: Admin, card: CardRow, kind: 'hold' | 'release'): Promise<Response> {
  let before: number;
  try { before = await getBalance(card.card_no); } catch { return UNAVAILABLE; }

  const seconds = kind === 'hold' ? Math.max(0, before) : Math.max(0, card.held_seconds);
  const { data: opId, error } = await db.rpc('card_op_begin_move', {
    p_user: card.user_id, p_card_no: card.card_no, p_kind: kind, p_seconds: seconds, p_balance_before: before,
  });
  if (error) return rpcError(error.message);

  let after = before;
  let heldSeconds = seconds;
  if (seconds > 0) {
    const r = await applyDelta(card.card_no, before, kind === 'hold' ? -seconds : seconds);
    if (r.state === 'failed') {
      await db.rpc('card_op_fail', { p_op: opId, p_error: r.error });
      return fail('provider_rejected', kind === 'hold'
        ? "We couldn't freeze the card right now. Please try again."
        : "We couldn't unfreeze the card right now. Please try again.");
    }
    if (r.state === 'unknown') {
      await db.rpc('card_op_review', { p_op: opId, p_error: r.error });
      return fail('review', "We're still confirming this change. Please check your card again in a few minutes.");
    }
    after = r.balance;
    // A wash used time between our reading and the freeze: put the card back to zero.
    if (kind === 'hold' && after < 0) {
      const over = -after;
      try { after = (await adjust(card.card_no, over)) ?? 0; } catch { after = 0; }
      heldSeconds = Math.max(0, seconds - over);
      await db.from('card_ops').update({ seconds: heldSeconds }).eq('id', opId);
    }
  }
  const { error: doneErr } = await db.rpc('card_op_complete', { p_op: opId, p_balance_after: after });
  if (doneErr) {
    console.error('card_op_complete failed', opId, doneErr.message);
    return fail('review', "We're finishing this change. Please check your card again in a few minutes.");
  }
  return reply({
    ok: true,
    is_frozen: kind === 'hold',
    held_seconds: kind === 'hold' ? card.held_seconds + heldSeconds : Math.max(0, card.held_seconds - seconds),
    balance_seconds: after,
  });
}

export async function recordBalance(db: Admin, cardNo: string, balance: number): Promise<number> {
  const { data, error } = await db.rpc('card_record_balance', { p_card_no: cardNo, p_balance: balance });
  if (error) throw error;
  return Number(data) || 0;
}
