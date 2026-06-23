// lib/api.ts
// Central API client for SunPay React Native app.
// All calls go through here — never call Supabase directly from screens.
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── Supabase project values ──────────────────────────
const SUPABASE_URL  = 'https://ndvwrdunisfhvospvufo.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';
// ─────────────────────────────────────────────────────

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, {
  auth: {
    storage:           AsyncStorage,
    autoRefreshToken:  true,
    persistSession:    true,
    detectSessionInUrl: false,
  },
});

// ─── Helper: get current session token ───────────────
async function getToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return token;
}

// ─── Helper: call an edge function ───────────────────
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
  async signUp(email: string, password: string, fullName: string, phone: string) {
    return supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, phone } },
    });
  },

  async signIn(email: string, password: string) {
    return supabase.auth.signInWithPassword({ email, password });
  },

  async signOut() {
    return supabase.auth.signOut();
  },

  async getUser() {
    return supabase.auth.getUser();
  },
};

// ═══════════════════════════════════════════════════════
// PROFILE
// Schema: profiles (id, sunpay_id, full_name, phone, email, role,
//   business_name, daily_limit, push_token, tx_pin_enabled,
//   referral_code, referred_by, avg_rating, total_ratings,
//   bank_name, bank_code, account_number, account_name,
//   suspended, withdrawal_threshold, is_verified, ...)
// ═══════════════════════════════════════════════════════

export const profile = {
  async get() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();
  },

  async update(updates: {
    full_name?:    string;
    phone?:        string;
    avatar_url?:   string;
    push_token?:   string;
    bank_name?:    string;
    bank_code?:    string;
    account_number?: string;
    account_name?: string;
    website?:      string;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id);
  },

  // Look up another user by their sunpay_id (for transfers)
  async findBySunpayId(sunpayId: string) {
    return supabase
      .from('profiles')
      .select('id, full_name, sunpay_id, role, suspended')
      .eq('sunpay_id', sunpayId)
      .single();
  },
};

// ═══════════════════════════════════════════════════════
// WALLET
// Schema: wallets (id, user_id, balance, updated_at)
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

  // Real-time subscription — calls onBalanceChange whenever wallet row updates
  subscribe(userId: string, onBalanceChange: (balance: number) => void) {
    const channel = supabase
      .channel(`wallet:${userId}`)
      .on(
        'postgres_changes',
        {
          event:  'UPDATE',
          schema: 'public',
          table:  'wallets',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newBalance = (payload.new as { balance: number }).balance;
          onBalanceChange(newBalance);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => supabase.removeChannel(channel),
    };
  },
};

// ═══════════════════════════════════════════════════════
// TRANSACTIONS
// Schema: transactions (id, user_id, type, status, amount,
//   direction, balance_before, balance_after, reference,
//   metadata, note, description, created_at)
// ═══════════════════════════════════════════════════════

export const transactions = {
  // offset is the start index (for pagination)
  async list(offset = 0, limit = 20) {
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
// NFC CARDS
// Schema: nfc_cards (id, user_id, card_no, is_frozen, linked_at)
// ═══════════════════════════════════════════════════════

export const nfc = {
  async getCard() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('nfc_cards')
      .select('card_no, is_frozen, linked_at')
      .eq('user_id', user.id)
      .single();
  },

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
// NOTIFICATIONS
// Schema: notifications (id, user_id, title, body, read, created_at)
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
    return supabase
      .from('notifications')
      .update({ read: true })
      .eq('id', id);
  },

  async markAllRead() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', user.id);
  },
};

// ═══════════════════════════════════════════════════════
// REFERRAL
// Schema: profiles (referral_code, referred_by, referral_used)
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
// Schema: merchant_applications, merchant_qr_codes,
//         merchant_ratings, withdrawals
// ═══════════════════════════════════════════════════════

