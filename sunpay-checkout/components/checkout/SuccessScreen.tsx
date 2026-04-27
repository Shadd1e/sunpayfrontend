'use client'

import { useRef, useState } from 'react'
import { SuccessData } from '@/lib/types'

interface Props {
  data: SuccessData
  redirectUrl?: string
}

export default function SuccessScreen({ data, redirectUrl }: Props) {
  const [downloading, setDownloading] = useState(false)
  const receiptRef = useRef<HTMLDivElement>(null)

  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '2348000000000'
  const whatsappMsg = encodeURIComponent(
    `Hello SunPay Support, I need help with a payment.\nTransaction Reference: ${data.transactionRef}\nAmount: ₦${data.amount.toLocaleString()}\nMerchant: ${data.merchantName}\nDate: ${data.paidAt}`
  )

  const handleDownloadReceipt = async () => {
    if (!receiptRef.current || downloading) return
    setDownloading(true)
    try {
      const html2canvas = (await import('html2canvas')).default
      const canvas = await html2canvas(receiptRef.current, {
        scale: 2,
        backgroundColor: '#FAFAF8',
        useCORS: true,
      })
      const link = document.createElement('a')
      link.download = `sunpay-receipt-${data.transactionRef}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
    } catch (e) {
      console.error('Receipt download failed', e)
    } finally {
      setDownloading(false)
    }
  }

  const handleDone = () => {
    if (redirectUrl) {
      window.location.href = redirectUrl
    } else {
      window.close()
    }
  }

  const methodLabel: Record<string, string> = {
    card: 'Card Payment',
    bank: 'Bank Transfer',
    ussd: 'USSD',
    crypto: 'Crypto',
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Hidden receipt for download */}
      <div
        ref={receiptRef}
        className="fixed -left-[9999px] top-0 w-[400px] bg-sp-bg p-8 font-lexend"
        aria-hidden
      >
        <div className="flex items-center gap-2 mb-6">
          <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center">
            <span className="text-white text-sm font-bold">S</span>
          </div>
          <span className="text-lg font-semibold text-sp-primary">SunPay</span>
        </div>
        <div className="border-b border-sp-border pb-4 mb-4">
          <p className="text-2xl font-bold text-sp-success">Payment Confirmed</p>
          <p className="text-sm text-sp-muted mt-1">Sun Jade Nigeria Limited</p>
        </div>
        <div className="space-y-3">
          {[
            ['Merchant', data.merchantName],
            ['Amount', `₦${data.amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`],
            ['Method', methodLabel[data.method] || data.method],
            ['Reference', data.transactionRef],
            ['Date & Time', data.paidAt],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between">
              <span className="text-sm text-sp-muted">{label}</span>
              <span className="text-sm font-semibold text-sp-primary text-right max-w-[60%] break-all">{value}</span>
            </div>
          ))}
        </div>
        <div className="mt-6 pt-4 border-t border-sp-border text-center">
          <p className="text-xs text-sp-muted">pay.sunpay.com.ng · Secured by SunPay</p>
          <p className="text-xs text-sp-muted mt-1">© 2026 Sun Jade Nigeria Limited</p>
        </div>
      </div>

      {/* Success animation */}
      <div className="flex flex-col items-center gap-4 py-4">
        <div className="relative success-ring">
          <div className="w-20 h-20 rounded-full border-4 border-gold flex items-center justify-center bg-white">
            <svg className="w-10 h-10 text-sp-success" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-sp-primary">Payment Confirmed</h2>
          <p className="text-sp-muted mt-1">{data.merchantName}</p>
        </div>
      </div>

      {/* Details card */}
      <div className="bg-white rounded-card border border-sp-border shadow-card p-5 flex flex-col gap-3">
        <div className="text-center pb-3 border-b border-sp-border">
          <p className="text-xs text-sp-muted">Amount Paid</p>
          <p className="text-3xl font-bold text-sp-primary mt-1">
            ₦{data.amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>

        {[
          ['Transaction Reference', data.transactionRef],
          ['Payment Method', methodLabel[data.method] || data.method],
          ['Date & Time', data.paidAt],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between items-start gap-3">
            <span className="text-xs text-sp-muted flex-shrink-0">{label}</span>
            <span className="text-xs font-semibold text-sp-primary text-right break-all">{value}</span>
          </div>
        ))}
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-3">
        <button
          onClick={handleDownloadReceipt}
          disabled={downloading}
          className="w-full py-3.5 border-2 border-sp-border text-sp-primary font-semibold rounded-btn hover:border-gold/40 active:scale-[0.98] transition-all text-sm flex items-center justify-center gap-2"
        >
          {downloading ? (
            <>
              <span className="spinner !border-gold/30 !border-t-gold" />
              Generating receipt…
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Download Receipt
            </>
          )}
        </button>

        <a
          href={`https://wa.me/${whatsappNumber}?text=${whatsappMsg}`}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-3.5 border-2 border-[#25D366]/30 text-[#25D366] font-semibold rounded-btn hover:bg-[#25D366]/5 active:scale-[0.98] transition-all text-sm flex items-center justify-center gap-2"
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
          WhatsApp Support
        </a>

        <button
          onClick={handleDone}
          className="w-full py-4 bg-gold text-white font-semibold rounded-btn hover:bg-yellow-500 active:scale-[0.98] transition-all text-base"
        >
          {redirectUrl ? 'Return to Merchant' : 'Done'}
        </button>
      </div>
    </div>
  )
}
