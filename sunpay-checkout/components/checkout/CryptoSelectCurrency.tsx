'use client'

import { useState } from 'react'
import { CRYPTO_CURRENCIES, CryptoCurrencyId } from '@/lib/types'

interface Props {
  amount: number
  onSelect: (currencyId: CryptoCurrencyId) => void
  onBack: () => void
}

export default function CryptoSelectCurrency({ amount, onSelect, onBack }: Props) {
  const [selected, setSelected] = useState<CryptoCurrencyId | null>(null)

  const tooSmall = amount < 500

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-sp-muted hover:text-sp-primary transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <h2 className="text-lg font-semibold text-sp-primary">Pay with Crypto</h2>
        <p className="text-sm text-sp-muted mt-1">Select your preferred cryptocurrency</p>
      </div>

      {tooSmall && (
        <div className="bg-sp-error/10 border border-sp-error/20 rounded-btn px-4 py-3">
          <p className="text-sm text-sp-error font-medium">Minimum crypto payment is ₦500</p>
        </div>
      )}

      <div className="bg-sp-error/5 border border-sp-error/20 rounded-btn px-4 py-3 flex items-start gap-2">
        <svg className="w-4 h-4 text-sp-error mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        <p className="text-xs text-sp-error">
          <span className="font-semibold">Warning:</span> Send only the selected currency on the correct network. Wrong network = lost funds.
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        {CRYPTO_CURRENCIES.map((coin) => (
          <button
            key={coin.id}
            onClick={() => setSelected(coin.id)}
            disabled={tooSmall}
            className={`w-full flex items-center gap-4 p-4 rounded-card border-2 text-left transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
              selected === coin.id
                ? 'border-gold bg-gold/5'
                : 'border-sp-border bg-white hover:border-gold/40'
            }`}
          >
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
              style={{ backgroundColor: coin.color }}
            >
              {coin.symbol.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sp-primary text-sm">{coin.symbol}</span>
                {coin.recommended && (
                  <span className="text-[10px] font-semibold bg-gold/15 text-gold px-1.5 py-0.5 rounded-full">Recommended</span>
                )}
              </div>
              <p className="text-xs text-sp-muted mt-0.5">{coin.network}</p>
              <p className="text-xs text-sp-muted">{coin.description}</p>
            </div>
            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
              selected === coin.id ? 'border-gold bg-gold' : 'border-sp-border'
            }`}>
              {selected === coin.id && <div className="w-2 h-2 rounded-full bg-white" />}
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-center gap-1.5 py-1">
        <span className="text-xs text-sp-muted">Powered by</span>
        <span className="text-xs font-bold text-sp-primary">Bitnob</span>
      </div>

      <button
        onClick={() => selected && onSelect(selected)}
        disabled={!selected || tooSmall}
        className={`w-full py-4 font-semibold rounded-btn transition-all text-base ${
          selected && !tooSmall
            ? 'bg-gold text-white hover:bg-yellow-500 active:scale-[0.98]'
            : 'bg-sp-border text-sp-muted cursor-not-allowed'
        }`}
      >
        Continue
      </button>
    </div>
  )
}
