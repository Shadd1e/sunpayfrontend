/**
 * app/(tabs)/services.tsx  — Services Hub
 *
 * Four service launcher cards + recent transactions per service.
 * Tapping a card navigates to the dedicated full screen for that service.
 * Deep-link param `service` routes directly to that screen on arrival.
 */
import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Animated,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { useEntrance, useStaggeredEntrance, usePressScale } from '../../hooks/useEntrance';
import Icon, { IconName } from '../../components/Icon';
import { SkeletonRow } from '../../components/Skeleton';
import { wallet, supabase } from '../../lib/api';

// ─── Service definitions ─────────────────────────────────────────────────────
type ServiceKey = 'airtime' | 'electricity' | 'cable' | 'data';

const SERVICES: {
  key: ServiceKey;
  icon: IconName;
  label: string;
  sub: string;
  accent: string;
  route: string;
}[] = [
  { key: 'airtime',     icon: 'phone', label: 'Airtime',     sub: 'All networks',          accent: '#FFCC00', route: '/services/airtime'      },
  { key: 'electricity', icon: 'bulb',  label: 'Electricity', sub: 'EKEDC, IKEDC & more',  accent: '#F5A623', route: '/services/electricity'  },
  { key: 'cable',       icon: 'tv',    label: 'Cable TV',    sub: 'DSTV, GOtv, Startimes', accent: '#3498DB', route: '/services/cable'        },
  { key: 'data',        icon: 'sim',   label: 'Data',        sub: 'All networks',          accent: '#2ECC71', route: '/services/data'         },
];

// Map Supabase tx_type to service key for recent activity
const TX_TYPE_MAP: Record<string, ServiceKey> = {
  airtime:        'airtime',
  electricity:    'electricity',
  cable_tv:       'cable',
  mobile_data:    'data',
  data:           'data',
};

type RecentTx = { id: string; description: string; amount: number; created_at: string; tx_type: string };

