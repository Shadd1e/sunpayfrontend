/**
 * app/services/_shared.tsx
 * Shared types, constants, VTPass helpers, plan parsing, and UI primitives.
 */
import { StyleSheet, View, Text, Image, TouchableOpacity } from 'react-native';
import { Colors, Fonts, Radius } from '../../constants/theme';
import Icon from '../../components/Icon';
import { supabase } from '../../lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────
export type Plan = { label: string; code: string; amount: number };
// 9mobile rebranded to T2 in 2026 — VTPass's own service IDs still use the old
// "etisalat" slug internally (that's their API contract, not ours to change),
// so only the *display* key and brand colours change here.
export type NetworkKey = 'MTN' | 'Airtel' | 'Glo' | 'T2';
export type TabCategory = 'Hot' | 'Daily' | 'Weekly' | 'Monthly' | '2 Months' | 'Yearly' | 'Special' | 'Others';

// ─── Network constants ────────────────────────────────────────────────────────
export const AIRTIME_SID: Record<NetworkKey, string> = {
  MTN: 'mtn-airtime', Airtel: 'airtel-airtime', Glo: 'glo-airtime', T2: 'etisalat-airtime',
};
export const DATA_SID: Record<NetworkKey, string> = {
  MTN: 'mtn-data', Airtel: 'airtel-data', Glo: 'glo-data', T2: 'etisalat-data',
};
export const NETWORKS: NetworkKey[] = ['MTN', 'Airtel', 'Glo', 'T2'];

/** Legacy single-color map kept for backward compat (history screen etc.) */
export const NETWORK_COLORS: Record<NetworkKey, string> = {
  MTN: '#FFCB05', Airtel: '#ED1C24', Glo: '#009A44', T2: '#FF6A00',
};

/** Full brand palette used by the new service screens */
export const NETWORK_BRAND: Record<NetworkKey, {
  color: string;   // primary brand colour
  dim: string;     // faint tint — card bg at rest (selected)
  btn: string;     // buy button text colour
  abbr: string;    // abbreviation shown in the inline badge
}> = {
  MTN:    { color: '#FFCB05', dim: '#3A320A', btn: '#1A1400', abbr: 'MTN' },
  Airtel: { color: '#ED1C24', dim: '#3A0A0E', btn: '#FFFFFF', abbr: 'AIR' },
  Glo:    { color: '#009A44', dim: '#0A2A12', btn: '#FFFFFF', abbr: 'GLO' },
  // T2's actual brand orange from their 2026 relaunch — swap if you have their exact hex from brand guidelines.
  T2:     { color: '#FF6A00', dim: '#3A1D05', btn: '#FFFFFF', abbr: 'T2'  },
};

// ─── Network / provider logos ─────────────────────────────────────────────────
// Metro requires static `require()` calls, so this map has to be hand-written —
// it can't be built dynamically from a folder listing.
//
// PLACEHOLDER ASSETS: the files at assets/logos/*.png right now are plain
// generated badges (brand colour + abbreviation), NOT the real MTN/Airtel/Glo/T2
// logos. Drop your real licensed logo files into assets/logos/ using these exact
// filenames and everything below updates automatically — no code change needed.
const NETWORK_LOGO_SOURCES: Record<NetworkKey, any> = {
  MTN:    require('../../assets/logos/mtn.png'),
  Airtel: require('../../assets/logos/airtel.png'),
  Glo:    require('../../assets/logos/glo.png'),
  T2:     require('../../assets/logos/t2.png'),
};

export const CABLE_LOGO_SOURCES: Record<string, any> = {
  dstv:      require('../../assets/logos/dstv.png'),
  gotv:      require('../../assets/logos/gotv.png'),
  startimes: require('../../assets/logos/startimes.png'),
};

/** Real logo badge for a network — replaces the old flat colour dot everywhere. */
export function NetworkLogo({ network, size = 28 }: { network: NetworkKey; size?: number }) {
  return (
    <Image
      source={NETWORK_LOGO_SOURCES[network]}
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
      resizeMode="cover"
    />
  );
}

