import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';
import Skeleton, { SkeletonRow } from '../../components/Skeleton';
import { wallet, profile, transactions, supabase } from '../../lib/api';
import GlowOrb from '../../components/GlowOrb';

const ONBOARDING_KEY = 'sunpay_onboarding_done';

const ONBOARDING_STEPS = [
  {
    icon: 'home' as IconName,
    title: 'Welcome to SunPay',
    body: 'Your digital wallet for SunCoins — accepted at all Sun Jade Nigeria Limited locations.',
  },
  {
    icon: 'arrow-up' as IconName,
    title: 'Top Up Your Balance',
    body: 'Add SunCoins instantly using your card, bank transfer, or USSD. Tap "Top Up" to get started.',
  },
  {
    icon: 'nfc' as IconName,
    title: 'Pay with NFC',
    body: 'Link your NFC card and tap to pay for car wash and other services in seconds.',
  },
  {
    icon: 'qr' as IconName,
    title: 'Scan & Pay via QR',
    body: 'Scan any Sun Jade outlet QR code to pay with SunCoins instantly. No cash needed.',
  },
];

const QUICK = [
  { icon: 'phone'   as const, label: 'Airtime',     route: '/services/airtime'      },
  { icon: 'bulb'    as const, label: 'Electricity', route: '/services/electricity'  },
  { icon: 'nfc'     as const, label: 'NFC Card',    route: '/(tabs)/card'           },
  { icon: 'sim'     as const, label: 'Data',        route: '/services/data'         },
];

function txIcon(type: string): { icon: IconName; color: string } {
  switch (type) {
    case 'nfc_tap':      return { icon: 'nfc',        color: Colors.red   };
    case 'topup':        return { icon: 'arrow-down',  color: Colors.green };
    case 'transfer_out': return { icon: 'arrow-up',    color: Colors.red   };
    case 'transfer_in':  return { icon: 'arrow-down',  color: Colors.green };
    case 'airtime':      return { icon: 'phone',        color: Colors.red   };
    case 'electricity':  return { icon: 'bulb',         color: Colors.red   };
    case 'cable_tv':     return { icon: 'tv',           color: Colors.red   };
    case 'data':         return { icon: 'sim',          color: Colors.red   };
    default:             return { icon: 'transfer',      color: Colors.gold  };
  }
}

function txAmount(tx: any): { text: string; color: string } {
  const amt = Math.abs(tx.amount ?? 0);
  const isCredit = tx.type === 'topup' || tx.type === 'transfer_in';
  return isCredit
    ? { text: `+${amt.toLocaleString()} SC`, color: Colors.green }
    : { text: `-₦${amt.toLocaleString()}`,   color: Colors.red   };
}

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
  if (h < 12) return 'Good morning 👋';
  if (h < 17) return 'Good afternoon 👋';
  return 'Good evening 👋';
}

