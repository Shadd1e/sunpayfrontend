import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        gold: '#F5A623',
        'sp-bg': '#FAFAF8',
        'sp-primary': '#0C0C0A',
        'sp-muted': '#7A7A76',
        'sp-success': '#27AE60',
        'sp-error': '#E74C3C',
        'sp-border': '#E8E8E5',
      },
      fontFamily: {
        lexend: ['var(--font-lexend)', 'sans-serif'],
      },
      boxShadow: {
        card: '0 2px 12px rgba(0,0,0,0.08)',
      },
      borderRadius: {
        card: '16px',
        btn: '12px',
      },
      keyframes: {
        pulse_gold: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.5', transform: 'scale(0.95)' },
        },
        checkmark: {
          '0%': { strokeDashoffset: '100' },
          '100%': { strokeDashoffset: '0' },
        },
        ring: {
          '0%': { transform: 'scale(0.8)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        pulse_gold: 'pulse_gold 1.5s ease-in-out infinite',
        ring: 'ring 0.6s ease-out forwards',
      },
    },
  },
  plugins: [],
}
export default config
