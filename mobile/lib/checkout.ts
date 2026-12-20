// lib/checkout.ts
// Shared helpers for the in-app Flutterwave checkout (wallet top-up and bill payments).

export type CheckoutOutcome = 'success' | 'cancelled' | 'failed' | 'unknown';

/** URLs the checkout WebView is allowed to load itself. */
export const WEB_URL = /^(https?:|about:|data:|blob:)/i;

/**
 * Reads the page Flutterwave sends the customer back to.
 *
 * - 'success' / 'cancelled' / 'failed': the return URL carried a clear status.
 * - 'unknown': the app's own return link was opened without a status. We cannot
 *   tell what happened, so the caller must ask the server instead of assuming.
 * - null: not a return page, keep browsing inside the WebView.
 *
 * A "success" only starts the confirmation step. The wallet or bill is never
 * marked paid by this app.
 */
export function parseCheckoutReturn(url: string): CheckoutOutcome | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }

  const status = (u.searchParams.get('status') ?? '').toLowerCase();
  const mapped: CheckoutOutcome | null =
    ['successful', 'success', 'completed'].includes(status) ? 'success'
    : ['cancelled', 'canceled'].includes(status) ? 'cancelled'
    : ['failed', 'error'].includes(status) ? 'failed'
    : null;

  // sunpay://topup-complete?status=...  (or bill-complete / payment-complete)
  if (u.protocol === 'sunpay:') {
    if (mapped) return mapped;
    return /(topup|bill|payment)-complete/i.test(url) ? 'unknown' : null;
  }

  // https return page: only trust a status that comes with a payment reference,
  // so Flutterwave's own checkout pages can't trigger this by accident.
  const hasRef =
    u.searchParams.has('tx_ref') || u.searchParams.has('transaction_id') || u.searchParams.has('reference');
  return mapped && hasRef ? mapped : null;
}
