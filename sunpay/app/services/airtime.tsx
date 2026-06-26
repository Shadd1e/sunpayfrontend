/**
 * app/services/airtime.tsx
 * Opay-style airtime screen:
 * — Phone input at top with live inline network badge (auto-detect from prefix)
 * — Tap badge to manually override network via inline picker
 * — 3-col amount grid that shifts to the detected network's brand colour
 * — Buy button takes the network brand colour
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
  AIRTIME_SID, NETWORK_BRAND, NETWORKS,
  FAVOURITES_KEY, MAX_FAVOURITES,
  type NetworkKey,
} from './_shared';

const PRESETS = [100, 200, 500, 1000, 2000, 5000];

export default function AirtimeScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [phone, setPhone]             = useState('');
  const [network, setNetwork]         = useState<NetworkKey | null>(null);
  const [manualNet, setManualNet]     = useState<NetworkKey | null>(null);
  const [showPicker, setShowPicker]   = useState(false);
  const [selectedAmt, setSelectedAmt] = useState<number | null>(null);
  const [customAmt, setCustomAmt]     = useState('');
  const [balance, setBalance]         = useState<number | null>(null);
  const [saved, setSaved]             = useState<string[]>([]);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState('');
  const [success, setSuccess]         = useState('');

  // Screen entrance
  const slideAnim   = useRef(new Animated.Value(30)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  // Network badge pop-in
  const badgeScale  = useRef(new Animated.Value(0.7)).current;
  const badgeOpacity = useRef(new Animated.Value(0)).current;
  // Amount card stagger
  const cardAnims   = useRef(PRESETS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim,   { toValue: 0, tension: 52, friction: 9, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 1, duration: 280, useNativeDriver: true }),
    ]).start();
    Animated.stagger(40, cardAnims.map(a =>
      Animated.spring(a, { toValue: 1, tension: 65, friction: 8, useNativeDriver: true })
    )).start();
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
    AsyncStorage.getItem(FAVOURITES_KEY).then(raw => setSaved(raw ? JSON.parse(raw) : [])).catch(() => {});
  }, []);

  // Auto-detect network from phone prefix
  useEffect(() => {
    const detected = detectNetwork(phone);
    if (detected !== network) {
      setNetwork(detected);
      if (detected) {
        badgeScale.setValue(0.7); badgeOpacity.setValue(0);
        Animated.parallel([
          Animated.spring(badgeScale,   { toValue: 1, tension: 80, friction: 6, useNativeDriver: true }),
          Animated.timing(badgeOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start();
        if (manualNet) setManualNet(null); // clear manual override when number changes
      }
    }
  }, [phone]);

  const activeNet = manualNet ?? network;
  const brand     = activeNet ? NETWORK_BRAND[activeNet] : null;
  const finalAmt  = customAmt ? parseInt(customAmt.replace(/[^0-9]/g,''), 10) : (selectedAmt ?? NaN);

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

  async function handleBuy() {
    setError(''); setSuccess('');
    const ph  = phone.trim().replace(/\s/g, '');
    const amt = finalAmt;
    if (!activeNet)                               { setError('Network not detected — check the number or select manually.'); return; }
    if (ph.length !== 11)                         { setError('Phone number must be exactly 11 digits.'); return; }
    if (!amt || isNaN(amt) || amt < 50)           { setError('Minimum recharge is ₦50.'); return; }
    if (balance !== null && balance < amt)        { setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return; }
    setLoading(true);
    logger.transaction('Airtime initiated', { network: activeNet, phone: ph, amount: amt });
    try {
      const result = await callVtpass({ service_id: AIRTIME_SID[activeNet], phone: ph, amount: amt });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg.toLowerCase().includes('balance') ? "You don't have enough SunCoins." : msg || 'Something went wrong.');
        logger.error('Airtime failed', msg);
      } else {
        const ref = String(result?.reference ?? result?.data?.reference ?? '');
        setSuccess(`₦${amt.toLocaleString()} ${activeNet} airtime sent!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Airtime success', { ref });
        const prevPhone = ph;
        setPhone(''); setSelectedAmt(null); setCustomAmt(''); setManualNet(null);
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);
        if (!saved.includes(prevPhone) && saved.length < MAX_FAVOURITES) {
          Alert.alert('Save number?', `Save ${prevPhone} for quick access?`, [
            { text: 'Skip', style: 'cancel' },
            { text: 'Save', onPress: () => saveNumber(prevPhone) },
          ]);
        }
      }
    } catch { setError('Something went wrong. Please try again.'); }
    setLoading(false);
  }

  const s = styles(colors);
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Animated.View style={[{ flex: 1 }, { opacity: opacityAnim, transform: [{ translateY: slideAnim }] }]}>

        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2.5} />
          </TouchableOpacity>
          <Text style={[s.title, { color: colors.text }]}>Airtime</Text>
          <View style={[s.balPill, { backgroundColor: Colors.goldDim }]}>
            <Text style={[s.balPillText, { color: Colors.gold }]}>{balDisplay} SC</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          {/* Saved numbers */}
          {saved.length > 0 && (
            <View style={s.savedSection}>
              <Text style={[s.sectionLabel, { color: colors.text3 }]}>RECENT</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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
              </ScrollView>
            </View>
          )}

          {/* Phone input with inline network badge */}
          <Text style={[s.sectionLabel, { color: colors.text3 }]}>PHONE NUMBER</Text>
          <View style={[s.inputRow, { backgroundColor: colors.bg3 }]}>
            {/* Tappable network badge */}
            <TouchableOpacity
              style={[s.netBadgeBtn, { borderRightColor: colors.bg4 }]}
              onPress={() => setShowPicker(v => !v)}
              activeOpacity={0.7}
            >
              {activeNet ? (
                <Animated.View style={[s.netBadgeInner, { opacity: badgeOpacity, transform: [{ scale: badgeScale }] }]}>
                  <View style={[s.netDot, { backgroundColor: brand!.color }]} />
                  <Text style={[s.netBadgeText, { color: brand!.color }]}>{activeNet}</Text>
                </Animated.View>
              ) : (
                <View style={s.netBadgeInner}>
                  <View style={[s.netDot, { backgroundColor: colors.text3 }]} />
                  <Text style={[s.netBadgeText, { color: colors.text3 }]}>—</Text>
                </View>
              )}
              <Icon name="chevron-down" size={12} color={colors.text3} />
            </TouchableOpacity>
            <TextInput
              style={[s.phoneInput, { color: colors.text }]}
              value={phone}
              onChangeText={t => { setPhone(t); setError(''); setSuccess(''); }}
              placeholder="08012345678"
              placeholderTextColor={colors.text3}
              keyboardType="phone-pad"
              maxLength={11}
            />
          </View>

          {/* Inline network picker */}
          {showPicker && (
            <View style={[s.pickerCard, { backgroundColor: colors.card }]}>
              {NETWORKS.map(net => {
                const b = NETWORK_BRAND[net];
                const isActive = activeNet === net;
                return (
                  <TouchableOpacity
                    key={net}
                    style={[s.pickerRow, isActive && { backgroundColor: b.dim + '88' }]}
                    onPress={() => { setManualNet(net); setShowPicker(false); }}
                    activeOpacity={0.75}
                  >
                    <View style={[s.netDot, { backgroundColor: b.color, width: 10, height: 10, borderRadius: 5 }]} />
                    <Text style={[s.pickerRowText, { color: isActive ? b.color : colors.text }]}>{net}</Text>
                    {isActive && <Icon name="check" size={14} color={b.color} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Amount grid */}
          <Text style={[s.sectionLabel, { color: colors.text3, marginTop: 20 }]}>SELECT AMOUNT</Text>
          <View style={s.amtGrid}>
            {PRESETS.map((preset, i) => {
              const sel = !customAmt && selectedAmt === preset;
              return (
                <Animated.View
                  key={preset}
                  style={{ width: '31%', opacity: cardAnims[i], transform: [{ scale: cardAnims[i] }] }}
                >
                  <TouchableOpacity
                    style={[
                      s.amtCard,
                      { backgroundColor: sel ? (brand?.dim ?? colors.bg3) : colors.bg3 },
                      sel && brand && { borderColor: brand.color, borderWidth: 1.5 },
                    ]}
                    onPress={() => { setSelectedAmt(preset); setCustomAmt(''); setError(''); setSuccess(''); }}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.amtText, { color: sel ? (brand?.color ?? Colors.gold) : colors.text }]}>
                      ₦{preset.toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                </Animated.View>
              );
            })}
          </View>

          {/* Custom amount */}
          <TextInput
            style={[s.customInput, { backgroundColor: colors.bg3, color: colors.text }]}
            value={customAmt}
            onChangeText={t => { setCustomAmt(t); setSelectedAmt(null); setError(''); setSuccess(''); }}
            placeholder="Or type a custom amount (₦)"
            placeholderTextColor={colors.text3}
            keyboardType="numeric"
          />

          <Feedback error={error} success={success} />

          <TouchableOpacity
            style={[
              s.btn,
              brand ? { backgroundColor: brand.color } : s.btnDisabled,
              loading && { opacity: 0.7 },
            ]}
            onPress={handleBuy}
            disabled={loading || !activeNet}
            activeOpacity={0.88}
          >
            {loading
              ? <ActivityIndicator color={brand?.btn ?? '#000'} />
              : <Text style={[s.btnText, { color: brand?.btn ?? '#fff' }]}>
                  {activeNet
                    ? `Send${!isNaN(finalAmt) ? ` ₦${finalAmt.toLocaleString()}` : ''} ${activeNet} Airtime`
                    : 'Enter phone number'}
                </Text>
            }
          </TouchableOpacity>

        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.dark) => StyleSheet.create({
  root:    { flex: 1, backgroundColor: colors.bg },
  header:  { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 18, gap: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  title:   { fontFamily: Fonts.lexend.extraBold, fontSize: 22, flex: 1, letterSpacing: -0.5 },
  balPill: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  balPillText: { fontFamily: Fonts.lexend.bold, fontSize: 11 },

  scroll:      { paddingHorizontal: 20, paddingBottom: 52 },
  sectionLabel:{ fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },

  savedSection: { marginBottom: 20 },
  savedChip:    { paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.full, marginRight: 8 },
  savedChipText:{ fontFamily: Fonts.lexend.bold, fontSize: 12 },

  inputRow:     { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, overflow: 'hidden', marginBottom: 6 },
  netBadgeBtn:  { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 15, borderRightWidth: 1 },
  netBadgeInner:{ flexDirection: 'row', alignItems: 'center', gap: 5 },
  netDot:       { width: 8, height: 8, borderRadius: 4 },
  netBadgeText: { fontFamily: Fonts.lexend.extraBold, fontSize: 11 },
  phoneInput:   { flex: 1, paddingHorizontal: 14, paddingVertical: 16, fontFamily: Fonts.lexend.regular, fontSize: 15 },

  pickerCard:   { borderRadius: Radius.md, overflow: 'hidden', marginBottom: 6 },
  pickerRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  pickerRowText:{ fontFamily: Fonts.lexend.bold, fontSize: 14, flex: 1 },

  amtGrid:  { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  amtCard:  { paddingVertical: 16, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  amtText:  { fontFamily: Fonts.lexend.extraBold, fontSize: 14 },

  customInput: { borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 20 },

  btn:       { borderRadius: Radius.full, paddingVertical: 18, alignItems: 'center', ...Shadow.gold },
  btnDisabled:{ backgroundColor: colors.bg3 },
  btnText:   { fontFamily: Fonts.lexend.extraBold, fontSize: 15, letterSpacing: 0.3 },
});