/** Row of the four networks; the selected one gets the SunPay gold ring. */
export function NetworkPicker({ value, onChange }: { value: NetworkKey | null; onChange: (n: NetworkKey) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {NETWORKS.map(net => (
        <OptionTile
          key={net}
          selected={value === net}
          onPress={() => onChange(net)}
          title={net}
          a11yLabel={`${net} network`}
          media={<NetworkLogo network={net} size={34} />}
          style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }}
        />
      ))}
    </View>
  );
}

/** Same idea for cable providers (DSTV / GOtv / Startimes). */
export function CableLogo({ providerId, size = 28 }: { providerId: string; size?: number }) {
  const src = CABLE_LOGO_SOURCES[providerId];
  if (!src) return null;
  return <Image source={src} style={{ width: size, height: size, borderRadius: size * 0.28 }} resizeMode="cover" />;
}

// ─── Bill payment method (electricity, cable, etc.) ──────────────────────────
// Unlike airtime/data, bills don't convert crypto/Paystack into SunCredits first —
// each is a direct, one-off payment method tied to that specific bill.
export type BillPayMethod = 'suncredits' | 'paystack' | 'crypto';

const BILL_METHOD_META: Record<BillPayMethod, { label: string; icon: string; hint: string }> = {
  suncredits: { label: 'SunCredits', icon: 'zap',     hint: '' },
  paystack:   { label: 'Bank Transfer', icon: 'bank',    hint: "You'll get a one-time account number. This bill pays automatically once the transfer lands." },
  crypto:     { label: 'Crypto',     icon: 'bitcoin', hint: "You'll get a deposit address for USDT, USDC, or BTC. This bill pays automatically once received." },
};

import { OptionTile, Section, Segmented } from '../../components/BillKit';

/** Reusable SunCredits / Bank Transfer (Paystack) / Crypto picker used on every bill screen. */
export function BillPaymentPicker({
  value, onChange,
}: {
  value: BillPayMethod;
  onChange: (m: BillPayMethod) => void;
  colors?: typeof Colors.dark;
}) {
  const methods: BillPayMethod[] = ['suncredits', 'paystack', 'crypto'];
  return (
    <Section label="Pay with" hint={BILL_METHOD_META[value].hint || undefined}>
      <Segmented
        value={value}
        onChange={onChange}
        options={methods.map(m => ({
          value: m,
          label: m === 'suncredits' ? 'Wallet' : m === 'paystack' ? 'Transfer' : 'Crypto',
          icon: BILL_METHOD_META[m].icon as any,
        }))}
      />
    </Section>
  );
}

export function billMethodLabel(m: BillPayMethod): string {
  return m === 'suncredits' ? 'SunPay wallet' : BILL_METHOD_META[m].label;
}

// ─── Disco / Cable ────────────────────────────────────────────────────────────
export const DISCOS = [
  { label: 'IKEDC',   sub: 'Ikeja',         id: 'ikeja-electric'  },
  { label: 'EKEDC',   sub: 'Eko',           id: 'eko-electric'    },
  { label: 'AEDC',    sub: 'Abuja',         id: 'abuja-electric'  },
  { label: 'PHEDC',   sub: 'Port Harcourt', id: 'phed'            },
  { label: 'EEDC',    sub: 'Enugu',         id: 'enugu-electric'  },
  { label: 'KAEDCO',  sub: 'Kaduna',        id: 'kaduna-electric' },
  { label: 'IBEDC',   sub: 'Ibadan',        id: 'ibadan-electric' },
  { label: 'JED',     sub: 'Jos',           id: 'jos-electric'    },
  { label: 'BEDC',    sub: 'Benin',         id: 'benin-electric'  },
  { label: 'KEDCO',   sub: 'Kano',          id: 'kano-electric'   },
];
export const CABLE_PROVIDERS = [
  { label: 'DSTV',      id: 'dstv',      color: '#0068B3' },
  { label: 'GOtv',      id: 'gotv',      color: '#E8B62A' },
  { label: 'Startimes', id: 'startimes', color: '#E84F1C' },
];

