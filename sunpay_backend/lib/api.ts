// lib/api.ts
// Central API client for SunPay React Native app.
// All calls go through here — never call Supabase directly from screens.

import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Replace with your actual Supabase project values ───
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
  /** Sign up with phone + password */
  async signUp(phone: string, password: string, fullName: string) {
    return supabase.auth.signUp({
      phone,
      password,
      options: { data: { full_name: fullName, phone } },
    });
  },

  /** Sign in with phone + password */
  async signIn(phone: string, password: string) {
    return supabase.auth.signInWithPassword({ phone, password });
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
    const FLW_PUBLIC_KEY = 'YOUR_FLW_PUBLIC_KEY'; // move to env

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
// MERCHANT LEAD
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
};
