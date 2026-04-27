'use client'

import { useState, useEffect } from 'react'
import { Merchant, FlutterwaveResponse } from '@/lib/types'

interface Props {
  merchant: Merchant
  amount: number
  product: string
  txRef: string
  onSuccess: (response: FlutterwaveResponse) => void
  onBack: () => void
}

export default function CardPayment({ merchant, amount, product, txRef, onSuccess, onBack }: Props) {
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [loading, setLoading] = useState(false)
  const [scriptLoaded, setScriptLoaded] = useState(false)

  useEffect(() => {
    if (document.querySelector('script[src="https://checkout.flutterwave.com/v3.js"]')) {
      setScriptLoaded(true)
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.flutterwave.com/v3.js'
    script.onload = () => setScriptLoaded(true)
    document.head.appendChild(script)
  }, [])

  const validate = () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError('Please enter a valid email address')
      return false
    }
    setEmailError('')
    return true
  }

  const handlePay = () => {
    if (!validate() || !scriptLoaded) return
    setLoading(true)

    window.FlutterwaveCheckout({
      public_key: process.env.NEXT_PUBLIC_FLW_PUBLIC_KEY!,
      tx_ref: txRef,
      amount,
      currency: 'NGN',
      payment_options: 'card',
      customer: { email, name: 'SunPay Customer' },
      customizations: {
        title: merchant.business_name,
        description: product || `Payment to ${merchant.business_name}`,
        logo: 'https://sunpay.com.ng/logo.png',
      },
      callback: (response) => {
        setLoading(false)
        if (response.status === 'successful') {
          onSuccess(response)
        }
      },
      onclose: () => {
        setLoading(false)
      },
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-sp-muted hover:text-sp-primary transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <h2 className="text-lg font-semibold text-sp-primary">Pay with Card</h2>
        <p className="text-sm text-sp-muted mt-1">
          ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} to {merchant.business_name}
        </p>
      </div>

      <div className="flex items-center gap-3 p-3 bg-sp-bg rounded-btn border border-sp-border">
        {['VISA', 'MC', 'VRV'].map((card) => (
          <div key={card} className="px-2 py-1 bg-white rounded border border-sp-border text-[10px] font-bold text-sp-muted">
            {card}
          </div>
        ))}
        <span className="text-xs text-sp-muted">Debit & credit cards accepted</span>
      </div>

      <div>
        <label className="block text-sm font-medium text-sp-primary mb-2">Your email address</label>
        <input
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setEmailError('')
          }}
          onKeyDown={(e) => e.key === 'Enter' && handlePay()}
          className="w-full px-4 py-3.5 rounded-btn border border-sp-border bg-white text-sp-primary focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all"
        />
        {emailError && <p className="mt-1.5 text-sm text-sp-error">{emailError}</p>}
        <p className="mt-1.5 text-xs text-sp-muted">Receipt will be sent to this address</p>
      </div>

      <button
        onClick={handlePay}
        disabled={loading || !scriptLoaded}
        className="w-full py-4 bg-gold text-white font-semibold rounded-btn hover:bg-yellow-500 active:scale-[0.98] transition-all text-base flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            <span className="spinner" />
            Opening payment form…
          </>
        ) : (
          `Pay ₦${amount.toLocaleString('en-NG')}`
        )}
      </button>

      <p className="text-center text-xs text-sp-muted">
        Secured by Flutterwave · 256-bit SSL encryption
      </p>
    </div>
  )
}
