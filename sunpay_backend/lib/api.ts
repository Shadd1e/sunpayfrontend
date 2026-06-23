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
  /** Sign up with email + password; phone is stored in profile metadata */
  async signUp(email: string, password: string, fullName: string, phone: string) {
    return supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, phone } },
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
  async update(updates: { full_name?: string; phone?: string; avatar_url?: string }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id);
  },
};

// ═══════════════════════════════════════════════════════
// WALLET
// ═══════════════════════════════════════════════════════

export const wallet = {
  async get() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('wallets')
      .select('*')
      .eq('user_id', user.id)
      .single();
  },
};

// ═══════════════════════════════════════════════════════
// TRANSACTIONS
// ═══════════════════════════════════════════════════════

export const transactions = {
  async list(limit = 20, offset = 0) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
  },
};

// ═══════════════════════════════════════════════════════
// REFERRAL
// ═══════════════════════════════════════════════════════

export const referral = {
  async getMyCode(): Promise<string | null> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase
      .from('profiles')
      .select('referral_code')
      .eq('id', user.id)
      .single();
    return data?.referral_code ?? null;
  },
};

// ═══════════════════════════════════════════════════════
// MERCHANT
// ═══════════════════════════════════════════════════════

export const merchant = {
  async createApplication(payload: {
    business_name: string;
    cac_number: string;
    phone: string;
    cac_doc_url?: string;
  }) {
    return callFunction('merchant-lead', { body: payload });
  },

  async uploadCACDoc(uri: string, filename: string): Promise<string> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const ext  = filename.split('.').pop() ?? 'jpg';
    const path = `${user.id}/${Date.now()}.${ext}`;

    const res  = await fetch(uri);
    const blob = await res.blob();

    const { error } = await supabase.storage
      .from('cac-docs')
      .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from('cac-docs').getPublicUrl(path);
    return data.publicUrl;
  },

  async getStatus() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    return supabase
      .from('merchant_applications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
  },

  async getProfile() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_profiles')
      .select('*')
      .eq('user_id', user.id)
      .single();
  },

  async getQRCodes() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .select('*')
      .eq('merchant_id', user.id)
      .order('created_at', { ascending: false });
  },

  async createQRCode(label: string) {
    return callFunction('merchant-qr-create', { body: { title, amount } });
  },

  async withdraw(amount: number, accountNumber: string, bankCode: string) {
    return callFunction('merchant-withdraw', { body: { amount, account_number: accountNumber, bank_code: bankCode } });
  },
};

// ═══════════════════════════════════════════════════════
// BILLS / VTPASS
// ═══════════════════════════════════════════════════════

export const bills = {
  async pay(payload: {
    serviceID: string;
    billersCode: string;
    variation_code?: string;
    amount: number;
    phone: string;
  }) {
    return callFunction('vtpass-bill', { body: payload });
  },
};

// ═══════════════════════════════════════════════════════
// TOP-UP
// ═══════════════════════════════════════════════════════

export const topup = {
  async initiate(amount: number, email: string) {
    return callFunction('breet-topup', { body: { amount, email } });
  },
};

// ═══════════════════════════════════════════════════════
// TRANSFER (peer-to-peer)
// ═══════════════════════════════════════════════════════

export const transfer = {
  async lookupUser(sunpayId: string) {
    return callFunction('lookup-user', { body: { sunpay_id: sunpayId } });
  },

  async send(payload: { recipient_id: string; amount: number; note?: string }) {
    return callFunction('transfer', { body: payload });
  },
};

// ═══════════════════════════════════════════════════════
// NOTIFICATIONS
// ═══════════════════════════════════════════════════════

export const notificationsApi = {
  async list() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);
  },

  async markRead(id: string) {
    return supabase.from('notifications').update({ read: true }).eq('id', id);
  },

  async markAllRead() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase.from('notifications').update({ read: true }).eq('user_id', user.id);
  },
};
