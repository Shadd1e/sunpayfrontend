# SunPay Checkout

Web checkout page for SunPay — lets anyone pay a merchant without the SunPay app.

**Live URL:** https://pay.sunpay.com.ng/pay

## Quick Start

```bash
cp .env.local.example .env.local
# Fill in all values in .env.local

npm install
npm run dev
```

Test at: http://localhost:3000/pay?merchant=SP-TEST&amount=1000&product=Test+Item

## URL Parameters

| Param | Required | Description |
|-------|----------|-------------|
| `merchant` | Yes | SunPay merchant ID (e.g. `SP-00127843`) |
| `amount` | No | Amount in ₦. If missing, customer enters amount |
| `product` | No | Product/service name shown to customer |
| `redirect_url` | No | URL to redirect after successful payment |

## Environment Variables

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key |
| `NEXT_PUBLIC_FLW_PUBLIC_KEY` | Flutterwave public key (starts with `FLWPUBK_`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-side only) |
| `FLW_SECRET_KEY` | Flutterwave secret key (server-side only) |
| `FLW_SECRET_HASH` | Flutterwave webhook secret hash |
| `BITNOB_API_KEY` | Bitnob API key |
| `BITNOB_BASE_URL` | `https://sandboxapi.bitnob.co` (test) or `https://api.bitnob.co` (prod) |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | WhatsApp support number with country code |

## Deployment

1. Push to GitHub
2. Import to Vercel → **Add Project**
3. Add all environment variables from `.env.local`
4. Deploy
5. Set custom domain: `pay.sunpay.com.ng` in Vercel → Domains

## Webhook Setup

After deploying, register these webhook URLs:

**Flutterwave Dashboard** → Webhooks:
```
https://pay.sunpay.com.ng/api/flw-webhook   ← (or use Supabase edge fn URL below)
```

Or use the Supabase edge function directly:
```
https://ndvwrdunisfhvospvufo.supabase.co/functions/v1/checkout-confirm
```
Set "Secret Hash" to the same value as `FLW_SECRET_HASH` env var.

**Bitnob Dashboard** → Webhooks:
```
https://ndvwrdunisfhvospvufo.supabase.co/functions/v1/bitnob-webhook
```

## Deploy Edge Function

```bash
cd ../supabase
supabase functions deploy checkout-confirm
```

## Database

The `checkout-confirm` edge function writes to a `checkout_payments` table.
Run this migration in Supabase SQL editor:

```sql
create table if not exists checkout_payments (
  id uuid primary key default gen_random_uuid(),
  tx_ref text unique not null,
  flw_tx_id text,
  merchant_id uuid references profiles(id),
  amount numeric not null,
  currency text default 'NGN',
  payment_type text,
  customer_email text,
  status text default 'confirmed',
  confirmed_at timestamptz,
  created_at timestamptz default now()
);

alter table checkout_payments enable row level security;
```

## Enable Supabase Realtime (required for crypto)

In Supabase Dashboard → Database → Replication, add `crypto_transactions` to the `supabase_realtime` publication, or run:

```sql
alter publication supabase_realtime add table crypto_transactions;
```

## Payment Methods

| Method | Provider | Notes |
|--------|----------|-------|
| Card | Flutterwave | Inline SDK, email required |
| Bank Transfer | Flutterwave Virtual Accounts | Polls every 10s, 30min window |
| USSD | Flutterwave | All major Nigerian banks |
| Crypto | Bitnob | USDT, USDC, BTC, ETH. Realtime confirmation |
