'use client'

export default function Header() {
  return (
    <header className="flex items-center justify-between px-4 py-3 border-b border-sp-border bg-white sticky top-0 z-10">
      <div className="flex items-center gap-2">
        <SunPayLogo />
      </div>
      <div className="flex items-center gap-1.5">
        <svg className="w-3.5 h-3.5 text-sp-success" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
        </svg>
        <span className="text-[11px] text-sp-muted font-medium">pay.sunpay.com.ng</span>
      </div>
    </header>
  )
}

function SunPayLogo() {
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-7 h-7 rounded-full bg-gold flex items-center justify-center">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="5" fill="white" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
      <span className="text-[15px] font-semibold text-sp-primary tracking-tight">SunPay</span>
    </div>
  )
}
