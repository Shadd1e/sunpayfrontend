'use client'

import { useState, useRef } from 'react'
import { NIGERIAN_BANKS } from '@/lib/types'

interface Props {
  amount: number
  customerEmail: string
  txRef: string
  onSuccess: (ref: string) => void
  onBack: () => void
}

export default function USSDPayment({ amount, customerEmail, txRef, onSuccess, onBack }: Props) {
  const [selectedBank, setSelectedBank] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [ussdCode, setUssdCode] = useState('')
  const [instruction, setInstruction] = useState('')
  const [flwId, setFlwId] = useState<number | null>(null)
  const [step, setStep] = useState<'select' | 'dial'>('select')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const handleGenerate = async () => {
    if (!selectedBank) return
    setLoading(true)
    setError('')

    try {
      const res = await fetch('/api/flw-ussd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          email: customerEmail || 'checkout@sunpay.com.ng',
          tx_ref: txRef,
          account_bank: selectedBank,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to generate USSD code')

      const code = json.payment_code || json.note || ''
      setUssdCode(code)
      setInstruction(json.note || `Dial the code below to complete your ₦${amount.toLocaleString()} payment`)
      setFlwId(json.flw_id)
      setStep('dial')
      startPolling(txRef)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const startPolling = (ref: string) => {
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/flw-verify?tx_ref=${encodeURIComponent(ref)}`)
        const json = await res.json()
        if (json.status === 'successful') {
          clearInterval(pollRef.current!)
          onSuccess(ref)
        }
      } catch {}
    }, 10_000)
  }

  const bankName = NIGERIAN_BANKS.find((b) => b.code === selectedBank)?.name || ''

  if (step === 'dial') {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="text-lg font-semibold text-sp-primary">Dial USSD Code</h2>
          <p className="text-sm text-sp-muted mt-1">
            ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} via {bankName}
          </p>
        </div>

        <div className="bg-white rounded-card border border-sp-border p-6 shadow-card text-center">
          <p className="text-xs text-sp-muted mb-3">Dial this code on your phone</p>
          <p className="text-3xl font-bold text-sp-primary font-mono tracking-wider bg-sp-bg rounded-btn py-3 px-4">
            {ussdCode || '...'}
          </p>
          <p className="text-xs text-sp-muted mt-4 leading-relaxed">{instruction}</p>
        </div>

        <div className="bg-gold/10 rounded-btn px-3 py-2.5">
          <p className="text-xs text-sp-primary font-semibold">Instructions</p>
          <ol className="text-xs text-sp-muted mt-1.5 space-y-1 list-decimal list-inside">
            <li>Open your phone dialler</li>
            <li>Dial the USSD code above</li>
            <li>Follow the on-screen prompts</li>
            <li>Confirm your PIN when requested</li>
            <li>This page will update automatically</li>
          </ol>
        </div>

        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-gold pulse-dot flex-shrink-0" />
          <p className="text-sm text-sp-muted">Waiting for payment confirmation…</p>
        </div>
      </div>
    )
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
        <h2 className="text-lg font-semibold text-sp-primary">Pay via USSD</h2>
        <p className="text-sm text-sp-muted mt-1">No internet needed after dialling</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-sp-primary mb-2">Select your bank</label>
        <select
          value={selectedBank}
          onChange={(e) => setSelectedBank(e.target.value)}
          className="w-full px-4 py-3.5 rounded-btn border border-sp-border bg-white text-sp-primary focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 transition-all appearance-none"
        >
          <option value="">Choose a bank…</option>
          {NIGERIAN_BANKS.map((bank) => (
            <option key={bank.code} value={bank.code}>{bank.name}</option>
          ))}
        </select>
      </div>

      {error && <p className="text-sm text-sp-error">{error}</p>}

      <div className="flex items-center gap-2 text-xs text-sp-muted bg-sp-bg rounded-btn px-3 py-2 border border-sp-border">
        <svg className="w-4 h-4 text-gold flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
        </svg>
        <span>
          Amount: <span className="font-semibold text-sp-primary">
            ₦{amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}
          </span>
        </span>
      </div>

      <button
        onClick={handleGenerate}
        disabled={!selectedBank || loading}
        className={`w-full py-4 font-semibold rounded-btn transition-all text-base flex items-center justify-center gap-2 ${
          selectedBank && !loading
            ? 'bg-gold text-white hover:bg-yellow-500 active:scale-[0.98]'
            : 'bg-sp-border text-sp-muted cursor-not-allowed'
        }`}
      >
        {loading ? (
          <>
            <span className="spinner" />
            Generating code…
          </>
        ) : (
          'Generate USSD Code'
        )}
      </button>
    </div>
  )
}
