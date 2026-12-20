// Freeze: the card's wash time is moved off the card and held safely, so a lost card is useless.
// Unfreeze: the held time is put back. (The provider API has no freeze switch of its own.)
import { admin, CORS, fail, getCardRow, moveBalance, reply, requireUser } from '../_shared/card.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const db = admin();
    const userId = await requireUser(req, db);
    if (!userId) return reply({ ok: false, code: 'unauthorized', message: 'Please sign in again.' }, 401);

    const body = await req.json().catch(() => ({}));
    if (typeof body?.freeze !== 'boolean') return fail('error', 'Invalid request.');

    const card = await getCardRow(db, userId);
    if (!card) return fail('no_card', 'No SunPay Card is linked to your account.');

    // Already in the requested state.
    if (body.freeze && card.is_frozen && (card.balance_seconds ?? 0) <= 0) {
      return reply({ ok: true, is_frozen: true, held_seconds: card.held_seconds, balance_seconds: card.balance_seconds ?? 0 });
    }
    if (!body.freeze && !card.is_frozen) {
      return reply({ ok: true, is_frozen: false, held_seconds: 0, balance_seconds: card.balance_seconds });
    }
    return await moveBalance(db, card, body.freeze ? 'hold' : 'release');
  } catch (e) {
    console.error('card-freeze', e);
    return fail('error', 'Something went wrong. Please try again.');
  }
});