export const FAVOURITES_KEY = 'sunpay_airtime_favourites';
export const MAX_FAVOURITES = 5;

// ─── Network detection ────────────────────────────────────────────────────────
const PREFIX_MAP: Record<string, NetworkKey> = {
  '0703':'MTN','0706':'MTN','0803':'MTN','0806':'MTN','0810':'MTN',
  '0813':'MTN','0814':'MTN','0816':'MTN','0903':'MTN','0906':'MTN','0913':'MTN',
  '0701':'Airtel','0708':'Airtel','0802':'Airtel','0808':'Airtel','0812':'Airtel',
  '0901':'Airtel','0902':'Airtel','0904':'Airtel','0907':'Airtel','0912':'Airtel',
  '0705':'Glo','0805':'Glo','0807':'Glo','0811':'Glo','0815':'Glo','0905':'Glo',
  '0809':'T2','0817':'T2','0818':'T2','0909':'T2','0908':'T2',
};
export function detectNetwork(phone: string): NetworkKey | null {
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 4) return null;
  const prefix = clean.startsWith('234') ? '0' + clean.slice(3, 6) : clean.slice(0, 4);
  return PREFIX_MAP[prefix] ?? null;
}

// ─── VTPass ───────────────────────────────────────────────────────────────────
export async function callVtpass(params: Record<string, unknown>) {
  if (__DEV__) console.log('📡 [vtpass] params:', JSON.stringify(params));
  const { data, error } = await supabase.functions.invoke('vtpass-bill', { body: params });
  if (__DEV__) { console.log('📥 [vtpass] data:', JSON.stringify(data)); if (error) console.error('📥 error:', JSON.stringify(error)); }
  if (error) {
    // Non-2xx from the edge function (402 insufficient funds, 502 provider failed + refunded).
    // Surface its own message instead of a generic one.
    const ctx = (error as any).context;
    let body: any = null;
    try { body = typeof ctx?.json === 'function' ? await ctx.json() : null; } catch {}
    if (body?.error) return { error: String(body.error) } as Record<string, unknown>;
    throw new Error((error as any).message ?? 'Edge function error');
  }
  return data as Record<string, unknown>;
}
export async function fetchVtpassVariations(serviceId: string): Promise<Plan[]> {
  const { data, error } = await supabase.functions.invoke('vtpass-bill', {
    body: { action: 'get-variations', service_id: serviceId },
  });
  if (error) throw error;
  const rows: any[] = data?.content?.varations ?? data?.content?.variations ?? [];
  const seen = new Set<string>();
  return rows
    .filter((v: any) => { const c = String(v.variation_code); if (seen.has(c)) return false; seen.add(c); return true; })
    .map((v: any) => ({ label: v.name, code: String(v.variation_code), amount: Number(v.variation_amount) }));
}

// ─── Plan parsing ─────────────────────────────────────────────────────────────
/** Extracts display size ("1GB", "500MB") and duration ("30 days") from a raw VTPass label. */
export function parsePlanLabel(label: string): { displaySize: string; duration: string } {
  const sizeMatch = label.match(/(\d+(?:\.\d+)?)\s*(GB|MB|TB)/i);
  let displaySize = '';
  if (sizeMatch) {
    const n = parseFloat(sizeMatch[1]);
    displaySize = `${n % 1 === 0 ? n.toFixed(0) : n}${sizeMatch[2].toUpperCase()}`;
  } else {
    displaySize = label.replace(/\s*—\s*₦[\d,]+/, '').trim().slice(0, 10);
  }
  let duration = '';
  if      (/daily|1[- ]?day|24[- ]?h/i.test(label))              duration = '1 day';
  else if (/2[- ]?day/i.test(label))                              duration = '2 days';
  else if (/3[- ]?day/i.test(label))                              duration = '3 days';
  else if (/weekly|7[- ]?day|1[- ]?week/i.test(label))           duration = '7 days';
  else if (/14[- ]?day|2[- ]?week/i.test(label))                  duration = '14 days';
  else if (/monthly|30[- ]?day|1[- ]?month/i.test(label))        duration = '30 days';
  else if (/60[- ]?day|2[- ]?month/i.test(label))                duration = '60 days';
  else if (/90[- ]?day|3[- ]?month/i.test(label))                duration = '90 days';
  else if (/yearly|365|1[- ]?year|12[- ]?month/i.test(label))    duration = '1 year';
  return { displaySize, duration };
}

