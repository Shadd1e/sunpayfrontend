/**
 * app/services/electricity.tsx
 * Dedicated electricity bill payment screen.
 * — DISCO selection as compact 2-col cards (not a dropdown)
 * — Prepaid / Postpaid toggle
 * — Meter number, amount, token delivery phone
 * — Quick amount presets: ₦1k ₦2k ₦5k ₦10k ₦20k
 * — Spring screen entry
 */
import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import { callVtpass, DISCOS, Feedback } from './_shared';

const PRESETS = [1000, 2000, 5000, 10000, 20000];

export default function ElectricityScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [disco, setDisco]       = useState(DISCOS[0]);
  const [type, setType]         = useState<'prepaid' | 'postpaid'>('prepaid');
  const [meter, setMeter]       = useState('');
  const [amount, setAmount]     = useState('');
  const [phone, setPhone]       = useState('');
  const [balance, setBalance]   = useState<number | null>(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');

  // ── Animations ──────────────────────────────────────────────────────────────
  const screenSlide   = useRef(new Animated.Value(32)).current;
  const screenOpacity = useRef(new Animated.Value(0)).current;
  const presetAnims   = useRef(PRESETS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(screenSlide,   { toValue: 0, tension: 50, friction: 9, useNativeDriver: true }),
      Animated.timing(screenOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
    Animated.stagger(40, presetAnims.map(a =>
      Animated.spring(a, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true })
    )).start();
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }, []);

  // ── Submit ───────────────────────────────────────────────────────────────────
  async function handlePay() {
    setError(''); setSuccess('');
    const m   = meter.trim();
    const ph  = phone.trim().replace(/\s/g, '');
    const amt = parseInt(amount.replace(/[^0-9]/g, ''), 10);

    if (m.length < 10)  { setError('Enter a valid meter number (minimum 10 digits).'); return; }
    if (!amt || amt < 1000) { setError('Minimum electricity purchase is ₦1,000.'); return; }
    if (ph.length !== 11)  { setError('Enter a valid 11-digit phone for token delivery.'); return; }
    if (balance !== null && balance < amt) {
      setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return;
    }

    setLoading(true);
    logger.transaction('Electricity purchase initiated', { disco: disco.id, meter: m, amount: amt, type });
    try {
      const result = await callVtpass({
        service_id: disco.id, phone: ph, amount: amt,
        billersCode: m, variation_code: type,
      });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg || 'Purchase failed. Please try again.');
        logger.error('Electricity purchase failed', msg);
      } else {
        const ref = String(result?.reference ?? '');
        setSuccess(`Token sent to ${ph}!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Electricity purchase successful', { ref });
        setMeter(''); setAmount(''); setPhone('');
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setLoading(false);
  }

  const s = styles(colors);
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Animated.View style={[{ flex: 1 }, { opacity: screenOpacity, transform: [{ translateY: screenSlide }] }]}>

        {/* ── Header ── */}
        <View style={s.header}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2.5} />
          </TouchableOpacity>
          <Text style={[s.title, { color: colors.text }]}>Electricity</Text>
          <View style={s.balPill}>
            <Text style={s.balPillText}>{balDisplay} SC</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* ── Prepaid / Postpaid toggle ── */}
          <View style={[s.toggle, { backgroundColor: colors.bg3 }]}>
            {(['prepaid', 'postpaid'] as const).map(t => (
              <TouchableOpacity
                key={t}
                style={[s.toggleBtn, type === t && s.toggleBtnActive]}
                onPress={() => setType(t)}
                activeOpacity={0.8}
              >
                <Text style={[s.toggleBtnText, { color: type === t ? '#000' : colors.text2 }]}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* ── DISCO cards ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>SELECT DISCO</Text>
            <View style={s.discoGrid}>
              {DISCOS.map(d => {
                const active = disco.id === d.id;
                return (
                  <TouchableOpacity
                    key={d.id}
                    style={[
                      s.discoCard,
                      { backgroundColor: active ? Colors.goldDim : colors.card },
                      active && { borderColor: Colors.gold, borderWidth: 1.5 },
                    ]}
                    onPress={() => setDisco(d)}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.discoLabel, { color: active ? Colors.gold : colors.text }]}>{d.label}</Text>
                    <Text style={[s.discoSub, { color: active ? Colors.gold + 'AA' : colors.text3 }]}>{d.sub}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* ── Meter number ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>METER NUMBER</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, color: colors.text }]}
              value={meter}
              onChangeText={setMeter}
              placeholder="01234567890"
              placeholderTextColor={colors.text3}
              keyboardType="numeric"
            />
          </View>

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
                      <Text style={[s.presetText, { color: selected ? Colors.gold : colors.text }]}>
                        ₦{preset >= 1000 ? `${preset / 1000}k` : preset}
                      </Text>
                    </TouchableOpacity>
                  </Animated.View>
                );
              })}
            </View>
            <TextInput
              style={[s.input, s.customInput, { backgroundColor: colors.bg3, color: colors.text }]}
              value={amount}
              onChangeText={setAmount}
              placeholder="Or type a custom amount"
              placeholderTextColor={colors.text3}
              keyboardType="numeric"
            />
          </View>

          {/* ── Phone for token delivery ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>PHONE (TOKEN DELIVERY)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, color: colors.text }]}
              value={phone}
              onChangeText={setPhone}
              placeholder="08012345678"
              placeholderTextColor={colors.text3}
              keyboardType="phone-pad"
              maxLength={11}
            />
          </View>

          <Text style={[s.balNote, { color: colors.text3 }]}>
            Balance: <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{balDisplay} SC</Text>
          </Text>

          <Feedback error={error} success={success} />

          <TouchableOpacity
            style={[s.btn, loading && { opacity: 0.7 }]}
            onPress={handlePay}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnText}>Pay {disco.label}</Text>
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

  scroll:    { paddingHorizontal: 20, paddingBottom: 48 },
  fieldWrap: { marginBottom: 22 },
  label:     { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },

  toggle: { flexDirection: 'row', borderRadius: 14, padding: 4, marginBottom: 24 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
  toggleBtnActive: { backgroundColor: Colors.gold },
  toggleBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },

  discoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  discoCard: { width: '48%', padding: 14, borderRadius: 16, minHeight: 58 },
  discoLabel: { fontFamily: Fonts.lexend.extraBold, fontSize: 13 },
  discoSub:   { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 3 },

  input: {
    borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 16,
    fontFamily: Fonts.lexend.regular, fontSize: 14,
  },
  customInput: { marginTop: 12 },

  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 0 },
  presetCard: { width: '18%', paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  presetText: { fontFamily: Fonts.lexend.extraBold, fontSize: 12 },

  balNote: { fontFamily: Fonts.lexend.semiBold, fontSize: 11.5, marginBottom: 14 },

  btn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full,
    paddingVertical: 18, alignItems: 'center', ...Shadow.gold,
  },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
});
