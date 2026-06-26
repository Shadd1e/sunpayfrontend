/**
 * app/services/_shared.tsx
 * Shared types, constants, VTPass helpers, plan parsing, and UI primitives.
 */
import { StyleSheet, View, Text } from 'react-native';
import { Colors, Fonts, Radius } from '../../constants/theme';
import Icon from '../../components/Icon';
import { supabase } from '../../lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────
export type Plan = { label: string; code: string; amount: number };
export type NetworkKey = 'MTN' | 'Airtel' | 'Glo' | '9Mobile';
export type TabCategory = 'Hot' | 'Daily' | 'Weekly' | 'Monthly' | '2 Months' | 'Yearly' | 'Special' | 'Others';

// ─── Network constants ────────────────────────────────────────────────────────
export const AIRTIME_SID: Record<NetworkKey, string> = {
  MTN: 'mtn-airtime', Airtel: 'airtel-airtime', Glo: 'glo-airtime', '9Mobile': 'etisalat-airtime',
};
export const DATA_SID: Record<NetworkKey, string> = {
  MTN: 'mtn-data', Airtel: 'airtel-data', Glo: 'glo-data', '9Mobile': 'etisalat-data',
};
export const NETWORKS: NetworkKey[] = ['MTN', 'Airtel', 'Glo', '9Mobile'];

/** Legacy single-color map kept for backward compat (history screen etc.) */
export const NETWORK_COLORS: Record<NetworkKey, string> = {
  MTN: '#FFCB05', Airtel: '#ED1C24', Glo: '#009A44', '9Mobile': '#007B5E',
};

/** Full brand palette used by the new service screens */
export const NETWORK_BRAND: Record<NetworkKey, {
  color: string;   // primary brand colour
  dim: string;     // faint tint — card bg at rest (selected)
  btn: string;     // buy button text colour
  abbr: string;    // abbreviation shown in the inline badge
}> = {
  MTN:      { color: '#FFCB05', dim: '#3A320A', btn: '#1A1400', abbr: 'MTN'  },
  Airtel:   { color: '#ED1C24', dim: '#3A0A0E', btn: '#FFFFFF', abbr: 'AIR'  },
  Glo:      { color: '#009A44', dim: '#0A2A12', btn: '#FFFFFF', abbr: 'GLO'  },
  '9Mobile':{ color: '#007B5E', dim: '#0A2020', btn: '#FFFFFF', abbr: '9MOB' },
};

// ─── Disco / Cable ────────────────────────────────────────────────────────────
export const DISCOS = [
  { label: 'EKEDC',   sub: 'Ikeja',         id: 'ikeja-electric'  },
  { label: 'IKEDC',   sub: 'Eko',           id: 'eko-electric'    },
  { label: 'AEDC',    sub: 'Abuja',         id: 'abuja-electric'  },
  { label: 'PHEDC',   sub: 'Port Harcourt', id: 'phed'            },
  { label: 'EEDC',    sub: 'Enugu',         id: 'enugu-electric'  },
  { label: 'KEDCO',   sub: 'Kaduna',        id: 'kaduna-electric' },
  { label: 'IBEDC',   sub: 'Ibadan',        id: 'ibadan-electric' },
  { label: 'JED',     sub: 'Jos',           id: 'jos-electric'    },
  { label: 'BEDC',    sub: 'Benin',         id: 'benin-electric'  },
  { label: 'KAEDCO',  sub: 'Kano',          id: 'kano-electric'   },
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
  '0809':'9Mobile','0817':'9Mobile','0818':'9Mobile','0909':'9Mobile','0908':'9Mobile',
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
  if (error) throw new Error((error as any).message ?? 'Edge function error');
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
