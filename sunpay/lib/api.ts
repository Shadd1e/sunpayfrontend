// lib/api.ts
// Central API client for SunPay React Native app.
// All calls go through here — never call Supabase directly from screens.

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Replace with your actual Supabase project values ───
export const FLW_PUBLIC_KEY = 'FLWPUBK-abd08f0037458f0a82368b875726bf03-X'; // Replace with real Flutterwave key

const SUPABASE_URL  = 'https://ndvwrdunisfhvospvufo.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';
// ─────────────────────────────────────────────────────────

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, {
  auth: {
    storage:          AsyncStorage,
    autoRefreshToken: true,
    persistSession:   true,
    detectSessionInUrl: false,
  },
});

// ─── Helper: get current session token ───────────────────
async function getToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return token;
}

// ─── Helper: call an edge function ───────────────────────
async function callFunction(
  name: string,
  options: { method?: string; body?: object; params?: Record<string, string> } = {}
) {
  const token  = await getToken();
  const { method = 'POST', body, params } = options;

  let url = `${SUPABASE_URL}/functions/v1/${name}`;
  if (params) {
    const qs = new URLSearchParams(params).toString();
    url += `?${qs}`;
  }

  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${token}`,
      'apikey':        SUPABASE_ANON,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json();
  return json;
}

// ═══════════════════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════════════════

export const auth = {
  /** Sign up with email + password */
  async signUp(email: string, password: string, fullName: string, phone?: string) {
    return supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, email, phone: phone || null } },
    });
  },

  /** Sign in with email + password */
  async signIn(email: string, password: string) {
    return supabase.auth.signInWithPassword({ email, password });
  },

  /** Sign out */
  async signOut() {
    return supabase.auth.signOut();
  },

  /** Get current user */
  async getUser() {
    return supabase.auth.getUser();
  },
};

// ═══════════════════════════════════════════════════════
// PROFILE
// ═══════════════════════════════════════════════════════

export const profile = {
  /** Get own profile */
  async get() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();
  },

  /** Update own profile */
  async update(fields: { full_name?: string; email?: string }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase.from('profiles').update(fields).eq('id', user.id);
  },
};

// ═══════════════════════════════════════════════════════
// WALLET
// ═══════════════════════════════════════════════════════

export const wallet = {
  /** Get own wallet balance */
  async get() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('wallets')
      .select('balance, updated_at')
      .eq('user_id', user.id)
      .single();
  },

  /** Subscribe to real-time balance updates */
  subscribe(userId: string, callback: (balance: number) => void) {
    return supabase
      .channel(`wallet:${userId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wallets', filter: `user_id=eq.${userId}` },
        (payload) => callback(payload.new.balance as number)
      )
      .subscribe();
  },
};

// ═══════════════════════════════════════════════════════
// TRANSACTIONS
// ═══════════════════════════════════════════════════════

export const transactions = {
  /** Get paginated transaction history */
  async list(page = 0, limit = 20) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(page * limit, (page + 1) * limit - 1);
  },

  /** Subscribe to real-time new transactions */
  subscribe(userId: string, callback: (tx: any) => void) {
    return supabase
      .channel(`transactions:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` },
        (payload) => callback(payload.new)
      )
      .subscribe();
  },
};

// ═══════════════════════════════════════════════════════
// TRANSFER
// ═══════════════════════════════════════════════════════

export const transfer = {
  /** Look up a user by SunPay ID before sending */
  async lookup(sunpayId: string) {
    return callFunction('lookup-user', {
      method: 'GET',
      params: { id: sunpayId },
    });
  },

  /** Send SunCoins to another user */
  async send(recipientSunpayId: string, amount: number, note?: string) {
    return callFunction('transfer', {
      body: { recipient_sunpay_id: recipientSunpayId, amount, note },
    });
  },
};

// ═══════════════════════════════════════════════════════
// TOP UP — Flutterwave
// ═══════════════════════════════════════════════════════

