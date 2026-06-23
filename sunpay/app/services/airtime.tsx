/**
 * app/services/airtime.tsx
 * Dedicated airtime purchase screen.
 * — Phone number input with live prefix-based network auto-detection
 * — Detected network shown as an animated badge (no manual selection needed)
 * — Quick-preset amount cards: ₦50 ₦100 ₦200 ₦500 ₦1000 ₦2000
 * — Saved recent numbers for one-tap repeat
 * — Spring screen entry + stagger preset cards
 */
import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import {
  detectNetwork, callVtpass, Feedback,
  AIRTIME_SID, NETWORK_COLORS, FAVOURITES_KEY, MAX_FAVOURITES,
  type NetworkKey,
} from './_shared';

const PRESETS = [50, 100, 200, 500, 1000, 2000];

export default function AirtimeScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [phone, setPhone]       = useState('');
  const [amount, setAmount]     = useState('');
  const [network, setNetwork]   = useState<NetworkKey | null>(null);
  const [balance, setBalance]   = useState<number | null>(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');
  const [saved, setSaved]       = useState<string[]>([]);

  // ── Animations ──────────────────────────────────────────────────────────────
  const screenSlide  = useRef(new Animated.Value(32)).current;
  const screenOpacity = useRef(new Animated.Value(0)).current;
  const networkScale = useRef(new Animated.Value(0.8)).current;
  const networkOpacity = useRef(new Animated.Value(0)).current;
  const presetAnims = useRef(PRESETS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    // Screen entry — spring slide up
    Animated.parallel([
      Animated.spring(screenSlide,   { toValue: 0, tension: 50, friction: 9, useNativeDriver: true }),
      Animated.timing(screenOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();

    // Stagger preset cards in
    Animated.stagger(45, presetAnims.map(a =>
      Animated.spring(a, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true })
    )).start();

    // Load data
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
    AsyncStorage.getItem(FAVOURITES_KEY)
      .then(raw => setSaved(raw ? JSON.parse(raw) : []))
      .catch(() => {});
  }, []);

  // ── Network detection on phone change ───────────────────────────────────────
  useEffect(() => {
    const detected = detectNetwork(phone);
    if (detected !== network) {
      setNetwork(detected);
      if (detected) {
        Animated.parallel([
          Animated.spring(networkScale,   { toValue: 1, tension: 80, friction: 6, useNativeDriver: true }),
          Animated.timing(networkOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start();
      } else {
        networkScale.setValue(0.8);
        networkOpacity.setValue(0);
      }
    }
  }, [phone]);

  // ── Helpers ─────────────────────────────────────────────────────────────────
  async function saveNumber(num: string) {
    if (!num.trim() || saved.includes(num)) return;
    const next = [num, ...saved].slice(0, MAX_FAVOURITES);
    setSaved(next);
    await AsyncStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  }

  async function removeNumber(num: string) {
    const next = saved.filter(n => n !== num);
    setSaved(next);
    await AsyncStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  }

  // ── Submit ───────────────────────────────────────────────────────────────────
  async function handleBuy() {
    setError(''); setSuccess('');
    const ph  = phone.trim().replace(/\s/g, '');
    const amt = parseInt(amount.replace(/[^0-9]/g, ''), 10);

    if (!network)              { setError('Could not detect network — check the number.'); return; }
    if (ph.length !== 11)      { setError('Phone number must be exactly 11 digits.'); return; }
    if (!amt || amt < 50)      { setError('Minimum airtime amount is ₦50.'); return; }
    if (balance !== null && balance < amt) {
      setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return;
    }

    setLoading(true);
    logger.transaction('Airtime purchase initiated', { network, phone: ph, amount: amt });
    try {
      const result = await callVtpass({ service_id: AIRTIME_SID[network], phone: ph, amount: amt });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg.toLowerCase().includes('balance') || msg.toLowerCase().includes('insufficient')
          ? "You don't have enough SunCoins for this."
          : msg || 'Something went wrong. Please try again.');
        logger.error('Airtime purchase failed', msg);
      } else {
        const ref = String(result?.reference ?? result?.data?.reference ?? '');
        setSuccess(`${network} airtime sent!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Airtime purchase successful', { ref });
        const prevPhone = ph;
        setPhone(''); setAmount('');
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);
        if (!saved.includes(prevPhone) && saved.length < MAX_FAVOURITES) {
          Alert.alert('Save number?', `Save ${prevPhone} for quick access?`, [
            { text: 'Skip', style: 'cancel' },
            { text: 'Save', onPress: () => saveNumber(prevPhone) },
          ]);
        }
      }
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setLoading(false);
  }

  const s = styles(colors);
  const networkColor = network ? NETWORK_COLORS[network] : Colors.gold;
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Animated.View style={[{ flex: 1 }, { opacity: screenOpacity, transform: [{ translateY: screenSlide }] }]}>

        {/* ── Header ── */}
        <View style={s.header}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2.5} />
          </TouchableOpacity>
          <Text style={[s.title, { color: colors.text }]}>Airtime</Text>
          <View style={s.balPill}>
            <Text style={s.balPillText}>{balDisplay} SC</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* ── Phone input ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>PHONE NUMBER</Text>
            <View style={[s.inputRow, { backgroundColor: colors.bg3 }]}>
              <TextInput
                style={[s.input, { color: colors.text }]}
                value={phone}
                onChangeText={setPhone}
                placeholder="08012345678"
                placeholderTextColor={colors.text3}
                keyboardType="phone-pad"
                maxLength={11}
              />
              {/* Live network badge */}
              {network && (
                <Animated.View
                  style={[
                    s.networkBadge,
                    { backgroundColor: networkColor + '22', borderColor: networkColor + '50' },
                    { opacity: networkOpacity, transform: [{ scale: networkScale }] },
                  ]}
                >
                  <Text style={[s.networkBadgeText, { color: networkColor }]}>{network}</Text>
                </Animated.View>
              )}
            </View>
          </View>

          {/* ── Saved numbers ── */}
          {saved.length > 0 && (
            <View style={s.savedWrap}>
              <Text style={[s.savedLabel, { color: colors.text3 }]}>RECENT</Text>
              <View style={s.savedRow}>
                {saved.map(num => (
                  <TouchableOpacity
                    key={num}
                    style={[s.savedChip, { backgroundColor: colors.bg3 }]}
                    onPress={() => setPhone(num)}
                    onLongPress={() => Alert.alert('Remove', `Remove ${num}?`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => removeNumber(num) },
                    ])}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.savedChipText, { color: colors.text2 }]}>{num}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* ── Amount presets ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>AMOUNT</Text>
            <View style={s.presetGrid}>
              {PRESETS.map((preset, i) => {
                const selected = amount === String(preset);
                return (
                  <Animated.View
                    key={preset}
                    style={{ opacity: presetAnims[i], transform: [{ scale: presetAnims[i] }] }}
                  >
                    <TouchableOpacity
                      style={[
                        s.presetCard,
                        { backgroundColor: selected ? Colors.goldDim : colors.card },
                        selected && { borderColor: Colors.gold, borderWidth: 1 },
                      ]}
                      onPress={() => setAmount(String(preset))}
                      activeOpacity={0.75}
                    >
                      <Text style={[s.presetAmount, { color: selected ? Colors.gold : colors.text }]}>
                        ₦{preset.toLocaleString()}
                      </Text>
                    </TouchableOpacity>
                  </Animated.View>
                );
              })}
            </View>

            {/* Custom amount input */}
            <TextInput
              style={[s.input, s.customInput, { backgroundColor: colors.bg3, color: colors.text }]}
              value={amount}
              onChangeText={setAmount}
              placeholder="Or type a custom amount"
              placeholderTextColor={colors.text3}
              keyboardType="numeric"
            />
          </View>

          <Feedback error={error} success={success} />

          <TouchableOpacity
            style={[s.btn, !network && { opacity: 0.5 }, loading && { opacity: 0.7 }]}
            onPress={handleBuy}
            disabled={loading || !network}
            activeOpacity={0.85}
          >
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnText}>
                  {network ? `Send ${network} Airtime` : 'Enter phone number'}
                </Text>
            }
          </TouchableOpacity>

        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root:   { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 56, paddingBottom: 18, gap: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center',
  },
  title:   { fontFamily: Fonts.lexend.extraBold, fontSize: 22, flex: 1, letterSpacing: -0.5 },
  balPill: {
    backgroundColor: Colors.goldDim, borderRadius: Radius.full,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  balPillText: { fontFamily: Fonts.lexend.bold, fontSize: 11, color: Colors.gold },

  scroll: { paddingHorizontal: 20, paddingBottom: 48 },

  fieldWrap: { marginBottom: 22 },
  label:     { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },

  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: Radius.md, paddingRight: 12, overflow: 'hidden',
  },
  input: {
    flex: 1, paddingHorizontal: 16, paddingVertical: 16,
    fontFamily: Fonts.lexend.regular, fontSize: 15,
  },
  customInput: {
    borderRadius: Radius.md, marginTop: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    fontFamily: Fonts.lexend.regular, fontSize: 14, flex: 0,
  },

  networkBadge: {
    borderRadius: Radius.full, borderWidth: 1,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  networkBadgeText: { fontFamily: Fonts.lexend.extraBold, fontSize: 10, letterSpacing: 0.5 },

  savedWrap:     { marginBottom: 20 },
  savedLabel:    { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },
  savedRow:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  savedChip:     { paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.full },
  savedChipText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },

  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  presetCard: {
    width: '30.5%', paddingVertical: 16,
    borderRadius: 16, alignItems: 'center', justifyContent: 'center',
  },
  presetAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 14 },

  btn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full,
    paddingVertical: 18, alignItems: 'center',
    marginTop: 8, ...Shadow.gold,
  },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
});
