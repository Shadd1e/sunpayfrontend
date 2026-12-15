// supabase/functions/_shared/webhookAuth.ts
// Shared-secret webhook check that FAILS CLOSED.
//
// Returns true only when the secret is configured, the header is present,
// and the two match. A missing env var or missing header is always a
// rejection, never `undefined === undefined`. The comparison is
// constant-time so the secret can't be recovered via response timing.

export function secretMatches(
  received: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected || !received) return false;
  const enc = new TextEncoder();
  const a = enc.encode(received);
  const b = enc.encode(expected);
  // Always walk the expected length so timing doesn't leak how many
  // leading bytes matched; a length mismatch still fails.
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) {
    diff |= (a[i] ?? 0) ^ b[i];
  }
  return diff === 0;
}
