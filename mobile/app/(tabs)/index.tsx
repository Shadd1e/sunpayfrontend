import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  Modal, RefreshControl, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ReceiptModal, { txIcon, txAmount, txTitle } from '../../components/ReceiptModal';
import { hapticSelect } from '../../lib/haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useFocusEffect } from 'expo-router';
import { Colors, Fonts, Radius, Shadow, formatNaira } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';
import Skeleton, { SkeletonRow } from '../../components/Skeleton';
import { wallet, profile, transactions, supabase } from '../../lib/api';
import GlowOrb from '../../components/GlowOrb';
import VerifiedBadge from '../../components/VerifiedBadge';
import NotificationsPanel from '../../components/NotificationsPanel';
import { security } from '../../lib/api';

const ONBOARDING_KEY_PREFIX = 'sunpay_home_guide_done_v2';
const HIDE_BALANCE_KEY = 'sunpay_hide_balance';

const ONBOARDING_STEPS = [
  {
    icon: 'home' as IconName,
    title: 'Welcome to SunPay ☀️',
    body: 'This is your home for the things you use most. Here is the quickest way to get comfortable.',
  },
  {
    icon: 'arrow-up' as IconName,
    title: 'Start with your balance',
    body: 'Use Add Money when you want to fund your SunPay wallet. Your balance and recent activity stay visible right here.',
  },
  {
    icon: 'phone' as IconName,
    title: 'Pay everyday services',
    body: 'Airtime, data, electricity and cable are grouped under Services so you always know where to start.',
  },
  {
    icon: 'lock' as IconName,
    title: 'Move money with care',
    body: 'Transfers and SunPay Secure are designed to keep important payment checks visible before money moves.',
  },
  {
    icon: 'freeze' as IconName,
    title: 'One thing to know',
    body: 'QR Pay is temporarily suspended while we finish the remaining safeguards. It will not charge or scan anything until SunPay formally re-enables it.',
  },
];
const QUICK = [
  { icon: 'arrow-up' as const, label: 'Add Money', route: '/topup' },
  { icon: 'transfer' as const, label: 'Transfer', route: '/transfer' },
  { icon: 'phone' as const, label: 'Airtime', route: '/services/airtime' },
  { icon: 'sim' as const, label: 'Data', route: '/services/data' },
];