// ─── Plan categorisation ──────────────────────────────────────────────────────
const TAB_ORDER: TabCategory[] = ['Hot','Daily','Weekly','Monthly','2 Months','Yearly','Special','Others'];
const TAB_RULES: { tab: TabCategory; test: (l: string) => boolean }[] = [
  { tab: 'Hot',      test: l => /sme|corporate|combo|awuf|xtratalk|bestsell|popular|data science|promo/i.test(l) },
  { tab: 'Daily',    test: l => /daily|1[- ]?day|24[- ]?h/i.test(l) },
  { tab: 'Weekly',   test: l => /weekly|7[- ]?day|1[- ]?week/i.test(l) },
  { tab: 'Monthly',  test: l => /monthly|30[- ]?day|1[- ]?month/i.test(l) },
  { tab: '2 Months', test: l => /60[- ]?day|2[- ]?month/i.test(l) },
  { tab: 'Yearly',   test: l => /yearly|365|1[- ]?year/i.test(l) },
  { tab: 'Special',  test: l => /social|youtube|instagram|tiktok|student|night|morning|weekend/i.test(l) },
];

export function categorisePlans(plans: Plan[]): { tab: TabCategory; plans: Plan[] }[] {
  const buckets: Partial<Record<TabCategory, Plan[]>> = {};
  const assigned = new Set<string>();
  for (const rule of TAB_RULES) {
    for (const p of plans) {
      if (rule.test(p.label) && !assigned.has(p.code)) {
        if (!buckets[rule.tab]) buckets[rule.tab] = [];
        buckets[rule.tab]!.push(p);
        assigned.add(p.code);
      }
    }
  }
  // Uncategorised → Others
  const others = plans.filter(p => !assigned.has(p.code));
  if (others.length > 0) buckets['Others'] = others;
  // If Hot is empty, seed it with the cheapest 8 plans (most purchased heuristic)
  if (!buckets['Hot'] || buckets['Hot'].length === 0) {
    buckets['Hot'] = [...plans].sort((a, b) => a.amount - b.amount).slice(0, 8);
  }
  return TAB_ORDER
    .filter(tab => (buckets[tab]?.length ?? 0) > 0)
    .map(tab => ({ tab, plans: buckets[tab]! }));
}

/** Legacy groupDataPlans kept so cable.tsx doesn't break */
export type PlanGroup = { title: string; emoji: string; plans: Plan[] };
export function groupDataPlans(plans: Plan[]): PlanGroup[] {
  return categorisePlans(plans).map(({ tab, plans }) => ({
    title: tab, emoji: '', plans,
  }));
}

// ─── Shared Feedback component ────────────────────────────────────────────────
export function Feedback({ error, success }: { error: string; success: string }) {
  if (!error && !success) return null;
  const ok = !!success;
  return (
    <View style={[fb.row, ok ? fb.successRow : fb.errorRow]}>
      <Icon name={ok ? 'check' : 'alert'} size={13} color={ok ? Colors.green : Colors.red} />
      <Text style={[fb.text, { color: ok ? Colors.green : Colors.red }]}>{success || error}</Text>
    </View>
  );
}
const fb = StyleSheet.create({
  row:        { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1 },
  text:       { fontFamily: Fonts.lexend.semiBold, fontSize: 12, flex: 1 },
  successRow: { backgroundColor: Colors.green + '14', borderColor: Colors.green + '40' },
  errorRow:   { backgroundColor: Colors.red   + '12', borderColor: Colors.red   + '30' },
});
