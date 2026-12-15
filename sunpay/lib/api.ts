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

// ─── Safe lifecycle telemetry (never includes passwords, OTPs, tokens or identity numbers) ───
async function emitObservabilityEvent(event: string, data: Record<string, unknown> = {}) {
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/observability-event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON },
      body: JSON.stringify({ event, ...data }),
    });
  } catch {
    // Telemetry is best-effort and must never block the app.
  }
}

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
  // Sends the password-reset email; the link opens sunpay://reset-password.
  async resetPassword(email: string) {
    return supabase.auth.resetPasswordForEmail(email, { redirectTo: 'sunpay://reset-password' });
  },
  // Sets a new password for the session restored from the reset link.
  async updatePassword(password: string) {
    return supabase.auth.updateUser({ password });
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

  // Read the current user's saved bank details (profile/bank-details.tsx)
  async getBankDetails() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .select('bank_name, bank_code, account_number, account_name')
      .eq('id', user.id)
      .single();
  },

  // Persist bank details after password confirmation (profile/bank-details.tsx)
  async saveBankDetails(payload: {
    bank_code:      string;
    account_number: string;
    account_name:   string;
    bank_name:      string;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .update(payload)
      .eq('id', user.id);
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

  // Direct primary-key lookup — used when opening a receipt from a
  // notification via related_transaction_id. Works regardless of how far
  // back the transaction is, since it's an indexed id lookup, not a
  // date-range or paginated list scan.
  async getById(id: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('transactions')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();
  },

  subscribe(userId: string, onTransaction: (transaction: any) => void) {
    const channel = supabase
      .channel(`transactions:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` }, payload => {
        onTransaction(payload.new);
      })
      .subscribe();
    return { unsubscribe: () => { void supabase.removeChannel(channel); } };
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
// Schema: notifications (id, user_id, title, body, read, created_at,
//   category: 'account_services' | 'promotions' | 'offers_rewards',
//   related_transaction_id: uuid | null)
//
// category is decided server-side at insert time — never set by the
// client — so the tabs in the notifications panel stay trustworthy.
// ═══════════════════════════════════════════════════════

export type NotificationCategory = 'account_services' | 'promotions' | 'offers_rewards';

export const notificationsApi = {
  // category omitted = "All" tab. offset/limit paginate so history can
  // genuinely go "very far back" without loading everything at once.
  async list(category?: NotificationCategory, offset = 0, limit = 30) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    let query = supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (category) query = query.eq('category', category);

    return query;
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

  subscribe(userId: string, onNotification: (n: any) => void) {
    const topic = `notifications:${userId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      .channel(topic)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, payload => {
        onNotification(payload.new);
      });

    try {
      channel.subscribe();
    } catch (error) {
      void supabase.removeChannel(channel);
      throw error;
    }

    return { unsubscribe: () => { void supabase.removeChannel(channel); } };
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
// SECURITY
// Schema: profiles (suspended)
// Used by (tabs)/index.tsx on mount to decide whether to show the
// "account suspended" banner. THIS EXPORT WAS MISSING — the Home tab
// imported `security` from this file but it was never defined, so
// `security.isLocallySuspended()` threw a TypeError the instant Home
// mounted (i.e. right after sign-in), crashing the tree with no
// ErrorBoundary in place to catch it.
// ═══════════════════════════════════════════════════════

export const security = {
  // Account-wide, one-way pause (server RPC also freezes the NFC card).
  // Only support/admin can lift it.
  async suspendLocal(reason = 'user_reported_not_me') {
    const { data, error } = await supabase.rpc('suspend_my_transactions', { p_reason: reason });
    if (error) throw new Error(error.message);
    return data;
  },
  async isLocallySuspended(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data } = await supabase
      .from('profiles')
      .select('suspended')
      .eq('id', user.id)
      .single();
    return !!data?.suspended;
  },

  // ─── Trust / Tier status ────────────────────────────
  // Used by profile/verification.tsx and (tabs)/profile.tsx.
  // Facial verification is suspended for now, so Tier 2 is based on
  // NIN or BVN alone.
  // Schema: profiles (bvn_verified bool, nin_verified bool,
  //   security_question_set bool)
  async getTrustStatus() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { data: null, error: new Error('Not authenticated') };
    return supabase
      .from('profiles')
      .select('bvn_verified, nin_verified, security_question_set')
      .eq('id', user.id)
      .single();
  },

  // ─── Security question ──────────────────────────────
  // Optional Tier 2 add-on layer. Presented to the user the first time
  // they top up (see topup.tsx), not required for Tier 2 completion.
  // Schema: profiles (security_question text, security_answer text,
  //   security_question_set bool)
  async hasSecurityQuestion(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data } = await supabase
      .from('profiles')
      .select('security_question_set')
      .eq('id', user.id)
      .single();
    return !!data?.security_question_set;
  },

  async setSecurityQuestion(question: string, answer: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    return supabase
      .from('profiles')
      .update({
        security_question: question,
        // NOTE: stored client-side as normalized plain text for now.
        // Before shipping this to production, move the comparison/hash
        // into an edge function so raw answers never sit in the table.
        security_answer: answer.trim().toLowerCase(),
        security_question_set: true,
      })
      .eq('id', user.id);
  },
};

// ═══════════════════════════════════════════════════════
// IDENTITY VERIFICATION (NIN / BVN)
// Schema: profiles (bvn_verified bool, nin_verified bool)
// Backed by verify-nin / verify-bvn edge functions, expected to return
// { ok: boolean, matched_name?: string, error?: string } and to flip
// the relevant *_verified column server-side on success.
// NOTE: these edge functions are not part of this repo — they must
// exist and be deployed on the Supabase project for this to work.
// ═══════════════════════════════════════════════════════

export const identity = {
  async verifyNin(number: string) {
    return callFunction('verify-nin', { body: { nin: number } });
  },
  async verifyBvn(number: string) {
    return callFunction('verify-bvn', { body: { bvn: number } });
  },
};

// ═══════════════════════════════════════════════════════
// BANK ACCOUNT RESOLUTION (Flutterwave)
// Used by profile/bank-details.tsx to verify an account number/bank
// pair and resolve the account holder's name before saving.
// Backed by the `resolve-account` edge function (deployed, verify_jwt=true).
// Returns { ok, data: { account_number, account_name } } on success or
// { error } on failure, matching what bank-details.tsx expects.
// ═══════════════════════════════════════════════════════

export const bank = {
  async resolveAccount(accountNumber: string, bankCode: string) {
    return callFunction('resolve-account', {
      body: { account_number: accountNumber, bank_code: bankCode },
    });
  },
};

// ═══════════════════════════════════════════════════════
// MERCHANT — retired. The merchant feature (merchant-lead,
// merchant-qr-create, merchant-withdraw edge functions, and the
// merchant_applications / merchant_qr_codes tables) was decommissioned
// on the backend and was never wired up to any screen in this app.
// Removed to stop it from looking like a real, callable API surface.
// ═══════════════════════════════════════════════════════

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

  async quote(payload: {
    service_type: 'airtime' | 'data' | 'electricity' | 'cable_tv';
    service_id: string;
    phone_or_meter: string;
    variation_code?: string;
    billers_code?: string;
    amount_ngn: number;
    pay_method: 'suncredits' | 'flutterwave' | 'crypto';
    crypto_currency?: string;
  }) {
    return callFunction('bill-quote', { body: payload });
  },

  async payWithSunCredits(order_ref: string) {
    return callFunction('bill-pay-suncredits', { body: { order_ref } });
  },

  async initiateFlutterwave(order_ref: string) {
    return callFunction('initiate-bill-flutterwave', { body: { order_ref } });
  },

  async initiateCrypto(order_ref: string) {
    return callFunction('initiate-bill-crypto', { body: { order_ref } });
  },
};

// ═══════════════════════════════════════════════════════
// TOP-UP
// Schema: topup_refs (flw_ref, user_id, amount, processed, created_at)
// ═══════════════════════════════════════════════════════

export const topup = {
  async initiate(amount: number, email: string, currency = 'USDT') {
    // Edge Function expects amount_ngn + currency.
    return callFunction('breet-topup', { body: { amount_ngn: amount, email, currency } });
  },
};

// ═══════════════════════════════════════════════════════
// TRANSFER (peer-to-peer SunCredits)
// ═══════════════════════════════════════════════════════

export const transfer = {
  async lookupUser(sunpayId: string) {
    // lookup-user is a GET endpoint and expects ?id=...
    return callFunction('lookup-user', { method: 'GET', params: { id: sunpayId } });
  },

  async send(payload: { recipient_id: string; amount: number; note?: string }) {
    // Edge Function expects the recipient's public SunPay ID, not a UUID.
    return callFunction('transfer', {
      body: { recipient_sunpay_id: payload.recipient_id, amount: payload.amount, note: payload.note },
    });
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
  await emitObservabilityEvent('registration_started', { email: payload.email, role: payload.role });
  const { data, error } = await supabase.auth.signUp({
    email:    payload.email,
    password: payload.password,
    options:  { data: { full_name: payload.name, phone: payload.phone, role: payload.role } },
  });
  if (error) {
    await emitObservabilityEvent('registration_failed', { email: payload.email, role: payload.role });
    throw new Error(error.message);
  }
  await emitObservabilityEvent('registration_created', { email: payload.email, role: payload.role, user_id: data.user?.id });
}

export async function verifyOtp({ email, token }: { email: string; token: string }) {
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'signup' });
  if (error) {
    await emitObservabilityEvent('email_verification_failed', { email });
    throw new Error(error.message);
  }
  await emitObservabilityEvent('email_verified', { email, user_id: data.user?.id });
}

export async function resendOtp({ email }: { email: string }) {
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) {
    await emitObservabilityEvent('email_verification_failed', { email });
    throw new Error(error.message);
  }
  await emitObservabilityEvent('email_verification_sent', { email });
}
