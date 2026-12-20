# SunPay Card: setup (do these in order)

1. **Check the assumptions** at the top of `migrations/20261220_card_balance.sql`, then run the file in the
   Supabase SQL editor. It is one transaction: if it errors, nothing changes.
2. **Set the real prices**: Table Editor → `card_settings` → edit the single row
   (`price_per_minute_ngn`, `min_load_ngn`, `max_load_ngn`). The shipped values are placeholders.
3. **Add the secrets** (the provider `sign` must NEVER go in the app):
   ```
   supabase secrets set CARD_API_URL="http://v26.chapi-overall.skymii.com/openapi/card?sign=YOUR_SIGN"
   supabase secrets set CARD_POLL_SECRET="a-long-random-string"
   ```
   `CARD_API_URL` is the provider address with your sign already in it. If the provider gave the sign
   a different parameter name, use theirs.
4. **Deploy the functions**:
   ```
   supabase functions deploy card-balance card-load card-freeze
   supabase functions deploy card-poll --no-verify-jwt
   ```
5. **Schedule the poll**: Database → Extensions: enable `pg_cron` (done) and `pg_net`. Then in the SQL editor
   (replace the two placeholders):
   ```sql
   select cron.schedule('card-poll', '* * * * *', $$
     select net.http_post(
       url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/card-poll',
       headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CARD_POLL_SECRET>'),
       body    := '{}'::jsonb);
   $$);
   ```
6. **Test with ONE real card before launch**: open the Card tab (balance shows) → load ₦500 (wallet drops, card time
   rises, History shows "Card top-up") → wash or tap once (within ~1 minute History shows "Car wash (estimated)")
   → freeze (balance moves to "held") → unfreeze (time returns).

## Things to know
- The provider URL is `http://`, not `https://`. Ask them for HTTPS: the sign travels in plain text.
- Washes are **estimates** from balance drops. Real wash records need a webhook or history endpoint from the provider.
- A card action that ends in an unknown state is marked `review` in `card_ops` and the money stays held.
  See them with `select * from card_ops where status = 'review';`. To refund one:
  `select card_op_fail('<id>', 'refunded by admin');`  To accept one (the card really was credited):
  `select card_op_complete('<id>', <current balance in seconds>);`
- The account-suspension function only sets `is_frozen`. The poll job now notices a frozen card that still has
  wash time and holds it within a minute.
