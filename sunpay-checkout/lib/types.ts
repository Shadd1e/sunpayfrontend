export interface Merchant {
  id: string
  business_name: string
  sunpay_id: string
  email: string | null
  phone: string | null
  website: string | null
}

export type PaymentMethod = 'card' | 'bank' | 'ussd' | 'crypto'

export type CheckoutStep =
  | 'loading'
  | 'error'
  | 'merchant-info'
  | 'payment-method'
  | 'card-payment'
  | 'bank-transfer'
  | 'ussd-payment'
  | 'crypto-select'
  | 'crypto-payment'
  | 'success'

export interface SuccessData {
  transactionRef: string
  amount: number
  merchantName: string
  paidAt: string
  method: string
}

export interface BankTransferData {
  bankName: string
  accountNumber: string
  accountName: string
  amount: number
  txRef: string
  flwRef: string
  expiresAt: Date
}

export interface USSDData {
  ussdCode: string
  instruction: string
  txRef: string
  flwRef: string
  flwId: number
}

export interface CryptoData {
  reference: string
  address: string
  currency: string
  cryptoAmount: number
  ngnAmount: number
  usdAmount: number
  expiresAt: string
  network: string
  symbol: string
}

export const CRYPTO_CURRENCIES = [
  {
    id: 'USDT_TRON',
    symbol: 'USDT',
    name: 'USDT',
    network: 'Tron (TRC20)',
    recommended: true,
    color: '#26A17B',
    description: 'Recommended · Lowest fees',
  },
  {
    id: 'USDT_ETH',
    symbol: 'USDT',
    name: 'USDT',
    network: 'Ethereum (ERC20)',
    recommended: false,
    color: '#26A17B',
    description: 'ERC-20 network',
  },
  {
    id: 'USDC',
    symbol: 'USDC',
    name: 'USD Coin',
    network: 'Ethereum (ERC20)',
    recommended: false,
    color: '#2775CA',
    description: 'ERC-20 network',
  },
  {
    id: 'BTC',
    symbol: 'BTC',
    name: 'Bitcoin',
    network: 'Bitcoin',
    recommended: false,
    color: '#F7931A',
    description: 'Bitcoin network',
  },
  {
    id: 'ETH',
    symbol: 'ETH',
    name: 'Ethereum',
    network: 'Ethereum (ERC20)',
    recommended: false,
    color: '#627EEA',
    description: 'ERC-20 network',
  },
] as const

export type CryptoCurrencyId = typeof CRYPTO_CURRENCIES[number]['id']

export const NIGERIAN_BANKS = [
  { code: '058', name: 'GTBank' },
  { code: '033', name: 'UBA' },
  { code: '044', name: 'Access Bank' },
  { code: '011', name: 'First Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '221', name: 'Stanbic IBTC' },
  { code: '035', name: 'WEMA Bank' },
  { code: '032', name: 'Union Bank' },
  { code: '214', name: 'First City Monument Bank' },
  { code: '082', name: 'Keystone Bank' },
  { code: '076', name: 'Polaris Bank' },
  { code: '101', name: 'ProvidusBank' },
  { code: '999992', name: 'OPay' },
  { code: '50211', name: 'Kuda Bank' },
] as const

declare global {
  interface Window {
    FlutterwaveCheckout: (config: FlutterwaveConfig) => void
  }
}

export interface FlutterwaveConfig {
  public_key: string
  tx_ref: string
  amount: number
  currency: string
  payment_options: string
  customer: {
    email: string
    name?: string
    phone_number?: string
  }
  customizations?: {
    title: string
    description: string
    logo: string
  }
  callback: (response: FlutterwaveResponse) => void
  onclose: () => void
}

export interface FlutterwaveResponse {
  status: string
  transaction_id: number
  tx_ref: string
  flw_ref: string
  amount: number
  currency: string
  payment_type: string
  customer: {
    email: string
    name: string
    phone_number: string
  }
}
