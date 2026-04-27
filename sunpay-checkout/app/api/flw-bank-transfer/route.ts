import { NextRequest, NextResponse } from 'next/server'

const FLW_SECRET_KEY = process.env.FLW_SECRET_KEY!
const FLW_BASE = 'https://api.flutterwave.com/v3'

export async function POST(req: NextRequest) {
  try {
    const { amount, email, tx_ref, narration } = await req.json()

    if (!amount || !email || !tx_ref) {
      return NextResponse.json({ error: 'amount, email, tx_ref required' }, { status: 400 })
    }

    const res = await fetch(`${FLW_BASE}/virtual-account-numbers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        is_permanent: false,
        tx_ref,
        amount,
        currency: 'NGN',
        narration: narration || `SunPay checkout ${tx_ref}`,
        frequency: 1,
      }),
    })

    const data = await res.json()

    if (data.status !== 'success') {
      return NextResponse.json({ error: data.message || 'Failed to generate account' }, { status: 400 })
    }

    return NextResponse.json({
      bank_name: data.data.bank_name,
      account_number: data.data.account_number,
      account_name: data.data.account_name || 'SunPay Checkout',
      amount: data.data.amount,
      flw_ref: data.data.flw_ref,
      order_ref: data.data.order_ref,
      expires_at: data.data.expiry_date,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
