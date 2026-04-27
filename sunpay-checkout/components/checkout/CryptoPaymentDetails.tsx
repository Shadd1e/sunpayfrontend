'use client'

import { useState, useEffect, useRef } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '@/lib/supabase'
import { CryptoData, CRYPTO_CURRENCIES, CryptoCurrencyId } from '@/lib/types'

interface Props {
  merchantUuid: string
  merchantName: string
  amount: number
  currencyId: CryptoCurrencyId
  customerEmail: string
  onSuccess: (ref: string) => void
  onBack: () => void
}

const USD_TO_NGN = 1600

export default function CryptoPaymentDetails({
  merchantUuid,
  merchantName,
  amount,
  currencyId,
  customerEmail,
  onSuccess,
  onBack,
}: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<CryptoData | null>(null)
  const [copied, setCopied] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(15 * 60)
  const [expired, setExpired] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  const coin = CRYPTO_CURRENCIES.find((c) => c.id === currencyId)!

  useEffect(() => {
    generateAddress()
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (realtimeRef.current) realtimeRef.current.unsubscribe()
    }
  }, [])

  const generateAddress = async () => {
    setLoading(true)
    setError('')
    setExpired(false)
    setSecondsLeft(15 * 60)

    try {
      const res = await fetch('/api/checkout-crypto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchant_uuid: merchantUuid,
          ngn_amount: amount,
          currency: currencyId,
          customer_email: customerEmail,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to generate address')

      const usdAmount = json.usd_amount
      const cryptoAmount = parseFloat(usdAmount.toFixed(8))

      setData({
        reference: json.reference,
        address: json.address,
        currency: currencyId,
        cryptoAmount,
        ngnAmount: amount,
        usdAmount,
        expiresAt: json.expires_at,
        network: coin.network,
        symbol: coin.symbol,
      })

      startTimer()
      subscribeToRealtime(json.reference)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current!)
          setExpired(true)
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  const subscribeToRealtime = (reference: string) => {
    if (realtimeRef.current) realtimeRef.current.unsubscribe()

    realtimeRef.current = supabase
      .channel(`crypto-checkout-${reference}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'crypto_transactions',
          filter: `reference=eq.${reference}`,
        },
        (payload) => {
          const status = payload.new?.status
          if (status === 'confirmed') {
            clearInterval(timerRef.current!)
            onSuccess(reference)
          }
        }
      )
      .subscribe()
  }

  const copyAddress = async () => {
    if (!data) return
    await navigator.clipboard.writeText(data.address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
  }

  const isCritical = secondsLeft < 120

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-gold/30 border-t-gold animate-spin" />
        <p className="text-sm text-sp-muted">Generating payment address…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sp-error text-sm">{error}</p>
        <button onClick={generateAddress} className="w-full py-4 bg-gold text-white font-semibold rounded-btn">Try Again</button>
        <button onClick={onBack} className="w-full py-3 text-sp-muted text-sm">Back</button>
      </div>
    )
  }

  if (expired) {
    return (
      <div className="flex flex-col items-center gap-5 py-6">
        <div className="w-16 h-16 rounded-full bg-sp-error/10 flex items-center justify-center">
          <svg className="w-8 h-8 text-sp-error" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <div className="text-center">
          <p className="text-lg font-semibold text-sp-primary">Payment window expired</p>
          <p className="text-sm text-sp-muted mt-1">The 15-minute window has passed. Generate a new address to try again.</p>
        </div>
        <button onClick={generateAddress} className="w-full py-4 bg-gold text-white font-semibold rounded-btn hover:bg-yellow-500 active:scale-[0.98] transition-all">
          Try Again
        </button>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-sp-primary">{coin.symbol} Payment</h2>
          <p className="text-xs text-sp-muted">{coin.network}</p>
        </div>
        <div className={`text-sm font-bold px-3 py-1.5 rounded-full ${
          isCritical ? 'bg-sp-error/10 text-sp-error countdown-critical' : 'bg-gold/10 text-gold'
        }`}>
          {formatTime(secondsLeft)}
        </div>
      </div>

      <div className="bg-white rounded-card border border-sp-border shadow-card p-5 flex flex-col gap-4">
        {/* Crypto amount */}
        <div className="text-center">
          <p className="text-xs text-sp-muted mb-1">Send exactly</p>
          <p className="text-3xl font-bold text-sp-primary">
            {data.cryptoAmount.toFixed(coin.symbol === 'BTC' ? 8 : 4)} {data.symbol}
          </p>
          <p className="text-xs text-sp-muted mt-1">
            ≈ ₦{data.ngnAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} at current rate
          </p>
          <p className="text-xs text-sp-muted">0.5% processing fee included</p>
        </div>

        {/* QR Code */}
        <div className="flex justify-center">
          <div className="p-3 bg-white border border-sp-border rounded-card shadow-sm">
            <QRCodeSVG value={data.address} size={160} level="M" />
          </div>
        </div>

        {/* Address */}
        <div>
          <p className="text-xs text-sp-muted mb-1.5">Deposit address</p>
          <div className="bg-sp-bg rounded-btn border border-sp-border px-3 py-3">
            <p className="text-xs font-mono text-sp-primary break-all leading-relaxed">{data.address}</p>
          </div>
          <button
            onClick={copyAddress}
            className="mt-2 w-full py-2.5 border-2 border-gold/30 text-gold font-semibold rounded-btn text-sm hover:bg-gold/5 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
          >
            {copied ? (
              <>
                <svg className="w-4 h-4 text-sp-success" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                Copied!
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.637c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184" />
                </svg>
                Copy Address
              </>
            )}
          </button>
        </div>

        <p className="text-xs text-sp-muted text-center leading-relaxed">
          Open Bybit, Binance, Trust Wallet or any crypto app and send exactly the amount above to this address
        </p>
      </div>

      {/* Warning */}
      <div className="bg-sp-error/5 border border-sp-error/20 rounded-btn px-3 py-2.5 flex items-start gap-2">
        <svg className="w-4 h-4 text-sp-error mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        <p className="text-xs text-sp-error">
          Send only <strong>{coin.symbol}</strong> on the <strong>{coin.network}</strong> network. Wrong network = lost funds.
        </p>
      </div>

      {/* Waiting indicator */}
      <div className="flex items-center gap-2">
        <div className="w-2 h-2 rounded-full bg-gold pulse-dot flex-shrink-0" />
        <p className="text-sm text-sp-muted">Waiting for payment…</p>
      </div>

      <div className="flex items-center justify-center gap-1.5">
        <span className="text-xs text-sp-muted">Powered by</span>
        <span className="text-xs font-bold text-sp-primary">Bitnob</span>
      </div>

      <button onClick={onBack} className="w-full py-3 text-sp-muted text-sm hover:text-sp-primary transition-colors">
        Cancel
      </button>
    </div>
  )
}
