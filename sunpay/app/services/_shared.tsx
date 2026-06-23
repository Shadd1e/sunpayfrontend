/**
 * app/services/_shared.tsx
 * Shared types, constants, VTPass helpers, and UI primitives used
 * across all four service screens.
 */
import { StyleSheet, View, Text } from 'react-native';
import { Colors, Fonts, Radius } from '../../constants/theme';
import Icon from '../../components/Icon';
import { supabase } from '../../lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────
export type Plan = { label: string; code: string; amount: number };

export type NetworkKey = 'MTN' | 'Airtel' | 'Glo' | '9Mobile';

// ─── Network constants ────────────────────────────────────────────────────────
export const AIRTIME_SID: Record<NetworkKey, string> = {
  MTN:     'mtn-airtime',
  Airtel:  'airtel-airtime',
  Glo:     'glo-airtime',
  '9Mobile': 'etisalat-airtime',
};

export const DATA_SID: Record<NetworkKey, string> = {
  MTN:     'mtn-data',
  Airtel:  'airtel-data',
  Glo:     'glo-data',
  '9Mobile': 'etisalat-data',
};

export const NETWORKS: NetworkKey[] = ['MTN', 'Airtel', 'Glo', '9Mobile'];

export const NETWORK_COLORS: Record<NetworkKey, string> = {
  MTN:     '#FFCB05',
  Airtel:  '#ED1C24',
  Glo:     '#009A44',
  '9Mobile': '#007B5E',
};

export const DISCOS = [
  { label: 'EKEDC',   sub: 'Ikeja',  id: 'ikeja-electric'  },
  { label: 'IKEDC',   sub: 'Eko',    id: 'eko-electric'    },
  { label: 'AEDC',    sub: 'Abuja',  id: 'abuja-electric'  },
  { label: 'PHEDC',   sub: 'Port Harcourt', id: 'phed'     },
  { label: 'EEDC',    sub: 'Enugu',  id: 'enugu-electric'  },
  { label: 'KEDCO',   sub: 'Kaduna', id: 'kaduna-electric' },
  { label: 'IBEDC',   sub: 'Ibadan', id: 'ibadan-electric' },
  { label: 'JED',     sub: 'Jos',    id: 'jos-electric'    },
  { label: 'BEDC',    sub: 'Benin',  id: 'benin-electric'  },
  { label: 'KAEDCO',  sub: 'Kano',   id: 'kano-electric'   },
];

export const CABLE_PROVIDERS = [
  { label: 'DSTV',      id: 'dstv',      color: '#0068B3' },
  { label: 'GOtv',      id: 'gotv',      color: '#E8B62A' },
  { label: 'Startimes', id: 'startimes', color: '#E84F1C' },
];

export const FAVOURITES_KEY = 'sunpay_airtime_favourites';
export const MAX_FAVOURITES = 5;

// ─── Network auto-detection from phone prefix ─────────────────────────────────
const MTN_PREFIXES = [
  '0703','0706','0803','0806','0810','0813','0814','0816','0903','0906','0913',
];
const AIRTEL_PREFIXES = [
  '0701','0708','0802','0808','0812','0901','0902','0904','0907',
];
const GLO_PREFIXES = [
  '0705','0805','0807','0811','0815',
];
const NINEMOBILE_PREFIXES = [
  '0809','0817','0818','0909','0908',
];

export function detectNetwork(phone: string): NetworkKey | null {
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 4) return null;
  const prefix = clean.startsWith('234') ? '0' + clean.slice(3, 6) : clean.slice(0, 4);
  if (MTN_PREFIXES.includes(prefix))       return 'MTN';
  if (AIRTEL_PREFIXES.includes(prefix))    return 'Airtel';
  if (GLO_PREFIXES.includes(prefix))       return 'Glo';
  if (NINEMOBILE_PREFIXES.includes(prefix)) return '9Mobile';
  return null;
}

// ─── VTPass edge function call ────────────────────────────────────────────────
export async function callVtpass(params: Record<string, unknown>) {
  if (__DEV__) {
    console.log('📡 [vtpass-bill] Params:', JSON.stringify(params));
  }
  const { data, error } = await supabase.functions.invoke('vtpass-bill', { body: params });
  if (__DEV__) {
    console.log('📥 [vtpass-bill] Response:', JSON.stringify(data));
    if (error) console.error('📥 [vtpass-bill] Error:', JSON.stringify(error));
  }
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
    .filter((v: any) => {
      const code = String(v.variation_code);
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    })
    .map((v: any) => ({
      label:  v.name,
      code:   String(v.variation_code),
      amount: Number(v.variation_amount),
    }));
}

// ─── Data plan grouping ───────────────────────────────────────────────────────
export type PlanGroup = { title: string; emoji: string; plans: Plan[] };

const GROUP_KEYWORDS: { title: string; emoji: string; keywords: string[] }[] = [
  { title: 'Popular',  emoji: '🔥', keywords: ['sme', 'corporate', 'combo', 'bestsell', 'popular'] },
  { title: 'Daily',    emoji: '⚡', keywords: ['daily', '1 day', '1day', '24hr', '24 hr'] },
  { title: 'Weekly',   emoji: '📅', keywords: ['weekly', '7 day', '7day', 'week'] },
  { title: 'Monthly',  emoji: '📆', keywords: ['monthly', '30 day', '30day', 'month', '1 month'] },
  { title: '2 Months', emoji: '🗓',  keywords: ['2 month', '60 day', '60day'] },
  { title: 'Yearly',   emoji: '🌟', keywords: ['yearly', '365', '1 year', '12 month'] },
];

export function groupDataPlans(plans: Plan[]): PlanGroup[] {
  const groups: Record<string, Plan[]> = {};
  const assigned = new Set<string>();

  for (const g of GROUP_KEYWORDS) {
    for (const plan of plans) {
      const lower = plan.label.toLowerCase();
      if (g.keywords.some(k => lower.includes(k))) {
        if (!groups[g.title]) groups[g.title] = [];
        groups[g.title].push(plan);
        assigned.add(plan.code);
      }
    }
  }

  // Anything unassigned goes into "Other"
  const others = plans.filter(p => !assigned.has(p.code));
  if (others.length > 0) groups['Other'] = others;

  return GROUP_KEYWORDS
    .filter(g => groups[g.title]?.length)
    .map(g => ({ title: g.title, emoji: g.emoji, plans: groups[g.title] }))
    .concat(groups['Other'] ? [{ title: 'Other', emoji: '📦', plans: groups['Other'] }] : []);
}

// ─── Shared UI components ─────────────────────────────────────────────────────

/** Inline error / success feedback strip */
export function Feedback({ error, success }: { error: string; success: string }) {
  if (!error && !success) return null;
  return (
    <>
      {!!error && (
        <View style={fb.row}>
          <Icon name="alert" size={13} color={Colors.red} />
          <Text style={[fb.text, { color: Colors.red }]}>{error}</Text>
        </View>
      )}
      {!!success && (
        <View style={[fb.row, fb.successRow]}>
          <Icon name="check" size={13} color={Colors.green} />
          <Text style={[fb.text, { color: Colors.green }]}>{success}</Text>
        </View>
      )}
    </>
  );
}

const fb = StyleSheet.create({
  row:        { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  text:       { fontFamily: Fonts.lexend.semiBold, fontSize: 12, flex: 1 },
  successRow: {
    backgroundColor: Colors.green + '14',
    borderColor: Colors.green + '40',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
