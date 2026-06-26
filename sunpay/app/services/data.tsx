/**
 * app/services/data.tsx
 * Opay-style mobile data screen:
 * — Phone input at top with live inline network badge (auto-detect from prefix)
 * — Tap badge to manually override network via inline picker
 * — Plans auto-fetched once 11-digit number + network detected
 * — Horizontal category tabs: Hot / Daily / Weekly / Monthly / Special / 2 Months
 * — Compact 2-col plan cards: size as hero, duration pill, price at bottom
 * — Everything shifts to the active network's brand colour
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
import Skeleton from '../../components/Skeleton';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import {
  detectNetwork, callVtpass, fetchVtpassVariations, categorisePlans, parsePlanLabel, Feedback,
  DATA_SID, NETWORK_BRAND, NETWORKS,
  type NetworkKey, type Plan, type TabCategory,
} from './_shared';

export default function DataScreen() {
  const router     = useRouter();
  const { colors } = useTheme();

  const [phone, setPhone]               = useState('');
  const [network, setNetwork]           = useState<NetworkKey | null>(null);
  const [manualNet, setManualNet]       = useState<NetworkKey | null>(null);
  const [showPicker, setShowPicker]     = useState(false);
  const [confirmedNet, setConfirmedNet] = useState<NetworkKey | null>(null);

  // Plans
  const [tabs, setTabs]                   = useState<{ tab: TabCategory; plans: Plan[] }[]>([]);
  const [activeTab, setActiveTab]         = useState<TabCategory>('Hot');
  const [selectedPlan, setSelectedPlan]   = useState<Plan | null>(null);
  const [fetchingPlans, setFetchingPlans] = useState(false);
  const [plansError, setPlansError]       = useState('');

  const [balance, setBalance]   = useState<number | null>(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');

  // Animations
  const slideAnim    = useRef(new Animated.Value(30)).current;
  const opacityAnim  = useRef(new Animated.Value(0)).current;
  const badgeScale   = useRef(new Animated.Value(0.7)).current;
  const badgeOpacity = useRef(new Animated.Value(0)).current;
  const plansOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim,   { toValue: 0, tension: 52, friction: 9, useNativeDriver: true }),
      Animated.timing(opacityAnim, { toValue: 1, duration: 280, useNativeDriver: true }),
    ]).start();
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }, []);

  // Auto-detect from phone prefix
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
        if (manualNet) setManualNet(null);
        // Auto-load plans once a full 11-digit number with a detected network
        const clean = phone.replace(/\D/g, '');
        if (clean.length === 11 && detected !== confirmedNet) loadPlans(detected);
      }
    }
  }, [phone]);

  async function loadPlans(net: NetworkKey) {
    setConfirmedNet(net);
    setFetchingPlans(true);
    setPlansError('');
    setTabs([]);
    setSelectedPlan(null);
    plansOpacity.setValue(0);
    try {
      const plans = await fetchVtpassVariations(DATA_SID[net]);
      if (plans.length === 0) { setPlansError('No plans available right now. Try again.'); }
      else {
        const grouped = categorisePlans(plans);
        setTabs(grouped);
        const firstTab = grouped[0]?.tab ?? 'Hot';
        setActiveTab(firstTab);
        Animated.timing(plansOpacity, { toValue: 1, duration: 320, useNativeDriver: true }).start();
      }
    } catch { setPlansError('Could not load plans. Check your connection.'); }
    setFetchingPlans(false);
  }

  const activeNet = manualNet ?? network;
  const brand     = activeNet ? NETWORK_BRAND[activeNet] : null;
  const visiblePlans = tabs.find(t => t.tab === activeTab)?.plans ?? [];

  async function handleBuy() {
    setError(''); setSuccess('');
    const ph = phone.trim().replace(/\s/g, '');
    if (!activeNet)         { setError('Enter your phone number first.'); return; }
    if (ph.length !== 11)   { setError('Phone number must be exactly 11 digits.'); return; }
    if (!selectedPlan)      { setError('Select a data plan.'); return; }
    if (balance !== null && balance < selectedPlan.amount) {
      setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return;
    }
    setLoading(true);
    logger.transaction('Data initiated', { network: activeNet, phone: ph, plan: selectedPlan.code, amount: selectedPlan.amount });
    try {
      const result = await callVtpass({
        service_id: DATA_SID[activeNet], phone: ph,
        amount: selectedPlan.amount, variation_code: selectedPlan.code,
      });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg || 'Data purchase failed. Please try again.');
        logger.error('Data failed', msg);
      } else {
        const ref = String(result?.reference ?? '');
        const { displaySize } = parsePlanLabel(selectedPlan.label);
        setSuccess(`${displaySize || 'Data'} activated!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Data success', { ref });
        setPhone(''); setSelectedPlan(null); setTabs([]); setManualNet(null);
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);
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
          <Text style={[s.title, { color: colors.text }]}>Mobile Data</Text>
          <View style={[s.balPill, { backgroundColor: Colors.goldDim }]}>
            <Text style={[s.balPillText, { color: Colors.gold }]}>{balDisplay} SC</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          {/* Phone input with inline network badge */}
          <Text style={[s.sectionLabel, { color: colors.text3 }]}>PHONE NUMBER</Text>
          <View style={[s.inputRow, { backgroundColor: colors.bg3 }]}>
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
                    onPress={() => {
                      setManualNet(net);
                      setShowPicker(false);
                      const clean = phone.replace(/\D/g, '');
                      if (clean.length === 11) loadPlans(net);
                    }}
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

          {/* Manual load button (if number complete but plans not loaded) */}
          {activeNet && phone.replace(/\D/g,'').length === 11 && !fetchingPlans && tabs.length === 0 && !plansError && (
            <TouchableOpacity
              style={[s.loadBtn, { backgroundColor: brand ? brand.dim : colors.bg3 }]}
              onPress={() => loadPlans(activeNet)}
              activeOpacity={0.8}
            >
              <Text style={[s.loadBtnText, { color: brand?.color ?? Colors.gold }]}>
                Load {activeNet} plans
              </Text>
            </TouchableOpacity>
          )}

          {/* Loading skeleton */}
          {fetchingPlans && (
            <View style={s.skeletonWrap}>
              <View style={s.planGrid}>
                {[0,1,2,3,4,5].map(i => <Skeleton key={i} width="48%" height={88} radius={16} />)}
              </View>
            </View>
          )}

          {/* Error */}
          {!!plansError && !fetchingPlans && (
            <View style={[s.errorBox, { backgroundColor: colors.bg3 }]}>
              <Icon name="alert" size={16} color={colors.text3} />
              <Text style={[s.errorText, { color: colors.text3 }]}>{plansError}</Text>
              {activeNet && (
                <TouchableOpacity onPress={() => loadPlans(activeNet)} activeOpacity={0.8}>
                  <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold, fontSize: 12 }}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Category tabs + plans */}
          {!fetchingPlans && tabs.length > 0 && (
            <Animated.View style={{ opacity: plansOpacity }}>

              {/* Horizontal category tabs */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
                {tabs.map(({ tab }) => {
                  const isActive = activeTab === tab;
                  return (
                    <TouchableOpacity
                      key={tab}
                      style={[
                        s.tabPill,
                        isActive
                          ? { backgroundColor: brand?.dim ?? colors.bg3 }
                          : { backgroundColor: colors.bg3 },
                        isActive && brand && { borderColor: brand.color, borderWidth: 1 },
                      ]}
                      onPress={() => { setActiveTab(tab); setSelectedPlan(null); }}
                      activeOpacity={0.75}
                    >
                      <Text style={[s.tabPillText, { color: isActive ? (brand?.color ?? Colors.gold) : colors.text3 }]}>
                        {tab === 'Hot' ? '🔥 Hot' : tab}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Compact plan cards */}
              <View style={s.planGrid}>
                {visiblePlans.map((plan, idx) => {
                  const { displaySize, duration } = parsePlanLabel(plan.label);
                  const sel = selectedPlan?.code === plan.code;
                  return (
                    <TouchableOpacity
                      key={`${plan.code}-${idx}`}
                      style={[
                        s.planCard,
                        { backgroundColor: sel ? (brand?.dim ?? colors.bg3) : colors.card },
                        sel && brand && { borderColor: brand.color, borderWidth: 1.5 },
                      ]}
                      onPress={() => setSelectedPlan(sel ? null : plan)}
                      activeOpacity={0.75}
                    >
                      {/* Duration pill */}
                      {!!duration && (
                        <View style={[s.durPill, { backgroundColor: sel ? (brand ? brand.color + '22' : colors.bg4) : colors.bg4 }]}>
                          <Text style={[s.durPillText, { color: sel ? (brand?.color ?? Colors.gold) : colors.text3 }]}>
                            {duration}
                          </Text>
                        </View>
                      )}
                      {/* Hero size */}
                      <Text style={[s.planSize, { color: sel ? (brand?.color ?? Colors.gold) : colors.text }]}>
                        {displaySize || plan.label.slice(0, 8)}
                      </Text>
                      {/* Price */}
                      <Text style={[s.planPrice, { color: sel ? (brand?.color ?? Colors.gold) + 'CC' : colors.text3 }]}>
                        ₦{plan.amount.toLocaleString()}
                      </Text>
                      {/* Selected tick */}
                      {sel && brand && (
                        <View style={[s.tick, { backgroundColor: brand.color }]}>
                          <Icon name="check" size={9} color={brand.btn} />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Balance note */}
              <Text style={[s.balNote, { color: colors.text3 }]}>
                Balance: <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{balDisplay} SC</Text>
              </Text>

              <Feedback error={error} success={success} />

              {/* Buy button */}
              <TouchableOpacity
                style={[
                  s.btn,
                  brand ? { backgroundColor: brand.color } : s.btnDisabled,
                  (!selectedPlan || loading) && { opacity: 0.5 },
                ]}
                onPress={handleBuy}
                disabled={loading || !selectedPlan}
                activeOpacity={0.88}
              >
                {loading
                  ? <ActivityIndicator color={brand?.btn ?? '#000'} />
                  : <Text style={[s.btnText, { color: brand?.btn ?? '#fff' }]}>
                      {selectedPlan
                        ? `Buy ${parsePlanLabel(selectedPlan.label).displaySize} — ₦${selectedPlan.amount.toLocaleString()}`
                        : 'Select a plan'}
                    </Text>
                }
              </TouchableOpacity>

            </Animated.View>
          )}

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

  scroll:       { paddingHorizontal: 20, paddingBottom: 52 },
  sectionLabel: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },

  inputRow:      { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, overflow: 'hidden', marginBottom: 6 },
  netBadgeBtn:   { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 15, borderRightWidth: 1 },
  netBadgeInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  netDot:        { width: 8, height: 8, borderRadius: 4 },
  netBadgeText:  { fontFamily: Fonts.lexend.extraBold, fontSize: 11 },
  phoneInput:    { flex: 1, paddingHorizontal: 14, paddingVertical: 16, fontFamily: Fonts.lexend.regular, fontSize: 15 },

  pickerCard:    { borderRadius: Radius.md, overflow: 'hidden', marginBottom: 6 },
  pickerRow:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  pickerRowText: { fontFamily: Fonts.lexend.bold, fontSize: 14, flex: 1 },

  loadBtn:     { borderRadius: Radius.full, paddingVertical: 12, alignItems: 'center', marginTop: 10, marginBottom: 4 },
  loadBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },

  skeletonWrap: { marginTop: 16 },
  errorBox:     { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: Radius.lg, marginTop: 12 },
  errorText:    { fontFamily: Fonts.lexend.regular, fontSize: 12, flex: 1 },

  tabsScroll: { marginTop: 16, marginBottom: 16 },
  tabPill:    { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  tabPillText:{ fontFamily: Fonts.lexend.bold, fontSize: 12 },

  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  planCard: {
    width: '48%', borderRadius: 16, padding: 12,
    minHeight: 88, justifyContent: 'space-between', position: 'relative',
  },
  durPill:     { alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, marginBottom: 5 },
  durPillText: { fontFamily: Fonts.lexend.bold, fontSize: 9, letterSpacing: 0.3 },
  planSize:    { fontFamily: Fonts.lexend.extraBold, fontSize: 20, letterSpacing: -0.8, lineHeight: 22 },
  planPrice:   { fontFamily: Fonts.lexend.bold, fontSize: 12, marginTop: 3 },
  tick:        { position: 'absolute', top: 9, right: 9, width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },

  balNote: { fontFamily: Fonts.lexend.semiBold, fontSize: 11.5, marginTop: 14, marginBottom: 14 },

  btn:        { borderRadius: Radius.full, paddingVertical: 18, alignItems: 'center', ...Shadow.gold },
  btnDisabled:{ backgroundColor: colors.bg3 },
  btnText:    { fontFamily: Fonts.lexend.extraBold, fontSize: 15, letterSpacing: 0.3 },
});
