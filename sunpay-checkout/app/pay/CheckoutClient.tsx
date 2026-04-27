'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import {
  CheckoutStep,
  Merchant,
  PaymentMethod,
  SuccessData,
  CryptoCurrencyId,
  FlutterwaveResponse,
} from '@/lib/types'

import StepMerchantInfo from '@/components/checkout/StepMerchantInfo'
import StepPaymentMethod from '@/components/checkout/StepPaymentMethod'
import CardPayment from '@/components/checkout/CardPayment'
import BankTransfer from '@/components/checkout/BankTransfer'
import USSDPayment from '@/components/checkout/USSDPayment'
import CryptoSelectCurrency from '@/components/checkout/CryptoSelectCurrency'
import CryptoPaymentDetails from '@/components/checkout/CryptoPaymentDetails'
import SuccessScreen from '@/components/checkout/SuccessScreen'

export default function CheckoutClient() {
  const params = useSearchParams()
  const merchantId = params.get('merchant') || ''
  const urlAmount = parseFloat(params.get('amount') || '0')
  const product = params.get('product') || ''
  const redirectUrl = params.get('redirect_url') || ''

  const [step, setStep] = useState<CheckoutStep>('loading')
  const [merchant, setMerchant] = useState<Merchant | null>(null)
  const [amount, setAmount] = useState(0)
  const [customerEmail, setCustomerEmail] = useState('')
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null)
  const [selectedCrypto, setSelectedCrypto] = useState<CryptoCurrencyId | null>(null)
  const [txRef, setTxRef] = useState('')
  const [successData, setSuccessData] = useState<SuccessData | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    fetchMerchant()
  }, [merchantId])

  const generateTxRef = () =>
    `CHK-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

  const fetchMerchant = async () => {
    if (!merchantId) {
      setErrorMessage('Invalid payment link. Please scan the merchant QR code again.')
      setStep('error')
      return
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, business_name, sunpay_id, email, phone, website')
      .eq('sunpay_id', merchantId)
      .single()

    if (error || !data) {
      setErrorMessage('Invalid payment link. Please scan the merchant QR code again.')
      setStep('error')
      return
    }

    if (urlAmount > 0 && urlAmount < 500) {
      setErrorMessage('Minimum payment amount is ₦500.')
      setStep('error')
      return
    }

    setMerchant(data as Merchant)
    setAmount(urlAmount || 0)
    setTxRef(generateTxRef())
    setStep('merchant-info')
  }

  const handleMerchantContinue = (confirmedAmount: number) => {
    setAmount(confirmedAmount)
    setStep('payment-method')
  }

  const handlePaymentMethod = (method: PaymentMethod) => {
    setSelectedMethod(method)
    switch (method) {
      case 'card':
        setStep('card-payment')
        break
      case 'bank':
        setStep('bank-transfer')
        break
      case 'ussd':
        setStep('ussd-payment')
        break
      case 'crypto':
        setStep('crypto-select')
        break
    }
  }

  const handleCardSuccess = async (response: FlutterwaveResponse) => {
    if (!merchant) return

    // Confirm the payment via edge function
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      await fetch(`${supabaseUrl}/functions/v1/checkout-confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tx_ref: response.tx_ref,
          flw_tx_id: response.transaction_id,
          merchant_sunpay_id: merchantId,
          amount: response.amount,
        }),
      })
    } catch {
      // Continue to success even if edge fn fails — payment already processed
    }

    setCustomerEmail(response.customer.email)
    setSuccessData({
      transactionRef: response.tx_ref,
      amount: response.amount,
      merchantName: merchant.business_name,
      paidAt: new Date().toLocaleString('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      method: 'card',
    })
    setStep('success')
  }

  const handleTransferSuccess = (ref: string) => {
    if (!merchant) return
    setSuccessData({
      transactionRef: ref,
      amount,
      merchantName: merchant.business_name,
      paidAt: new Date().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
      method: selectedMethod || 'bank',
    })
    setStep('success')
  }

  const handleCryptoSelect = (currencyId: CryptoCurrencyId) => {
    setSelectedCrypto(currencyId)
    setStep('crypto-payment')
  }

  const handleCryptoSuccess = (ref: string) => {
    if (!merchant) return
    setSuccessData({
      transactionRef: ref,
      amount,
      merchantName: merchant.business_name,
      paidAt: new Date().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }),
      method: 'crypto',
    })
    setStep('success')
  }

  if (step === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-gold/30 border-t-gold animate-spin" />
        <p className="text-sm text-sp-muted">Loading payment details…</p>
      </div>
    )
  }

  if (step === 'error') {
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="w-16 h-16 rounded-full bg-sp-error/10 flex items-center justify-center">
          <svg className="w-8 h-8 text-sp-error" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>
        <div>
          <p className="font-semibold text-sp-primary">{errorMessage}</p>
          <p className="text-sm text-sp-muted mt-1">Contact the merchant for a valid payment link.</p>
        </div>
      </div>
    )
  }

  if (step === 'success' && successData) {
    return <SuccessScreen data={successData} redirectUrl={redirectUrl} />
  }

  if (!merchant) return null

  return (
    <>
      {step === 'merchant-info' && (
        <StepMerchantInfo
          merchant={merchant}
          amount={urlAmount}
          product={product}
          onContinue={handleMerchantContinue}
        />
      )}

      {step === 'payment-method' && (
        <StepPaymentMethod
          amount={amount}
          onPay={handlePaymentMethod}
          onBack={() => setStep('merchant-info')}
        />
      )}

      {step === 'card-payment' && (
        <CardPayment
          merchant={merchant}
          amount={amount}
          product={product}
          txRef={txRef}
          onSuccess={handleCardSuccess}
          onBack={() => setStep('payment-method')}
        />
      )}

      {step === 'bank-transfer' && (
        <BankTransfer
          amount={amount}
          customerEmail={customerEmail}
          txRef={txRef}
          merchantName={merchant.business_name}
          onSuccess={handleTransferSuccess}
          onBack={() => setStep('payment-method')}
        />
      )}

      {step === 'ussd-payment' && (
        <USSDPayment
          amount={amount}
          customerEmail={customerEmail}
          txRef={txRef}
          onSuccess={handleTransferSuccess}
          onBack={() => setStep('payment-method')}
        />
      )}

      {step === 'crypto-select' && (
        <CryptoSelectCurrency
          amount={amount}
          onSelect={handleCryptoSelect}
          onBack={() => setStep('payment-method')}
        />
      )}

      {step === 'crypto-payment' && selectedCrypto && (
        <CryptoPaymentDetails
          merchantUuid={merchant.id}
          merchantName={merchant.business_name}
          amount={amount}
          currencyId={selectedCrypto}
          customerEmail={customerEmail}
          onSuccess={handleCryptoSuccess}
          onBack={() => setStep('crypto-select')}
        />
      )}
    </>
  )
}
