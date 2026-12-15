import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export type TransactionGateResult = {
  ok: boolean;
  code?: string;
  message?: string;
  trust_tier?: number;
};

/**
 * Server-side transaction gate.
 *
 * IMPORTANT: call this with the service-role Supabase client. The database
 * function is intentionally not executable by normal authenticated clients.
 */
export async function assertCanTransact(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ allowed: boolean; result: TransactionGateResult; error?: string }> {
  const { data, error } = await supabase.rpc('assert_user_can_transact', {
    p_user_id: userId,
  });

  if (error) {
    return {
      allowed: false,
      result: { ok: false, code: 'security_check_failed' },
      error: error.message,
    };
  }

  const result = (data ?? { ok: false, code: 'security_check_failed' }) as TransactionGateResult;
  return { allowed: result.ok === true, result };
}

export function securityDeniedResponse(result: TransactionGateResult, cors?: Record<string, string>) {
  const headers = {
    'Content-Type': 'application/json',
    ...(cors ?? {}),
  };

  const status = result.code === 'transactions_suspended' ? 423 : 503;
  return new Response(
    JSON.stringify({
      ok: false,
      error: result.message ?? 'This transaction cannot be completed right now.',
      code: result.code ?? 'security_check_failed',
    }),
    { status, headers },
  );
}