// ─── Service card with press-scale ────────────────────────────────────────────
function ServiceCard({ svc, delay, onPress }: {
  svc: typeof SERVICES[0];
  delay: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { scale, onPressIn, onPressOut } = usePressScale(0.94);
  const { style: entranceStyle } = useEntrance({ delay, fromY: 20, fromScale: 0.94 });

  return (
    <Animated.View style={[{ width: '48%' }, entranceStyle]}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <TouchableOpacity
          style={[s.serviceCard, { backgroundColor: colors.card }]}
          onPress={onPress}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          activeOpacity={1}
        >
          <View style={[s.serviceIconWrap, { backgroundColor: svc.accent + '18' }]}>
            <Icon name={svc.icon} size={22} color={svc.accent} />
          </View>
          <Text style={[s.serviceName, { color: colors.text }]}>{svc.label}</Text>
          <Text style={[s.serviceSub, { color: colors.text3 }]}>{svc.sub}</Text>
          <View style={[s.serviceArrow, { backgroundColor: svc.accent + '18' }]}>
            <Icon name="chevron-right" size={12} color={svc.accent} strokeWidth={2.5} />
          </View>
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );
}

// ─── Sun Autowash banner — full-width, gold, sits above the grid ─────────────
function AutowashBanner({ delay, onPress }: { delay: number; onPress: () => void }) {
  const { scale, onPressIn, onPressOut } = usePressScale(0.97);
  const { style: entranceStyle } = useEntrance({ delay, fromY: 20, fromScale: 0.97 });

  return (
    <Animated.View style={entranceStyle}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <TouchableOpacity
          style={s.autowashCard}
          onPress={onPress}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          activeOpacity={1}
        >
          <View style={s.autowashIconWrap}>
            <Icon name="car" size={24} color="#000" />
          </View>
          <View style={s.autowashMid}>
            <Text style={s.autowashName}>Sun Autowash</Text>
            <Text style={s.autowashSub}>Clean your car. Pay with SunPay.</Text>
          </View>
          <View style={s.autowashArrow}>
            <Icon name="chevron-right" size={14} color="#000" strokeWidth={2.5} />
          </View>
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );
}

// ─── Main screen ─────────────────────────────────────────────────────────────
export default function ServicesHub() {
  const { colors }  = useTheme();
  const router      = useRouter();
  const { service: deepLink } = useLocalSearchParams<{ service?: string }>();

  const [balance, setBalance]     = useState<number | null>(null);
  const [recentTxs, setRecentTxs] = useState<RecentTx[]>([]);
  const [txLoading, setTxLoading] = useState(true);

  const { style: headerStyle } = useEntrance({ fromY: -16, fromScale: 1 });

  // Deep-link: go straight to service screen if param present
  useEffect(() => {
    const key = deepLink as ServiceKey | undefined;
    const svc = SERVICES.find(s => s.key === key);
    if (svc) router.push(svc.route as any);
  }, [deepLink]);

  useEffect(() => {
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
    loadRecent();
  }, []);

  async function loadRecent() {
    setTxLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('transactions')
        .select('id, description, amount, created_at, tx_type')
        .eq('user_id', user.id)
        .in('tx_type', ['airtime', 'electricity', 'cable_tv', 'mobile_data', 'data'])
        .order('created_at', { ascending: false })
        .limit(6);
      if (data) setRecentTxs(data);
    } catch {}
    setTxLoading(false);
  }

  function navigate(svc: typeof SERVICES[0]) {
    router.push(svc.route as any);
  }

  const txStagger = useStaggeredEntrance(recentTxs.length, 280);

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <Animated.View style={[s.header, headerStyle]}>
        <Text style={[s.title, { color: colors.text }]}>Services</Text>
        {balance !== null && (
          <View style={[s.balPill, { backgroundColor: colors.bg3 }]}>
            <Text style={[s.balPillText, { color: Colors.gold }]}>
              {balance.toLocaleString('en-NG')} SC
            </Text>
          </View>
        )}
      </Animated.View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
      >
        {/* ── Sun Autowash — full-width, stands apart from the grid below ── */}
        <View style={{ marginBottom: 14 }}>
          <AutowashBanner delay={0} onPress={() => router.push('/autowash')} />
        </View>

        {/* ── Service launcher grid ── */}
        <View style={s.grid}>
          {SERVICES.map((svc, i) => (
            <ServiceCard
              key={svc.key}
              svc={svc}
              delay={(i + 1) * 55}
              onPress={() => navigate(svc)}
            />
          ))}
        </View>

        {/* ── Recent activity ── */}
        <Text style={[s.sectionTitle, { color: colors.text }]}>Recent Activity</Text>

        {txLoading && (
          <View style={{ gap: 10 }}>
            {[0,1,2].map(i => (
              <SkeletonRow key={i} style={{ backgroundColor: colors.card, borderRadius: Radius.lg, padding: 14 }} />
            ))}
          </View>
        )}

        {!txLoading && recentTxs.length === 0 && (
          <View style={[s.emptyBox, { backgroundColor: colors.card }]}>
            <Icon name="history" size={22} color={colors.text3} />
            <Text style={[s.emptyText, { color: colors.text3 }]}>No service transactions yet</Text>
          </View>
        )}

        {!txLoading && recentTxs.map((tx, i) => {
          const svcKey = TX_TYPE_MAP[tx.tx_type];
          const svc    = SERVICES.find(s => s.key === svcKey);
          const date   = new Date(tx.created_at);
          const dateStr = date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
          const timeStr = date.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });

          return (
            <Animated.View key={tx.id} style={[txStagger[i], { marginBottom: 10 }]}>
              <TouchableOpacity
                style={[s.txRow, { backgroundColor: colors.card }]}
                onPress={() => svc && navigate(svc)}
                activeOpacity={0.75}
              >
                <View style={[s.txIconWrap, { backgroundColor: (svc?.accent ?? Colors.gold) + '18' }]}>
                  <Icon name={(svc?.icon ?? 'star') as IconName} size={17} color={svc?.accent ?? Colors.gold} />
                </View>
                <View style={s.txMid}>
                  <Text style={[s.txDesc, { color: colors.text }]} numberOfLines={1}>{tx.description}</Text>
                  <Text style={[s.txDate, { color: colors.text3 }]}>{dateStr} · {timeStr}</Text>
                </View>
                <Text style={[s.txAmt, { color: Colors.red }]}>
                  -₦{tx.amount.toLocaleString('en-NG')}
                </Text>
              </TouchableOpacity>
            </Animated.View>
          );
        })}

      </ScrollView>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root:   { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 22, paddingTop: 56, paddingBottom: 20,
  },
  title:       { fontFamily: Fonts.lexend.extraBold, fontSize: 24, letterSpacing: -0.5 },
  balPill:     { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  balPillText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },

  scroll: { paddingHorizontal: 20, paddingBottom: 52 },

  // Sun Autowash banner
  autowashCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    borderRadius: 22, padding: 18,
    backgroundColor: Colors.gold, ...Shadow.gold,
  },
  autowashIconWrap: {
    width: 46, height: 46, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.14)',
  },
  autowashMid:  { flex: 1 },
  autowashName: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', marginBottom: 2 },
  autowashSub:  { fontFamily: Fonts.lexend.regular, fontSize: 12, color: 'rgba(0,0,0,0.65)' },
  autowashArrow: {
    width: 26, height: 26, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.14)',
  },

  // Service cards
  grid:         { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 32 },
  serviceCard:  { borderRadius: 22, padding: 18, position: 'relative', overflow: 'hidden' },
  serviceIconWrap: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  serviceName:  { fontFamily: Fonts.lexend.extraBold, fontSize: 14, marginBottom: 3 },
  serviceSub:   { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  serviceArrow: {
    position: 'absolute', top: 14, right: 14,
    width: 24, height: 24, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },

  // Recent activity
  sectionTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, marginBottom: 14, letterSpacing: -0.3 },

  txRow:     { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: Radius.lg, padding: 14 },
  txIconWrap:{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  txMid:     { flex: 1, gap: 3 },
  txDesc:    { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  txDate:    { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  txAmt:     { fontFamily: Fonts.lexend.bold, fontSize: 13 },

  emptyBox:  { borderRadius: Radius.lg, padding: 28, alignItems: 'center', gap: 10 },
  emptyText: { fontFamily: Fonts.lexend.regular, fontSize: 13 },
});
