// Moves money from the SunPay wallet onto the card as wash time.
import { admin, CORS, fail, reply, requireUser, runLoad } from '../_shared/card.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const db = admin();
    const userId = await requireUser(req, db);
    if (!userId) return reply({ ok: false, code: 'unauthorized', message: 'Please sign in again.' }, 401);

    const body = await req.json().catch(() => ({}));
    return await runLoad(db, userId, Number(body?.amount));
  } catch (e) {
    console.error('card-load', e);
    return fail('error', 'Something went wrong. Please try again.');
  }
});
