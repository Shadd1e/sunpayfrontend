// lib/api.ts
// Central API client for SunPay React Native app.
// All calls go through here — never call Supabase directly from screens.
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUPABASE_URL, SUPABASE_ANON_KEY, assertPublicConfig } from './config';

// Public configuration is centralised in lib/config.ts.
assertPublicConfig();

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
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
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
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
export class FunctionRequestError extends Error {
  status?: number;
  outcomeUnknown: boolean;
  code?: string;
  question?: string;
  constructor(message: string, options: { status?: number; outcomeUnknown?: boolean } = {}) {
    super(message);
    this.name = 'FunctionRequestError';
    this.status = options.status;
    this.outcomeUnknown = options.outcomeUnknown ?? false;
  }
}

async function callFunction(
  name: string,
  options: { method?: string; body?: object; params?: Record<string, string>; timeoutMs?: number; outcomeUnknownOnNetwork?: boolean; idempotencyKey?: string } = {}
) {
  const token = await getToken();
  const { method = 'POST', body, params, timeoutMs = 20000, outcomeUnknownOnNetwork = false, idempotencyKey } = options;

  let url = `${SUPABASE_URL}/functions/v1/${name}`;
  if (params) {
    const qs = new URLSearchParams(params).toString();
    url += `?${qs}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'apikey': SUPABASE_ANON_KEY,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const raw = await res.text();
    let json: any = null;
    if (raw) {
      try { json = JSON.parse(raw); }
      catch { throw new FunctionRequestError('The server returned an unreadable response.', { status: res.status, outcomeUnknown: outcomeUnknownOnNetwork && res.status >= 500 }); }
    }
    if (!res.ok) {
      const message = json?.error ?? json?.message ?? `Request failed (${res.status}).`;
      const failure = new FunctionRequestError(String(message), { status: res.status, outcomeUnknown: outcomeUnknownOnNetwork && res.status >= 500 });
      failure.code = json?.code;
      failure.question = json?.question;
      throw failure;
    }
    return json ?? {};
  } catch (error: any) {
    if (error instanceof FunctionRequestError) throw error;
    const timedOut = error?.name === 'AbortError';
    throw new FunctionRequestError(
      timedOut ? 'The request timed out.' : 'A network error interrupted the request.',
      { outcomeUnknown: outcomeUnknownOnNetwork }
    );
  } finally {
    clearTimeout(timeout);
  }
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
    phone?:        string | null;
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
// Schema: nfc_cards (id, user_id, card_no, is_frozen, linked_at,
//   balance_seconds, balance_checked_at, held_seconds)
// The card holds WASH TIME in seconds on the provider's system. The app never
// talks to the provider: every card action goes through a server function.
// ═══════════════════════════════════════════════════════

export type CardInfo = {
  card_no: string;
  is_frozen: boolean;
  linked_at: string;
  balance_seconds: number | null;
  held_seconds: number;
  balance_checked_at: string | null;
};
export type CardSettings = { price_per_minute_ngn: number; min_load_ngn: number; max_load_ngn: number };
export type CardResult<T> = ({ ok: true } & T) | { ok: false; code: string; message: string };

/** "12 min", "7 min 30 sec", "45 sec" */
export function fmtCardTime(sec: number | null | undefined): string {
  if (sec == null) return '—';
  if (sec <= 0) return '0 min';
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  if (m === 0) return `${r} sec`;
  return m >= 10 || r === 0 ? `${m} min` : `${m} min ${r} sec`;
}

async function invokeCard<T>(name: string, body: Record<string, unknown> = {}): Promise<CardResult<T>> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    return { ok: false, code: 'network', message: "We couldn't reach SunPay. Check your connection and try again." };
  }
  if (!data || typeof data.ok !== 'boolean') {
    return { ok: false, code: 'bad_response', message: 'Something went wrong. Please try again.' };
  }
  return data as CardResult<T>;
}

export const nfc = {
  /** `error: true` means we could not load it (not the same as "no card"). */
  async getCard(): Promise<{ card: CardInfo | null; error: boolean }> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { card: null, error: true };
    const { data, error } = await supabase
      .from('nfc_cards')
      .select('card_no, is_frozen, linked_at, balance_seconds, held_seconds, balance_checked_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) return { card: null, error: true };
    return { card: (data as CardInfo | null) ?? null, error: false };
  },

  /** Fresh balance from the card service (falls back to the last known value, marked stale). */
  refreshBalance: () =>
    invokeCard<{ balance_seconds: number | null; held_seconds: number; is_frozen: boolean; checked_at: string | null; stale: boolean }>('card-balance'),

  /** Moves `amount` naira from the wallet onto the card as wash time. */
  load: (amount: number) =>
    invokeCard<{ seconds: number; balance_seconds: number }>('card-load', { amount }),

  /** Freeze holds the card's wash time safely; unfreeze gives it back. */
  setFrozen: (freeze: boolean) =>
    invokeCard<{ is_frozen: boolean; held_seconds: number; balance_seconds: number | null }>('card-freeze', { freeze }),

  async getSettings(): Promise<CardSettings | null> {
    const { data, error } = await supabase
      .from('card_settings')
      .select('price_per_minute_ngn, min_load_ngn, max_load_ngn')
      .maybeSingle();
    if (error || !data) return null;
    return {
      price_per_minute_ngn: Number(data.price_per_minute_ngn),
      min_load_ngn: Number(data.min_load_ngn),
      max_load_ngn: Number(data.max_load_ngn),
    };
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
  // Source: the get_my_trust_status() database function, which reads
  // public.identity_verifications (bvn_status / nin_status) and returns the
  // user's tier. We add bvn_verified / nin_verified booleans for the screens.
  async getTrustStatus() {
    const { data, error } = await supabase.rpc('get_my_trust_status');
    if (error) return { data: null, error };
    return {
      data: {
        ...data,
        bvn_verified: data?.bvn_status === 'verified',
        nin_verified: data?.nin_status === 'verified',
      },
      error: null,
    };
  },

  // ─── Security question ──────────────────────────────
  // Optional Tier 2 add-on layer. Presented to the user the first time
  // they top up (see topup.tsx), not required for Tier 2 completion.
  // Schema: profiles (security_question text, security_answer text,
  //   security_question_set bool)
  // Answers are hashed and stored by the database, never in profiles.
  async hasSecurityQuestion(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const { data, error } = await supabase
      .from('user_security_answers')
      .select('question_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return !!data;
  },

  async getSecurityQuestions(): Promise<{ id: number; question: string }[]> {
    const { data, error } = await supabase
      .from('security_questions')
      .select('id, question')
      .eq('active', true)
      .order('id');
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async setSecurityQuestion(questionId: number, answer: string) {
    const { data, error } = await supabase.rpc('set_security_answer', {
      p_question_id: questionId,
      p_answer: answer,
    });
    if (error) throw new Error(error.message);
    if (!data?.ok) {
      throw new Error(data?.code === 'answer_too_short'
        ? 'Your answer must be at least 2 characters.'
        : 'Your security question could not be saved. Please try again.');
    }
  },
};

// ═══════════════════════════════════════════════════════
// IDENTITY VERIFICATION (NIN / BVN)
// Backed by the `identity-verify` edge function (deployed, verify_jwt=true).
// Request:  { type: 'BVN' | 'NIN', number: '11 digits' }
// Reply:    { ok: true, verified: true, matched_name?, name_match? }
//        or { ok: false, error }
// The function records the result in public.identity_verifications;
// read it back with security.getTrustStatus().
// ═══════════════════════════════════════════════════════

export const identity = {
  async verify(type: 'BVN' | 'NIN', number: string) {
    return callFunction('identity-verify', { body: { type, number } });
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

  async payWithSunCredits(order_ref: string, securityAnswer?: string) {
    return callFunction('bill-pay-suncredits', { body: { order_ref, security_answer: securityAnswer } });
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

/** A row from `transactions` for a wallet top-up. */
export type TopupTx = {
  id: string;
  amount: number;
  status: string | null;
  reference: string | null;
  balance_after: number | null;
  created_at: string;
};

/**
 * What the top-up screen should do with a transactions.status value.
 * Only an explicit success word counts as success. Anything unrecognised is
 * treated as still pending, so an unexpected status can never show a false
 * "Payment received". Adjust these lists if your webhook uses other words.
 */
export function topupOutcome(status?: string | null): 'success' | 'failed' | 'pending' {
  const s = String(status ?? '').trim().toLowerCase();
  if (['successful', 'success', 'completed', 'complete', 'paid'].includes(s)) return 'success';
  if (['failed', 'cancelled', 'canceled', 'error', 'reversed', 'declined', 'expired'].includes(s)) return 'failed';
  return 'pending';
}

/** A top-up that was started but not yet confirmed (kept so it survives an app restart). */
export type PendingTopup = { amount: number; baselineCreated: string | null; startedAt: number };

const PENDING_TOPUP_KEY = 'sunpay_pending_topup';
const PENDING_TOPUP_TTL_MS = 24 * 60 * 60 * 1000;

async function pendingTopupKey(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session ? `${PENDING_TOPUP_KEY}:${session.user.id}` : null;
}

export const topup = {
  // Asks the server for a Flutterwave checkout link. The screen shows that
  // link inside the app (WebView); the wallet is credited by the webhook.
  async start(amountNgn: number, securityAnswer?: string): Promise<{ link?: string; error?: string }> {
    try {
      const json = await callFunction('initiate-topup', { body: { amount: amountNgn, security_answer: securityAnswer } });
      if (json?.link) return { link: json.link };
      return { error: json?.error ?? 'Could not start the payment. Please try again.' };
    } catch (e: any) {
      // Let the screen's security prompt handle these.
      if (['security_setup_required', 'security_answer_required', 'security_answer_incorrect'].includes(e?.code)) throw e;
      return { error: e?.message ?? 'Network problem. Check your connection and try again.' };
    }
  },

  // Breet crypto top-up. The wallet is credited only by the verified Breet webhook.
  async startCrypto(amountNgn: number): Promise<{ payment_url?: string; address?: string; crypto_amount?: string | number; currency?: string; expires_at?: string; reference?: string; error?: string }> {
    try {
      const json = await callFunction('breet-topup', { body: { amount_ngn: amountNgn, currency: 'USDT' } });
      if (json?.payment_url || json?.address) return json;
      return { error: json?.error ?? 'Could not start the crypto payment. Please try again.' };
    } catch (e: any) {
      return { error: e?.message ?? 'Network problem. Check your connection and try again.' };
    }
  },

  // Timestamp of the newest top-up BEFORE checkout starts. Confirmation then
  // looks for anything newer, comparing server times only (no device clock).
  async latestCreatedAt(): Promise<string | null> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');
    const { data, error } = await supabase
      .from('transactions')
      .select('created_at')
      .eq('user_id', session.user.id)
      .eq('type', 'topup')
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    return data?.[0]?.created_at ?? null;
  },

  // Newest top-up created after `since`. `failed` is true when the lookup itself
  // errored (so the caller can tell "nothing yet" apart from "could not check").
  async findNewTopup(since: string | null): Promise<{ tx: TopupTx | null; failed: boolean }> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return { tx: null, failed: true };
      let q = supabase
        .from('transactions')
        .select('*')
        .eq('user_id', session.user.id)
        .eq('type', 'topup')
        .order('created_at', { ascending: false })
        .limit(1);
      if (since) q = q.gt('created_at', since);
      const { data, error } = await q;
      if (error) return { tx: null, failed: true };
      return { tx: (data?.[0] as TopupTx | undefined) ?? null, failed: false };
    } catch {
      return { tx: null, failed: true };
    }
  },

  // Remember a started top-up so it can still be confirmed if the app is closed
  // while the customer is paying. Best-effort: never blocks the payment.
  async savePending(p: Omit<PendingTopup, 'startedAt'>): Promise<void> {
    try {
      const key = await pendingTopupKey();
      if (key) await AsyncStorage.setItem(key, JSON.stringify({ ...p, startedAt: Date.now() }));
    } catch { /* best-effort */ }
  },

  async loadPending(): Promise<PendingTopup | null> {
    try {
      const key = await pendingTopupKey();
      if (!key) return null;
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return null;
      const p = JSON.parse(raw) as PendingTopup;
      if (!p || typeof p.amount !== 'number' || Date.now() - p.startedAt > PENDING_TOPUP_TTL_MS) {
        await AsyncStorage.removeItem(key);
        return null;
      }
      return p;
    } catch {
      return null;
    }
  },

  async clearPending(): Promise<void> {
    try {
      const key = await pendingTopupKey();
      if (key) await AsyncStorage.removeItem(key);
    } catch { /* best-effort */ }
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

  async send(payload: { recipient_id: string; amount: number; note?: string }, idempotencyKey: string) {
    // Edge Function expects the recipient's public SunPay ID, not a UUID.
    return callFunction('transfer', {
      body: { recipient_sunpay_id: payload.recipient_id, amount: payload.amount, note: payload.note },
      timeoutMs: 25000,
      outcomeUnknownOnNetwork: true,
      idempotencyKey,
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
  phone?:   string;
  password: string;
  role:     string;
}) {
  await emitObservabilityEvent('registration_started', { email: payload.email, role: payload.role });
  const { data, error } = await supabase.auth.signUp({
    email:    payload.email,
    password: payload.password,
    options:  { data: { full_name: payload.name, ...(payload.phone ? { phone: payload.phone } : {}), role: payload.role } },
  });
  if (error) {
    await emitObservabilityEvent('registration_failed', { email: payload.email, role: payload.role });
    throw new Error(error.message);
  }
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Sign in or request a new verification email.');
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
