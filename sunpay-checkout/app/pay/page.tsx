import { Suspense } from 'react'
import CheckoutClient from './CheckoutClient'
import Header from '@/components/checkout/Header'
import Footer from '@/components/checkout/Footer'

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-5 animate-pulse">
      <div className="h-20 bg-sp-border/40 rounded-card" />
      <div className="h-16 bg-sp-border/40 rounded-card" />
      <div className="h-12 bg-sp-border/40 rounded-btn" />
    </div>
  )
}

export default function PayPage() {
  return (
    <div className="min-h-screen bg-sp-bg flex flex-col">
      <Header />
      <main className="flex-1 flex justify-center px-4 py-6">
        <div className="w-full max-w-[440px]">
          <div className="bg-white rounded-card shadow-card p-6">
            <Suspense fallback={<LoadingSkeleton />}>
              <CheckoutClient />
            </Suspense>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}