export const topup = {
  /**
   * Generate a Flutterwave payment link.
   * The tx_ref embeds the userId so the webhook knows who to credit.
   * Open this URL in a WebView or browser.
   */
  async getPaymentLink(userId: string, amount: number, email: string, phone: string, name: string) {
    const txRef = `SUNPAY-${userId}-${Date.now()}`;

    const payload = {
      tx_ref:          txRef,
      amount:          amount.toString(),
      currency:        'NGN',
      redirect_url:    'sunpay://topup-complete', // deep link back to app
      customer: { email, phone_number: phone, name },
      customizations: {
        title:       'SunPay Top Up',
        description: `Add ${amount} SunCoins to your wallet`,
        logo:        'https://yourdomain.com/logo.png',
      },
      meta: { user_id: userId },
    };

    const res = await fetch('https://api.flutterwave.com/v3/payments', {
      method:  'POST',
      headers: {
        Authorization:  `Bearer ${FLW_PUBLIC_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const json = await res.json();
    return { link: json.data?.link as string, txRef };
  },
};

// ═══════════════════════════════════════════════════════
// NFC TAP
// ═══════════════════════════════════════════════════════

export const nfc = {
  /** Initiate a car wash tap — spend SunCoins, push seconds to machine */
  async tap(coins: number) {
    return callFunction('nfc-tap', { body: { coins } });
  },

  /** Get linked card info */
  async getCard() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('nfc_cards')
      .select('card_no, is_frozen, linked_at')
      .eq('user_id', user.id)
      .single();
  },

  /** Freeze or unfreeze card */
  async setFrozen(frozen: boolean) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('nfc_cards')
      .update({ is_frozen: frozen })
      .eq('user_id', user.id);
  },
};

// ═══════════════════════════════════════════════════════
// BILLS — VTPass
// ═══════════════════════════════════════════════════════

export const bills = {
  /** Buy airtime */
  async buyAirtime(serviceId: string, phone: string, amount: number) {
    return callFunction('vtpass-bill', {
      body: { service_id: serviceId, phone, amount },
    });
  },

  /** Pay electricity, cable, data */
  async pay(serviceId: string, phone: string, amount: number, billersCode?: string, variationCode?: string) {
    return callFunction('vtpass-bill', {
      body: {
        service_id:      serviceId,
        phone,
        amount,
        billersCode,
        variation_code:  variationCode,
      },
    });
  },
};

// ═══════════════════════════════════════════════════════
// MERCHANT LEAD & APPLICATION
// ═══════════════════════════════════════════════════════

export const merchant = {
  /** Submit merchant interest form — no auth required */
  async submitLead(data: {
    name: string;
    phone: string;
    business_type: string;
    monthly_volume: string;
    feature: string;
    state: string;
  }) {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/merchant-lead`, {
      method:  'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey':       SUPABASE_ANON,
      },
      body: JSON.stringify(data),
    });
    return res.json();
  },

  /** Create a merchant application after signup */
  async createApplication(data: {
    business_name: string;
    cac_number: string;
    phone: string;
    cac_doc_url?: string;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    await supabase.from('profiles').update({
      role: 'pending_merchant',
      business_name: data.business_name,
      phone: data.phone,
    }).eq('id', user.id);

    return supabase.from('merchant_applications').insert({
      user_id:       user.id,
      business_name: data.business_name,
      cac_number:    data.cac_number,
      phone:         data.phone,
      cac_doc_url:   data.cac_doc_url ?? null,
      status:        'pending',
    });
  },

  /** Upload CAC certificate to Supabase Storage */
  async uploadCACDoc(fileUri: string, fileName: string): Promise<string | null> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const ext = fileName.split('.').pop() ?? 'jpg';
    const path = `${user.id}/${Date.now()}.${ext}`;

    const formData = new FormData();
    formData.append('file', { uri: fileUri, name: fileName, type: `image/${ext}` } as any);

    const token = await getToken();
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/merchant-docs/${path}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'apikey': SUPABASE_ANON,
        },
        body: formData,
      }
    );
    if (!res.ok) return null;
    return `${SUPABASE_URL}/storage/v1/object/public/merchant-docs/${path}`;
  },

  /** Get merchant bank details */
  async getBankDetails() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .select('bank_name, bank_code, account_number, account_name')
      .eq('id', user.id)
      .single();
  },

  /** Save merchant bank details */
  async saveBankDetails(data: {
    bank_name: string;
    bank_code: string;
    account_number: string;
    account_name: string;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase.from('profiles').update(data).eq('id', user.id);
  },

  /** Request OTP for bank detail change */
  async requestBankChangeOTP() {
    return callFunction('send-otp', { body: { type: 'bank_change' } });
  },

  /** Initiate withdrawal */
  async withdraw(amount: number) {
    return callFunction('merchant-withdraw', { body: { amount } });
  },

  /** Get withdrawal history */
  async withdrawals(limit = 20) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('withdrawals')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);
  },

  /** Resolve bank account name via Flutterwave */
  async resolveAccount(bankCode: string, accountNumber: string) {
    return callFunction('resolve-account', {
      body: { bank_code: bankCode, account_number: accountNumber },
    });
  },

  /** Submit merchant rating */
  async submitRating(merchantId: string, stars: number, comment?: string) {
    return callFunction('submit-rating', {
      body: { merchant_id: merchantId, stars, comment: comment ?? null },
    });
  },
};

