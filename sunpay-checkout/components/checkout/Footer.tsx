'use client'

export default function Footer() {
  return (
    <footer className="mt-6 pb-8 text-center">
      <div className="flex items-center justify-center gap-1.5 mb-2">
        <svg className="w-3.5 h-3.5 text-sp-success" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
        </svg>
        <span className="text-[11px] text-sp-muted">Secured by SunPay</span>
      </div>
      <p className="text-[11px] text-sp-muted">Sun Jade Nigeria Limited · © 2026</p>
      <div className="flex items-center justify-center gap-3 mt-1.5">
        <a href="https://sunpay.com.ng/terms" target="_blank" rel="noopener noreferrer" className="text-[11px] text-sp-muted hover:text-sp-primary transition-colors">
          Terms of Use
        </a>
        <span className="text-sp-border text-xs">·</span>
        <a href="https://sunpay.com.ng/privacy" target="_blank" rel="noopener noreferrer" className="text-[11px] text-sp-muted hover:text-sp-primary transition-colors">
          Privacy Policy
        </a>
      </div>
    </footer>
  )
}
