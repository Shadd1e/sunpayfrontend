'use client'

import { useState, useEffect, useRef } from 'react'
import { BankTransferData } from '@/lib/types'

interface Props {
  amount: number
  customerEmail: string
  txRef: string
  merchantName: string
  onSuccess: (ref: string) => void
  onBack: () => void
}

const POLL_INTERVAL = 10_000
const TRANSFER_WINDOW_MINUTES = 30

export default function BankTransfer({ amount, customerEmail, txRef, merchantName, onSuccess, onBack }: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [data, setData] = useState<BankTransferData | null>(null)
  const [copied, setCopied] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(TRANSFER_WINDOW_MINUTES * 60)
  const [pollingStatus, setPollingStatus] = useState<'waiting' | 'confirmed' | 'expired'>('waiting')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    generateAccount()
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [])

  const generateAccount = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/flw-bank-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, email: customerEmail || 'checkout@sunpay.com.ng', tx_ref: txRef }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to generate account')

      setData({
        bankName: json.bank_name,
        accountNumber: json.account_number,
        accountName: json.account_name,
        amount,
        txRef,
        flwRef: json.flw_ref,
        expiresAt: new Date(Date.now() + TRANSFER_WINDOW_MINUTES * 60 * 1000),
      })
      startPolling(json.flw_ref)
      startTimer()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const startTimer = () => {
    timerRef.current = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current!)
          setPollingStatus('expired')
          return 0
        }
        return s - 1
      })
    }, 1000)
  }

  const startPolling = (flwRef: string) => {
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/flw-verify?tx_ref=${encodeURIComponent(txRef)}`)
        const json = await res.json()
        if (json.status === 'successful') {
          clearInterval(pollRef.current!)
          clearInterval(timerRef.current!)
          setPollingStatus('confirmed')
          onSuccess(txRef)
        }
      } catch {}
    }, POLL_INTERVAL)
  }

  const copyAccount = async () => {
    if (!data) return
    await navigator.clipboard.writeText(data.accountNumber)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3">
        <div className="spinner !border-gold !border-t-gold/30" style={{ width: 32, height: 32, borderWidth: 3 }} />
        <p className="text-sm text-sp-muted">Generating your account number…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sp-error text-sm">{error}</p>
        <button onClick={generateAccount} className="w-full py-4 bg-gold text-white font-semibold rounded-btn">
          Try Again
        </button>
        <button onClick={onBack} className="w-full py-3 text-sp-muted text-sm">
          Back
        </button>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-sp-muted hover:text-sp-primary transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
        <h2 className="text-lg font-semibold text-sp-primary">Bank Transfer</h2>
        <p className="text-sm text-sp-muted">Transfer the exact amount to complete payment</p>
      </div>

      {/* Bank details card */}
      <div className="bg-white rounded-card border border-sp-border p-5 shadow-card flex flex-col gap-4">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-xs text-sp-muted mb-0.5">Bank</p>
            <p className="text-lg font-bold text-sp-primary">{data.bankName}</p>
          </div>
          <div className={`text-xs font-semibold px-2 py-1 rounded-full ${
            secondsLeft > 60 ? 'bg-gold/10 text-gold' : 'bg-sp-error/10 text-sp-error countdown-critical'
          }`}>
            {formatTime(secondsLeft)}
          </div>
        </div>

        <div>
          <p className="text-xs text-sp-muted mb-1">Account Number</p>
          <div className="flex items-center justify-between bg-sp-bg rounded-btn px-4 py-3 border border-sp-border">
            <span className="text-2xl font-bold text-sp-primary tracking-widest">{data.accountNumber}</span>
            <button onClick={copyAccount} className="ml-3 text-gold font-semibold text-sm flex items-center gap-1.5 hover:text-yellow-600 transition-colors">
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
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-sp-muted mb-0.5">Account Name</p>
            <p className="text-sm font-medium text-sp-primary">{data.accountName}</p>
          </div>
          <div>
            <p className="text-xs text-sp-muted mb-0.5">Amount</p>
            <p className="text-sm font-bold text-sp-primary">
              ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        <div className="bg-gold/10 rounded-btn px-3 py-2.5 flex items-start gap-2">
          <svg className="w-4 h-4 text-gold mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <div className="text-xs text-sp-primary">
            <p className="font-semibold">Transfer exact amount</p>
            <p className="text-sp-muted mt-0.5">Include reference <span className="font-mono font-semibold">{txRef.slice(-8).toUpperCase()}</span> in narration</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="w-2 h-2 rounded-full bg-gold pulse-dot flex-shrink-0" />
        <p className="text-sm text-sp-muted">Waiting for payment confirmation…</p>
      </div>
    </div>
  )
}
