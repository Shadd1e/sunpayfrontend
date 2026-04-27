import { NextRequest, NextResponse } from 'next/server'

const FLW_SECRET_KEY = process.env.FLW_SECRET_KEY!
const FLW_BASE = 'https://api.flutterwave.com/v3'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const tx_ref = searchParams.get('tx_ref')

  try {
    let url = ''
    if (id) {
      url = `${FLW_BASE}/transactions/${id}/verify`
    } else if (tx_ref) {
      url = `${FLW_BASE}/transactions?tx_ref=${tx_ref}`
    } else {
      return NextResponse.json({ error: 'id or tx_ref required' }, { status: 400 })
    }

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` },
    })

    const data = await res.json()

    if (id) {
      return NextResponse.json({
        status: data.data?.status,
        amount: data.data?.amount,
        tx_ref: data.data?.tx_ref,
        flw_ref: data.data?.flw_ref,
        currency: data.data?.currency,
        payment_type: data.data?.payment_type,
      })
    }

    const tx = data.data?.[0]
    return NextResponse.json({
      status: tx?.status,
      amount: tx?.amount,
      tx_ref: tx?.tx_ref,
      flw_ref: tx?.flw_ref,
      currency: tx?.currency,
      payment_type: tx?.payment_type,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
