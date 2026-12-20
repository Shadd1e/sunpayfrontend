// lib/logger.ts — Centralized logging for SunPay

import { supabase } from './api';

const isDev = __DEV__;

function ts(): string {
  return new Date().toISOString();
}

function shouldRedact(key: string): boolean {
  const bad = ['password', 'token', 'secret', 'pin', 'credential'];
  return bad.some(b => key.toLowerCase().includes(b));
}

function safeStringify(obj: any): string {
  try {
    return JSON.stringify(obj, (key, val) => {
      if (shouldRedact(key)) return '[REDACTED]';
      return val;
    });
  } catch {
    return String(obj);
  }
}

async function writeToSupabase(level: string, message: string, meta?: any) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('app_logs').insert({
      level,
      message,
      meta: meta ? safeStringify(meta) : null,
      user_id: user?.id ?? null,
      created_at: new Date().toISOString(),
    });
  } catch (_) {}
}

export const logger = {
  info(message: string, meta?: any) {
    if (isDev) {
      console.log(`ℹ️ [${ts()}] INFO: ${message}`, meta ?? '');
    } else {
      writeToSupabase('info', message, meta);
    }
  },

  error(message: string, error?: any) {
    if (isDev) {
      console.error(`❌ [${ts()}] ERROR: ${message}`, error ?? '');
    } else {
      writeToSupabase('error', message, { error: String(error) });
    }
  },

  // Non-fatal issues worth recording but that don't rise to `error` —
  // e.g. a caught exception in a fallback path, or an ErrorBoundary catch
  // that the app already recovered from. Several call sites (app/_layout.tsx,
  // components/ErrorBoundary.tsx) call logger.warn(), but it didn't exist
  // on this object before, so those calls threw at runtime.
  warn(message: string, ...meta: any[]) {
    if (isDev) {
      console.warn(`⚠️ [${ts()}] WARN: ${message}`, ...meta);
    } else {
      writeToSupabase('warn', message, meta.length ? meta : undefined);
    }
  },

  transaction(message: string, meta?: any) {
    if (isDev) {
      console.log(`💸 [${ts()}] TX: ${message}`, meta ?? '');
    } else {
      writeToSupabase('transaction', message, meta);
    }
  },

  auth(message: string, meta?: any) {
    if (isDev) {
      console.log(`🔑 [${ts()}] AUTH: ${message}`, meta ?? '');
    } else {
      writeToSupabase('auth', message, meta);
    }
  },
};
