'use client'

import { useState } from 'react'
import { Merchant } from '@/lib/types'

interface Props {
  merchant: Merchant
  amount: number
  product: string
  onContinue: (amount: number) => void
}

export default function StepMerchantInfo({ merchant, amount, product, onContinue }: Props) {
  const [customAmount, setCustomAmount] = useState('')
  const [amountError, setAmountError] = useState('')
  const hasFixedAmount = amount > 0

  const handleContinue = () => {
    if (hasFixedAmount) {
      onContinue(amount)
      return
    }

    const parsed = parseFloat(customAmount.replace(/,/g, ''))
    if (!parsed || parsed < 500) {
      setAmountError('Minimum payment amount is ₦500')
      return
    }
    setAmountError('')
    onContinue(parsed)
  }

  const displayName = product || `Pay ${merchant.business_name}`

  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center mx-auto mb-3">
          <span className="text-2xl font-bold text-gold">
            {merchant.business_name.charAt(0).toUpperCase()}
          </span>
        </div>
        <h1 className="text-xl font-semibold text-sp-primary">{merchant.business_name}</h1>
        <p className="text-sm text-sp-muted mt-1">{displayName}</p>
      </div>

      {hasFixedAmount ? (
        <div className="text-center bg-sp-bg rounded-card p-4 border border-sp-border">
          <p className="text-xs text-sp-muted mb-1">Amount to pay</p>
          <p className="text-4xl font-bold text-sp-primary">
            ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      ) : (
        <div>
          <label className="block text-sm font-medium text-sp-primary mb-2">Enter amount</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sp-primary font-semibold text-lg">₦</span>
            <input
              type="number"
              min="500"
              placeholder="0.00"
              value={customAmount}
              onChange={(e) => {
                setCustomAmount(e.target.value)
                setAmountError('')
              }}
              className="w-full pl-9 pr-4 py-3.5 rounded-btn border border-sp-border text-xl font-semibold text-sp-primary bg-white focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all"
            />
          </div>
          {amountError && (
            <p className="mt-2 text-sm text-sp-error">{amountError}</p>
          )}
          <p className="mt-1.5 text-xs text-sp-muted">Minimum: ₦500</p>
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-sp-muted bg-sp-bg rounded-btn px-3 py-2 border border-sp-border">
        <svg className="w-3.5 h-3.5 text-sp-success flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
        </svg>
        <span>SSL encrypted · Secured by SunPay · Sun Jade Nigeria Limited</span>
      </div>

      <button
        onClick={handleContinue}
        className="w-full py-4 bg-gold text-white font-semibold rounded-btn hover:bg-yellow-500 active:scale-[0.98] transition-all text-base"
      >
        Continue
      </button>
    </div>
  )
}