function OnboardingOverlay({ onDone }: { onDone: () => void }) {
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

  return (
    <Modal visible transparent animationType="fade">
      <View style={ob.overlay}>
        <Animated.View style={[ob.card, { backgroundColor: colors.card, opacity: fadeAnim }]}>
          <View style={[ob.iconCircle, { backgroundColor: Colors.goldDim }]}>
            <Icon name={current.icon} size={32} color={Colors.gold} />
          </View>
          <Text style={[ob.title, { color: colors.text }]}>{current.title}</Text>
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
  body: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 24 },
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

  const [balance, setBalance]         = useState<number | null>(null);
  const [profileName, setProfileName] = useState('');
  const [recentTx, setRecentTx]       = useState<any[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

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

    AsyncStorage.getItem(ONBOARDING_KEY).then(val => {
      if (!val) setShowOnboarding(true);
    });
  }, []);

  useEffect(() => {
    let walletSub: any;

    const load = async () => {
      setLoading(true);
      try {
        const [walletRes, profileRes, txRes] = await Promise.all([
          wallet.get(),
          profile.get(),
          transactions.list(0, 3),
        ]);
        setBalance(walletRes.data?.balance ?? 0);
        setProfileName(profileRes.data?.full_name ?? '');
        setRecentTx(txRes.data ?? []);
      } catch (_) {}
      setLoading(false);
    };

    load();

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      walletSub = wallet.subscribe(user.id, (newBalance) => setBalance(newBalance));
    });

    return () => { walletSub?.unsubscribe(); };
  }, []);

  async function dismissOnboarding() {
    await AsyncStorage.setItem(ONBOARDING_KEY, 'done');
    setShowOnboarding(false);
  }

  const s = styles(colors);
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <View style={s.root}>
      <GlowOrb size={600} style={{ position: 'absolute', top: -150, left: -200, zIndex: 0 }} />

      {showOnboarding && <OnboardingOverlay onDone={dismissOnboarding} />}

      <Animated.View style={[s.header, { opacity: headerAnim }]}>
        <View>
          <Text style={s.greeting}>{greeting()}</Text>
          <Text style={s.name}>{profileName || ' '}</Text>
        </View>
        <TouchableOpacity style={s.notifBtn} activeOpacity={0.7}>
          <Icon name="bell" size={20} color={colors.text} />
        </TouchableOpacity>
      </Animated.View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        {/* Balance + QR */}
        <Animated.View style={[s.balanceRow, { opacity: cardAnim, transform: [{ translateY: cardSlide }] }]}>
          <View style={[s.balanceCard, { backgroundColor: colors.card }]}>
            <Text style={s.balLabel}>Sun Balance</Text>
            {loading ? (
              <Skeleton width={130} height={26} radius={7} style={{ marginVertical: 5 }} />
            ) : (
              <Text style={s.balAmount}>
                <Text style={s.balCurrency}>₦</Text>{balDisplay}
                <Text style={s.balDecimal}>.00</Text>
              </Text>
            )}
            <Text style={[s.balEquiv, { color: colors.text2 }]}>≈ {balDisplay} SunCoins · ₦1 = 1 SC</Text>
          </View>
          <TouchableOpacity style={[s.qrPanel, { backgroundColor: colors.bg3 }]} onPress={() => router.push('/qrpay')} activeOpacity={0.8}>
            <Icon name="qr" size={28} color={Colors.gold} />
            <Text style={s.qrLabel}>QR{'\n'}Pay</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Top Up + Transfer */}
        <Animated.View style={[s.dualRow, { opacity: rowAnim }]}>
          <TouchableOpacity style={[s.pill, s.pillPrimary]} onPress={() => router.push('/topup')} activeOpacity={0.85}>
            <Icon name="arrow-up" size={16} color="#000" strokeWidth={2.2} />
            <Text style={s.pillTextPrimary}>Top Up</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.pill, s.pillSecondary, { borderColor: colors.border }]} onPress={() => router.push('/transfer')} activeOpacity={0.8}>
            <Icon name="transfer" size={16} color={colors.text} />
            <Text style={[s.pillTextSecondary, { color: colors.text }]}>Transfer SC</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Quick Actions */}
        <Text style={[s.sectionTitle, { color: colors.text }]}>Quick Actions</Text>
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
              const { icon, color } = txIcon(tx.type);
              const { text: amtText, color: amtColor } = txAmount(tx);
              return (
                <TouchableOpacity
                  key={tx.id}
                  style={[s.txItem, { backgroundColor: colors.card }]}
                  activeOpacity={0.8}
                >
                  <View style={[s.txIcon, { backgroundColor: color + '18' }]}>
                    <Icon name={icon} size={18} color={color} />
                  </View>
                  <View style={s.txInfo}>
                    <Text style={[s.txName, { color: colors.text }]}>{tx.description || tx.type}</Text>
                    <Text style={[s.txDate, { color: colors.text3 }]}>{txDate(tx)}</Text>
                  </View>
                  <Text style={[s.txAmount, { color: amtColor }]}>{amtText}</Text>
                </TouchableOpacity>
              );
            })
          )}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 22, paddingTop: 56, paddingBottom: 12 },
  greeting: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text2 },
  name: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, color: colors.text, letterSpacing: -0.3 },
  notifBtn: { position: 'relative', padding: 8, backgroundColor: colors.bg3, borderRadius: Radius.sm },
  notifDot: { position: 'absolute', top: 8, right: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.gold },
  scroll: { paddingBottom: 20 },
  balanceRow: { flexDirection: 'row', gap: 12, marginHorizontal: 20, marginBottom: 14 },
  balanceCard: { flex: 1, borderRadius: 22, padding: 24, ...Shadow.gold },
  balLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 11, color: Colors.gold, letterSpacing: 0.5, marginBottom: 6 },
  balAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 28, color: colors.text, letterSpacing: -1 },
  balCurrency: { fontSize: 18, color: Colors.gold },
  balDecimal: { fontSize: 16, color: colors.text2 },
  balEquiv: { fontFamily: Fonts.lexend.regular, fontSize: 10, marginTop: 6 },
  qrPanel: { width: 70, borderRadius: 22, alignItems: 'center', justifyContent: 'center', gap: 6 },
  qrLabel: { fontFamily: Fonts.lexend.bold, fontSize: 9, color: Colors.gold, textAlign: 'center', letterSpacing: 0.5 },
  dualRow: { flexDirection: 'row', gap: 10, marginHorizontal: 20, marginBottom: 24 },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: Radius.full },
  pillPrimary: { backgroundColor: Colors.gold, ...Shadow.gold },
  pillSecondary: { backgroundColor: 'transparent', borderWidth: 1 },
  pillTextPrimary: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  pillTextSecondary: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 22, marginBottom: 12 },
  sectionTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, letterSpacing: -0.1, paddingHorizontal: 22, marginBottom: 12 },
  seeAll: { fontFamily: Fonts.lexend.bold, fontSize: 11, color: Colors.gold },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 20, marginBottom: 28 },
  quickItem: { width: '22%', aspectRatio: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 6 },
  quickIconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 9, textAlign: 'center' },
  txList: { paddingHorizontal: 20, gap: 10 },
  txItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 20 },
  txIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1 },
  txName: { fontFamily: Fonts.lexend.bold, fontSize: 12.5 },
  txDate: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 2 },
  txAmount: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  emptyState: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  emptyText: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center' },
});