export const merchant = {
  async createApplication(payload: {
    business_name:  string;
    cac_number:     string;
    phone:          string;
    cac_doc_url?:   string;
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

  // Returns the latest merchant application status for this user
  async getStatus() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    return supabase
      .from('merchant_applications')
      .select('id, status, business_name, submitted_at, reviewed_at, reviewer_notes')
      .eq('user_id', user.id)
      .order('submitted_at', { ascending: false })
      .limit(1)
      .single();
  },

  // Returns the merchant's profile row (role = 'merchant')
  async getProfile() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .select('id, full_name, business_name, avg_rating, total_ratings, bank_name, account_number, account_name, withdrawal_threshold, suspended')
      .eq('id', user.id)
      .single();
  },

  // Schema: merchant_qr_codes (id, merchant_id, title, amount, is_active, created_at)
  async getQRCodes() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('merchant_qr_codes')
      .select('*')
      .eq('merchant_id', user.id)
      .order('created_at', { ascending: false });
  },

  async createQRCode(title: string, amount: number) {
    return callFunction('merchant-qr-create', { body: { title, amount } });
  },

  async deactivateQRCode(qrId: string) {
    return supabase
      .from('merchant_qr_codes')
      .update({ is_active: false })
      .eq('id', qrId);
  },

  // Schema: ratings (id, merchant_id, user_id, stars, comment, created_at)
  async submitRating(merchantId: string, stars: number, comment?: string) {
    return callFunction('submit-rating', { body: { merchant_id: merchantId, stars, comment } });
  },

  // Schema: withdrawals (id, merchant_id, amount, bank_name, bank_code,
  //   account_number, account_name, status, net_amount, ...)
  async withdraw(amount: number, accountNumber: string, bankCode: string) {
    return callFunction('merchant-withdraw', {
      body: { amount, account_number: accountNumber, bank_code: bankCode },
    });
  },

  // Get withdrawal history for merchant
  async getWithdrawals() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('withdrawals')
      .select('id, amount, net_amount, fee, status, requested_at, completed_at, bank_name, account_number')
      .eq('merchant_id', user.id)
      .order('requested_at', { ascending: false });
  },
};

// ═══════════════════════════════════════════════════════
// BILLS / VTPASS
// ═══════════════════════════════════════════════════════

export const bills = {
  async pay(payload: {
    serviceID:       string;
    billersCode:     string;
    variation_code?: string;
    amount:          number;
    phone:           string;
  }) {
    return callFunction('vtpass-bill', { body: payload });
  },
};

// ═══════════════════════════════════════════════════════
// TOP-UP
// Schema: topup_refs (flw_ref, user_id, amount, processed, created_at)
// ═══════════════════════════════════════════════════════

export const topup = {
  async initiate(amount: number, email: string) {
    return callFunction('breet-topup', { body: { amount, email } });
  },
};

// ═══════════════════════════════════════════════════════
// TRANSFER (peer-to-peer SunCoins)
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
// TODAY SPEND
// Uses transactions table: direction='debit', created_at >= today
// ═══════════════════════════════════════════════════════

export async function getTodaySpend(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const { data } = await supabase
    .from('transactions')
    .select('amount')
    .eq('user_id', user.id)
    .eq('direction', 'debit')
    .gte('created_at', today.toISOString());
  return (data ?? []).reduce((sum, tx) => sum + tx.amount, 0);
}

// ═══════════════════════════════════════════════════════
// STANDALONE AUTH HELPERS (used by register screen)
// ═══════════════════════════════════════════════════════

export async function registerUser(payload: {
  name:     string;
  email:    string;
  phone:    string;
  password: string;
  role:     string;
}) {
  const { error } = await supabase.auth.signUp({
    email:    payload.email,
    password: payload.password,
    options:  { data: { full_name: payload.name, phone: payload.phone, role: payload.role } },
  });
  if (error) throw new Error(error.message);
}

export async function verifyOtp({ email, token }: { email: string; token: string }) {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'signup' });
  if (error) throw new Error(error.message);
}

export async function resendOtp({ email }: { email: string }) {
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) throw new Error(error.message);
}
