import { NextRequest, NextResponse } from 'next/server'

const FLW_SECRET_KEY = process.env.FLW_SECRET_KEY!
const FLW_BASE = 'https://api.flutterwave.com/v3'

export async function POST(req: NextRequest) {
  try {
    const { amount, email, tx_ref, account_bank, phone_number } = await req.json()

    if (!amount || !email || !tx_ref || !account_bank) {
      return NextResponse.json({ error: 'amount, email, tx_ref, account_bank required' }, { status: 400 })
    }

    const res = await fetch(`${FLW_BASE}/charges?type=ussd`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref,
        account_bank,
        amount,
        currency: 'NGN',
        email,
        phone_number: phone_number || '08000000000',
        fullname: 'SunPay Customer',
      }),
    })

    const data = await res.json()

    if (data.status !== 'success') {
      return NextResponse.json({ error: data.message || 'Failed to generate USSD code' }, { status: 400 })
    }

    const auth = data.data?.meta?.authorization || {}
    const note = auth.note || auth.instruction || ''
    const paymentCode = auth.payment_code || ''

    return NextResponse.json({
      flw_ref: data.data.flw_ref,
      flw_id: data.data.id,
      payment_code: paymentCode,
      note,
      status: data.data.status,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