// ═══════════════════════════════════════════════════════
// REFERRAL
// ═══════════════════════════════════════════════════════

export const referral = {
  async process(code: string) {
    return callFunction('process-referral', { body: { referral_code: code } });
  },

  async getMyCode() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const { data } = await supabase
      .from('profiles')
      .select('referral_code')
      .eq('id', user.id)
      .single();
    return data?.referral_code ?? null;
  },
};

// ═══════════════════════════════════════════════════════
// DAILY SPEND CHECK
// ═══════════════════════════════════════════════════════

export async function getTodaySpend(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const { data } = await supabase
    .from('transactions')
    .select('amount')
    .eq('user_id', user.id)
    .in('type', ['transfer_out', 'nfc_tap', 'airtime', 'electricity', 'cable_tv', 'data'])
    .gte('created_at', start.toISOString());
  return (data ?? []).reduce((sum, tx) => sum + Math.abs(tx.amount ?? 0), 0);
}

// ═══════════════════════════════════════════════════════
// CRYPTO (Bitnob)
// ═══════════════════════════════════════════════════════

export const crypto = {
  async generateAddress(suncoinsAmount: number, merchantId: string, currency: string) {
    return callFunction('bitnob-payment', {
      body: { suncoins_amount: suncoinsAmount, merchant_id: merchantId, currency },
    });
  },

  subscribeToCryptoTx(reference: string, callback: (tx: any) => void) {
    return supabase
      .channel(`crypto_tx:${reference}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'crypto_transactions', filter: `reference=eq.${reference}` },
        (payload) => callback(payload.new)
      )
      .subscribe();
  },
};

// ═══════════════════════════════════════════════════════
// MERCHANT QR CODES
// ═══════════════════════════════════════════════════════

export const merchantQR = {
  async list() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .select('*')
      .eq('merchant_id', user.id)
      .order('created_at', { ascending: false });
  },

  async create(title: string, amount: number) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .insert({ merchant_id: user.id, title, amount, is_active: true })
      .select()
      .single();
  },

  async toggle(id: string, isActive: boolean) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .update({ is_active: isActive })
      .eq('id', id)
      .eq('merchant_id', user.id);
  },

  async update(id: string, title: string, amount: number) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .update({ title, amount })
      .eq('id', id)
      .eq('merchant_id', user.id);
  },

  async remove(id: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .delete()
      .eq('id', id)
      .eq('merchant_id', user.id);
  },

  async payments(limit = 30) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .eq('type', 'transfer_in')
      .order('created_at', { ascending: false })
      .limit(limit);
  },
};
