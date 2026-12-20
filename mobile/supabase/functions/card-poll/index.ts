// Runs on a schedule (pg_cron). Reads card balances so washes show up in History,
// and enforces freezes: a frozen card that has wash time again gets it held.
import { admin, getBalance, moveBalance, recordBalance, reply, type CardRow } from '../_shared/card.ts';

const BUDGET_MS = 110_000;   // stay under the free plan's 150 s limit
const CONCURRENCY = 5;

Deno.serve(async (req) => {
  const secret = Deno.env.get('CARD_POLL_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return reply({ ok: false }, 401);

  const db = admin();
  const started = Date.now();

  // Anything stuck "pending" for 5+ minutes needs a person to look at it.
  await db.from('card_ops')
    .update({ status: 'review', error: 'Stuck pending for over 5 minutes' })
    .eq('status', 'pending')
    .lt('created_at', new Date(started - 5 * 60_000).toISOString());

  const { data: s } = await db.from('card_settings').select('poll_active_seconds, poll_idle_seconds').maybeSingle();
  const activeMs = (s?.poll_active_seconds ?? 60) * 1000;
  const idleMs = (s?.poll_idle_seconds ?? 600) * 1000;

  const { data: cards, error } = await db
    .from('nfc_cards')
    .select('user_id, card_no, is_frozen, held_seconds, balance_seconds, balance_checked_at')
    .order('balance_checked_at', { ascending: true, nullsFirst: true })
    .limit(300);
  if (error) return reply({ ok: false, error: error.message }, 500);

  const due = ((cards ?? []) as CardRow[]).filter((c) => {
    if (!c.balance_checked_at) return true;
    const every = (c.balance_seconds ?? 1) > 0 ? activeMs : idleMs;
    return started - new Date(c.balance_checked_at).getTime() >= every - 5_000;
  });

  const stats = { due: due.length, checked: 0, failed: 0, washes: 0, held: 0 };
  const queue = [...due];
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      if (Date.now() - started > BUDGET_MS) return;
      try {
        const bal = await getBalance(c.card_no);
        const used = await recordBalance(db, c.card_no, bal);
        stats.checked++;
        if (used > 0) stats.washes++;
        if (c.is_frozen && bal > 0) {                   // frozen but spendable: hold it
          const r = await moveBalance(db, c, 'hold');
          if ((await r.clone().json()).ok) stats.held++;
        }
      } catch (e) {
        stats.failed++;
        console.error('card-poll', c.card_no.slice(-4), (e as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return reply({ ok: true, ...stats });
});
