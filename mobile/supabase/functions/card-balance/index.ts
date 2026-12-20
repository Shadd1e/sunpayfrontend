// Returns the card's current wash time. Called by the app when the Card tab is open.
import { admin, CORS, fail, getBalance, getCardRow, recordBalance, reply, requireUser } from '../_shared/card.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const db = admin();
    const userId = await requireUser(req, db);
    if (!userId) return reply({ ok: false, code: 'unauthorized', message: 'Please sign in again.' }, 401);

    const card = await getCardRow(db, userId);
    if (!card) return fail('no_card', 'No SunPay Card is linked to your account.');

    try {
      const balance = await getBalance(card.card_no);
      await recordBalance(db, card.card_no, balance);       // also notes a wash if the balance dropped
      const fresh = await getCardRow(db, userId);
      return reply({
        ok: true,
        balance_seconds: fresh?.balance_seconds ?? balance,
        held_seconds: fresh?.held_seconds ?? 0,
        is_frozen: fresh?.is_frozen ?? card.is_frozen,
        checked_at: fresh?.balance_checked_at ?? new Date().toISOString(),
        stale: false,
      });
    } catch (e) {
      // Provider unreachable: show what we last knew, marked as out of date.
      console.error('card-balance provider error:', (e as Error).message);
      return reply({
        ok: true,
        balance_seconds: card.balance_seconds,
        held_seconds: card.held_seconds,
        is_frozen: card.is_frozen,
        checked_at: card.balance_checked_at,
        stale: true,
      });
    }
  } catch (e) {
    console.error('card-balance', e);
    return fail('error', 'Something went wrong. Please try again.');
  }
});
