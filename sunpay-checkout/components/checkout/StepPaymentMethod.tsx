'use client'

import { useState } from 'react'
import { PaymentMethod } from '@/lib/types'

interface Props {
  amount: number
  onPay: (method: PaymentMethod) => void
  onBack: () => void
}

const METHODS: Array<{
  id: PaymentMethod
  title: string
  subtitle: string
  icon: React.ReactNode
  badge?: React.ReactNode
}> = [
  {
    id: 'card',
    title: 'Pay with Card',
    subtitle: 'Mastercard, Visa, Verve',
    icon: <CardIcon />,
  },
  {
    id: 'bank',
    title: 'Pay via Bank Transfer',
    subtitle: 'Opay, Kuda, GTBank, any Nigerian bank',
    icon: <BankIcon />,
  },
  {
    id: 'ussd',
    title: 'Pay via USSD',
    subtitle: 'No internet needed after dialling',
    icon: <PhoneIcon />,
  },
  {
    id: 'crypto',
    title: 'Pay with Crypto',
    subtitle: 'USDT, Bitcoin, Ethereum and more',
    icon: <CryptoIcon />,
    badge: <BitnobBadge />,
  },
]

export default function StepPaymentMethod({ amount, onPay, onBack }: Props) {
  const [selected, setSelected] = useState<PaymentMethod | null>(null)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-sp-muted hover:text-sp-primary transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <p className="text-xs text-sp-muted">Amount</p>
        <p className="text-2xl font-bold text-sp-primary">
          ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {METHODS.map((method) => (
          <button
            key={method.id}
            onClick={() => setSelected(method.id)}
            className={`w-full flex items-center gap-4 p-4 rounded-card border-2 text-left transition-all active:scale-[0.98] ${
              selected === method.id
                ? 'border-gold bg-gold/5 shadow-sm'
                : 'border-sp-border bg-white hover:border-gold/40'
            }`}
          >
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${
              selected === method.id ? 'bg-gold/15' : 'bg-sp-bg'
            }`}>
              {method.icon}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sp-primary text-sm">{method.title}</p>
              <p className="text-xs text-sp-muted mt-0.5">{method.subtitle}</p>
              {method.badge && <div className="mt-1.5">{method.badge}</div>}
            </div>
            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
              selected === method.id ? 'border-gold bg-gold' : 'border-sp-border'
            }`}>
              {selected === method.id && (
                <div className="w-2 h-2 rounded-full bg-white" />
              )}
            </div>
          </button>
        ))}

        {/* Coming Soon */}
        {[
          { title: 'Pay with SunPay App', subtitle: 'Pay directly from your SunPay balance' },
          { title: 'Pay with Apple Pay', subtitle: 'Quick payment with Apple Pay' },
        ].map((item) => (
          <div key={item.title} className="w-full flex items-center gap-4 p-4 rounded-card border-2 border-sp-border/50 bg-white opacity-50 cursor-not-allowed select-none">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 bg-sp-bg">
              <div className="w-5 h-5 rounded bg-sp-border" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-sp-primary text-sm">{item.title}</p>
                <span className="text-[10px] font-semibold bg-sp-muted/20 text-sp-muted px-1.5 py-0.5 rounded-full">Coming Soon</span>
              </div>
              <p className="text-xs text-sp-muted mt-0.5">{item.subtitle}</p>
            </div>
          </div>
        ))}
      </div>

      <button
        onClick={() => selected && onPay(selected)}
        disabled={!selected}
        className={`w-full py-4 font-semibold rounded-btn transition-all text-base ${
          selected
            ? 'bg-gold text-white hover:bg-yellow-500 active:scale-[0.98]'
            : 'bg-sp-border text-sp-muted cursor-not-allowed'
        }`}
      >
        Pay Now
      </button>
    </div>
  )
}

function CardIcon() {
  return (
    <svg className="w-5 h-5 text-sp-primary" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
    </svg>
  )
}

function BankIcon() {
  return (
    <svg className="w-5 h-5 text-sp-primary" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z" />
    </svg>
  )
}

function PhoneIcon() {
  return (
    <svg className="w-5 h-5 text-sp-primary" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
    </svg>
  )
}

function CryptoIcon() {
  return (
    <svg className="w-5 h-5 text-sp-primary" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
    </svg>
  )
}

function BitnobBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sp-muted bg-sp-bg px-2 py-0.5 rounded-full border border-sp-border">
      Powered by Bitnob
    </span>
  )
}
