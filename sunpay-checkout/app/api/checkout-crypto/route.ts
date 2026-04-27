import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const BITNOB_API_KEY = process.env.BITNOB_API_KEY!
const BITNOB_BASE_URL = process.env.BITNOB_BASE_URL || 'https://sandboxapi.bitnob.co'

const USD_TO_NGN = 1600

const CURRENCY_MAP: Record<string, { currency: string; network: string }> = {
  USDT_TRON: { currency: 'USDT', network: 'TRON' },
  USDT_ETH:  { currency: 'USDT', network: 'ETHEREUM' },
  USDC:      { currency: 'USDC', network: 'ETHEREUM' },
  BTC:       { currency: 'BTC',  network: 'BITCOIN' },
  ETH:       { currency: 'ETH',  network: 'ETHEREUM' },
}

export async function POST(req: NextRequest) {
  try {
    const { merchant_uuid, ngn_amount, currency, customer_email } = await req.json()

    if (!merchant_uuid || !ngn_amount || !currency || !CURRENCY_MAP[currency]) {
      return NextResponse.json({ error: 'merchant_uuid, ngn_amount, and valid currency required' }, { status: 400 })
    }

    const usdAmount = ngn_amount / USD_TO_NGN
    const reference = `CHK-CRYPTO-${merchant_uuid.slice(0, 8)}-${Date.now()}`
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
    const { currency: bitnobCurrency, network: bitnobNetwork } = CURRENCY_MAP[currency]

    const bitnobRes = await fetch(`${BITNOB_BASE_URL}/api/v1/addresses/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${BITNOB_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customerEmail: customer_email || `checkout-${merchant_uuid.slice(0, 8)}@sunpay.internal`,
        label: reference,
        currency: bitnobCurrency,
        network: bitnobNetwork,
      }),
    })

    const bitnobJson = await bitnobRes.json()
    if (!bitnobJson.status || !bitnobJson.data?.address) {
      return NextResponse.json({ error: bitnobJson.message || 'Failed to generate address' }, { status: 400 })
    }

    const address = bitnobJson.data.address
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    await supabase.from('crypto_transactions').insert({
      reference,
      user_id: merchant_uuid,
      merchant_id: merchant_uuid,
      currency,
      suncoins_amount: ngn_amount,
      ngn_amount,
      usd_amount: usdAmount,
      address,
      status: 'pending',
      expires_at: expiresAt,
    })

    return NextResponse.json({
      reference,
      address,
      currency,
      usd_amount: usdAmount,
      expires_at: expiresAt,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