function txDate(tx: any): string {
  const d = new Date(tx.created_at);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  const isYest = d.toDateString() === yest.toDateString();
  const time = d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true });
  if (isToday) return `Today, ${time}`;
  if (isYest) return `Yesterday, ${time}`;
  return d.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' }) + ', ' + time;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function OnboardingOverlay({ onDone, firstName }: { onDone: () => void; firstName?: string }) {
  const { colors } = useTheme();
  const [step, setStep] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, []);

  function next() {
    if (step < ONBOARDING_STEPS.length - 1) {
      Animated.sequence([
        Animated.timing(fadeAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 150, useNativeDriver: true }),
      ]).start(() => setStep(s => s + 1));
    } else {
      Animated.timing(fadeAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(onDone);
    }
  }

  const current = ONBOARDING_STEPS[step];
  const title = step === 0 && firstName ? `Welcome, ${firstName} ☀️` : current.title;

  return (
    <Modal visible transparent animationType="fade">
      <View style={ob.overlay}>
        <Animated.View style={[ob.card, { backgroundColor: colors.card, opacity: fadeAnim }]}>
          <View style={[ob.iconCircle, { backgroundColor: Colors.goldDim }]}>
            <Icon name={current.icon} size={32} color={Colors.gold} />
          </View>
          <Text style={[ob.title, { color: colors.text }]}>{title}</Text>
          <Text style={[ob.body, { color: colors.text2 }]}>{current.body}</Text>

          {/* Step dots */}
          <View style={ob.dots}>
            {ONBOARDING_STEPS.map((_, i) => (
              <View
                key={i}
                style={[ob.dot, { backgroundColor: i === step ? Colors.gold : colors.border }]}
              />
            ))}
          </View>

          <TouchableOpacity style={ob.btn} onPress={next} activeOpacity={0.85}>
            <Text style={ob.btnText}>
              {step < ONBOARDING_STEPS.length - 1 ? 'Next' : 'Get Started'}
            </Text>
          </TouchableOpacity>

          {step < ONBOARDING_STEPS.length - 1 && (
            <TouchableOpacity style={ob.skip} onPress={onDone} activeOpacity={0.7}>
              <Text style={[ob.skipText, { color: colors.text3 }]}>Skip</Text>
            </TouchableOpacity>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const ob = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { width: '100%', borderRadius: 28, padding: 32, alignItems: 'center' },
  iconCircle: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, letterSpacing: -0.3, textAlign: 'center', marginBottom: 10 },
  body: { fontFamily: Fonts.lexend.regular, fontSize: 15, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  dots: { flexDirection: 'row', gap: 7, marginBottom: 24 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  btn: { backgroundColor: Colors.gold, paddingVertical: 14, paddingHorizontal: 40, borderRadius: Radius.full, ...Shadow.gold },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  skip: { paddingVertical: 14 },
  skipText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
});

export default function DashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [hideBalance, setHideBalance] = useState(false);
  const [refreshing, setRefreshing]   = useState(false);
  const [receiptTx, setReceiptTx]     = useState<any>(null);

  const [balance, setBalance]         = useState<number | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileData, setProfileData] = useState<any>(null);
  const [suspended, setSuspended] = useState(false);
  const [recentTx, setRecentTx]       = useState<any[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [guideKey, setGuideKey] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);

  const headerAnim = useRef(new Animated.Value(0)).current;
  const cardAnim   = useRef(new Animated.Value(0)).current;
  const cardSlide  = useRef(new Animated.Value(30)).current;
  const rowAnim    = useRef(new Animated.Value(0)).current;
  const listAnim   = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(headerAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(cardAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(cardSlide, { toValue: 0, tension: 35, friction: 7, useNativeDriver: true }),
      ]),
      Animated.timing(rowAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(listAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();

    supabase.auth.getUser()
      .then(async ({ data: { user } }) => {
        if (!user) return;
        const key = `${ONBOARDING_KEY_PREFIX}:${user.id}`;
        setGuideKey(key);
        const done = await AsyncStorage.getItem(key);
        if (!done) setShowOnboarding(true);
      })
      .catch(() => {});
    security.isLocallySuspended().then(setSuspended).catch(() => setSuspended(false));
    AsyncStorage.getItem(HIDE_BALANCE_KEY).then(v => setHideBalance(v === '1')).catch(() => {});
  }, []);

  function toggleHideBalance() {
    hapticSelect();
    setHideBalance(h => {
      AsyncStorage.setItem(HIDE_BALANCE_KEY, h ? '0' : '1').catch(() => {});
      return !h;
    });
  }

  async function loadDashboard() {
    const [walletRes, profileRes, txRes] = await Promise.all([
      wallet.get(),
      profile.get(),
      transactions.list(0, 3),
    ]);
    setBalance(walletRes.data?.balance ?? 0);
    setProfileName(profileRes.data?.full_name ?? '');
    setProfileData(profileRes.data ?? null);
    setRecentTx(txRes.data ?? []);
  }

  async function onRefresh() {
    setRefreshing(true);
    try { await loadDashboard(); } catch (_) {}
    setRefreshing(false);
  }

  useEffect(() => {
    let walletSub: any;

    const load = async () => {
      setLoading(true);
      try { await loadDashboard(); } catch (_) {}
      setLoading(false);
    };

    load();

    supabase.auth.getUser()
      .then(({ data: { user } }) => {
        if (!user) return;
        walletSub = wallet.subscribe(user.id, (newBalance) => setBalance(newBalance));
      })
      .catch(() => {});

    return () => { walletSub?.unsubscribe(); };
  }, []);

  // Refresh when Home regains focus (e.g. after the top-up screen closes), so the
  // balance and recent activity don't depend on the realtime socket alone.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) { firstFocus.current = false; return; }
      loadDashboard().catch(() => {});
    }, [])
  );

  async function dismissOnboarding() {
    if (guideKey) await AsyncStorage.setItem(guideKey, 'done');
    setShowOnboarding(false);
  }

  const s = styles(colors);
  const [balWhole, balKobo] = balance !== null ? formatNaira(balance).split('.') : ['—', '00'];

  return (
    <View style={s.root}>
      <GlowOrb size={600} style={{ position: 'absolute', top: -150, left: -200, zIndex: 0 }} />

      {showOnboarding && <OnboardingOverlay onDone={dismissOnboarding} firstName={profileName.trim().split(/\s+/)[0]} />}

      <Animated.View style={[s.header, { opacity: headerAnim, paddingTop: insets.top + 12 }]}>
        <View>
          <Text style={s.greeting}>{greeting()}</Text>
          <View style={s.nameRow}><Text style={s.name}>{profileName || ' '}</Text>{profileData?.is_verified ? <VerifiedBadge compact showLabel={false} level="identity" /> : null}</View>
        </View>
        <TouchableOpacity style={s.notifBtn} activeOpacity={0.7} onPress={() => setShowNotifications(true)} accessibilityRole="button" accessibilityLabel="Notifications">
          <Icon name="bell" size={20} color={colors.text} />
        </TouchableOpacity>
      </Animated.View>

      <NotificationsPanel
        visible={showNotifications}
        onClose={() => setShowNotifications(false)}
        colors={colors}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} colors={[Colors.gold]} />}
      >
        {/* Balance + QR */}
        <Animated.View style={[s.balanceRow, { opacity: cardAnim, transform: [{ translateY: cardSlide }] }]}>
          <View style={[s.balanceCard, { backgroundColor: colors.card }]}>
            <View style={s.balLabelRow}>
              <Text style={s.balLabel}>Wallet balance</Text>
              <TouchableOpacity
                onPress={toggleHideBalance}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={hideBalance ? 'Show balance' : 'Hide balance'}
              >
                <Icon name={hideBalance ? 'eye-off' : 'eye'} size={16} color={colors.text2} />
              </TouchableOpacity>
            </View>
            {loading ? (
              <Skeleton width={150} height={30} radius={7} style={{ marginVertical: 5 }} />
            ) : hideBalance ? (
              <Text style={s.balAmount} accessibilityLabel="Balance hidden">
                <Text style={s.balCurrency}>₦</Text>••••••
              </Text>
            ) : (
              <Text style={s.balAmount} accessibilityLabel={`Balance ${balWhole}.${balKobo} naira`}>
                <Text style={s.balCurrency}>₦</Text>{balWhole}
                <Text style={s.balDecimal}>.{balKobo}</Text>
              </Text>
            )}
            <Text style={[s.balEquiv, { color: colors.text3 }]}>Held as SunCredits · 1 SC = ₦1</Text>
          </View>
          <TouchableOpacity
            style={[s.qrPanel, { backgroundColor: colors.bg3 }]}
            onPress={() => router.push('/qrpay')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="QR Pay, coming soon"
          >
            <Icon name="qr" size={26} color={colors.text3} />
            <Text style={[s.qrLabel, { color: colors.text3 }]}>QR Pay</Text>
            <View style={s.soonPill}><Text style={s.soonText}>SOON</Text></View>
          </TouchableOpacity>
        </Animated.View>

        {/* Top Up + Transfer */}
        <Animated.View style={[s.dualRow, { opacity: rowAnim }]}>
          <TouchableOpacity style={[s.pill, s.pillPrimary]} onPress={() => router.push('/topup')} activeOpacity={0.85}>
            <Icon name="arrow-up" size={16} color="#000" strokeWidth={2.2} />
            <Text style={s.pillTextPrimary}>Add Money</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.pill, s.pillSecondary, { borderColor: colors.border }]} onPress={() => router.push('/transfer')} activeOpacity={0.8}>
            <Icon name="transfer" size={16} color={colors.text} />
            <Text style={[s.pillTextSecondary, { color: colors.text }]}>Transfer</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Sun Autowash */}
        <Animated.View style={[{ opacity: rowAnim, marginHorizontal: 20, marginBottom: 24 }]}>
          <TouchableOpacity
            style={s.autowashCard}
            onPress={() => router.push('/autowash')}
            activeOpacity={0.9}
          >
            <View style={s.autowashIconWrap}>
              <Icon name="car" size={20} color={Colors.gold} />
            </View>
            <View style={s.autowashMid}>
              <Text style={[s.autowashName, { color: colors.text }]}>Sun Autowash</Text>
              <Text style={[s.autowashSub, { color: colors.text2 }]}>Clean your car. Pay with SunPay.</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.text3} strokeWidth={2.5} />
          </TouchableOpacity>
        </Animated.View>

        {/* Quick Actions */}
        <Text style={[s.sectionTitle, { color: colors.text }]}>What do you need?</Text>
        <Animated.View style={[s.quickGrid, { opacity: rowAnim }]}>
          {QUICK.map(q => (
            <TouchableOpacity
              key={q.label}
              style={[s.quickItem, { backgroundColor: colors.card }]}
              onPress={() => router.push(q.route as any)}
              activeOpacity={0.8}
            >
              <View style={[s.quickIconWrap, { backgroundColor: Colors.goldDim }]}>
                <Icon name={q.icon} size={18} color={Colors.gold} />
              </View>
              <Text style={[s.quickLabel, { color: colors.text }]}>{q.label}</Text>
            </TouchableOpacity>
          ))}
        </Animated.View>

        {/* Recent Activity */}
        <View style={s.sectionHeader}>
          <Text style={[s.sectionTitle, { color: colors.text }]}>Recent Activity</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/history')} activeOpacity={0.7}>
            <Text style={s.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>

        <Animated.View style={[s.txList, { opacity: listAnim }]}>
          {loading ? (
            <>
              <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
              <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
              <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
            </>
          ) : recentTx.length === 0 ? (
            <View style={s.emptyState}>
              <Icon name="history" size={32} color={colors.text3} />
              <Text style={[s.emptyText, { color: colors.text3 }]}>No transactions yet.</Text>
            </View>
          ) : (
            recentTx.map((tx: any) => {
              const { icon, color } = txIcon(tx);
              const { text: amtText, color: amtColor } = txAmount(tx, colors.text);
              return (
                <TouchableOpacity
                  key={tx.id}
                  style={[s.txItem, { backgroundColor: colors.card }]}
                  activeOpacity={0.8}
                  onPress={() => setReceiptTx(tx)}
                  accessibilityRole="button"
                  accessibilityLabel={`${txTitle(tx)}, ${amtText}, ${txDate(tx)}`}
                >
                  <View style={[s.txIcon, { backgroundColor: color + '18' }]}>
                    <Icon name={icon} size={18} color={color} />
                  </View>
                  <View style={s.txInfo}>
                    <Text style={[s.txName, { color: colors.text }]} numberOfLines={1}>{txTitle(tx)}</Text>
                    <Text style={[s.txDate, { color: colors.text3 }]}>{txDate(tx)}</Text>
                  </View>
                  <Text style={[s.txAmount, { color: amtColor }]}>{amtText}</Text>
                </TouchableOpacity>
              );
            })
          )}
        </Animated.View>
      </ScrollView>

      <ReceiptModal tx={receiptTx} visible={!!receiptTx} onClose={() => setReceiptTx(null)} colors={colors} />
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 22, paddingBottom: 12 },
  greeting: { fontFamily: Fonts.lexend.regular, fontSize: 13, color: colors.text2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: colors.text, letterSpacing: -0.4 },
  notifBtn: { position: 'relative', padding: 10, backgroundColor: colors.bg3, borderRadius: Radius.md },
  notifDot: { position: 'absolute', top: 8, right: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.gold },
  scroll: { paddingBottom: 20 },
  balanceRow: { flexDirection: 'row', gap: 12, marginHorizontal: 20, marginBottom: 14 },
  balanceCard: { flex: 1, borderRadius: 24, padding: 22, ...Shadow.card },
  balLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  balLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 13, color: colors.text2 },
  balAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: colors.text, letterSpacing: -1 },
  balCurrency: { fontSize: 22, color: Colors.gold },
  balDecimal: { fontSize: 18, color: colors.text3 },
  balEquiv: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 6 },
  qrPanel: { width: 78, borderRadius: 22, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: colors.border },
  qrLabel: { fontFamily: Fonts.lexend.bold, fontSize: 12, textAlign: 'center' },
  soonPill: { backgroundColor: Colors.goldDim, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  soonText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold, letterSpacing: 0.5 },
  dualRow: { flexDirection: 'row', gap: 10, marginHorizontal: 20, marginBottom: 24 },
  secureCard: { marginHorizontal: 20, marginBottom: 18, borderRadius: 21, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  secureIcon: { width: 37, height: 37, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  secureCopy: { flex: 1 },
  secureTitle: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  secureSub: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15, marginTop: 2 },
  autowashCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 20, padding: 16,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  autowashIconWrap: {
    width: 42, height: 42, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.goldDim,
  },
  autowashMid:  { flex: 1 },
  autowashName: { fontFamily: Fonts.lexend.bold, fontSize: 15, marginBottom: 2 },
  autowashSub:  { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: Radius.full },
  pillPrimary: { backgroundColor: Colors.gold, ...Shadow.gold },
  pillSecondary: { backgroundColor: 'transparent', borderWidth: 1 },
  pillTextPrimary: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
  pillTextSecondary: { fontFamily: Fonts.lexend.bold, fontSize: 15 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 22, marginBottom: 12 },
  sectionTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, letterSpacing: -0.2, paddingHorizontal: 22, marginBottom: 12 },
  seeAll: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: Colors.gold },
  quickGrid: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginBottom: 28 },
  quickItem: { flex: 1, paddingVertical: 14, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border },
  quickIconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, textAlign: 'center' },
  txList: { paddingHorizontal: 20, gap: 10 },
  txItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 20 },
  txIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1 },
  txName: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  txDate: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 3 },
  txAmount: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  emptyState: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  emptyText: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center' },
});
