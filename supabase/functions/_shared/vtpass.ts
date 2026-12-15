// supabase/functions/_shared/vtpass.ts
// Thin VTPass client. VTPass is a PREPAID wallet — there is no way to pull
// funds into it via API; someone must bank-transfer + submit a "Payment
// Notification" on vtpass.com manually. See pool-vtpass-balance-check.
const VTPASS_BASE = Deno.env.get('VTPASS_BASE_URL') ?? 'https://vtpass.com/api';
const VTPASS_USER = Deno.env.get('VTPASS_USERNAME')!;
const VTPASS_PASS = Deno.env.get('VTPASS_PASSWORD')!;

function auth() {
  return 'Basic ' + btoa(`${VTPASS_USER}:${VTPASS_PASS}`);
}

// Always set a timeout — an unbounded fetch to a third party is a hazard.
async function fetchWithTimeout(url: string, opts: RequestInit, ms = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function vtpassPurchase(params: {
  request_id: string;
  serviceID: string;
  billersCode?: string;
  variation_code?: string;
  amount: number;
  phone: string;
}) {
  try {
    const res = await fetchWithTimeout(`${VTPASS_BASE}/pay`, {
      method: 'POST',
      headers: { Authorization: auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    return { ok: true, timedOut: false, data };
  } catch (e: any) {
    const timedOut = e.name === 'AbortError';
    return { ok: false, timedOut, error: e.message };
  }
}

export async function vtpassRequery(request_id: string) {
  const res = await fetchWithTimeout(`${VTPASS_BASE}/requery`, {
    method: 'POST',
    headers: { Authorization: auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id }),
  });
  return await res.json();
}

export async function vtpassBalance(): Promise<number | null> {
  const res = await fetchWithTimeout(`${VTPASS_BASE}/balance`, {
    method: 'GET',
    headers: { Authorization: auth() },
  });
  const data = await res.json();
  return data?.contents?.balance != null ? Number(data.contents.balance) : null;
}
