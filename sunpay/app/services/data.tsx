/**
 * app/services/data.tsx
 * Dedicated mobile data screen.
 * — Same phone input + live network auto-detection as airtime
 * — Plans fetched from VTPass once network is confirmed
 * — Plans grouped into Popular / Daily / Weekly / Monthly / Other
 * — Each group rendered as a 2-col compact card grid, not a list
 * — Stagger-in animation per group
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
  detectNetwork, callVtpass, fetchVtpassVariations, groupDataPlans, Feedback,
  DATA_SID, NETWORK_COLORS,
  type NetworkKey, type Plan, type PlanGroup,
} from './_shared';

export default function DataScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [phone, setPhone]               = useState('');
  const [network, setNetwork]           = useState<NetworkKey | null>(null);
  const [confirmedNetwork, setConfirmed] = useState<NetworkKey | null>(null);
  const [planGroups, setPlanGroups]     = useState<PlanGroup[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [fetchingPlans, setFetchingPlans] = useState(false);
  const [plansError, setPlansError]     = useState('');
  const [balance, setBalance]           = useState<number | null>(null);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');

  // ── Animations ──────────────────────────────────────────────────────────────
  const screenSlide   = useRef(new Animated.Value(32)).current;
  const screenOpacity = useRef(new Animated.Value(0)).current;
  const networkScale  = useRef(new Animated.Value(0.85)).current;
  const networkOpacity = useRef(new Animated.Value(0)).current;
  const plansOpacity  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(screenSlide,   { toValue: 0, tension: 50, friction: 9, useNativeDriver: true }),
      Animated.timing(screenOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }, []);

  // ── Auto-detect network from phone prefix ───────────────────────────────────
  useEffect(() => {
    const detected = detectNetwork(phone);
    if (detected !== network) {
      setNetwork(detected);
      if (detected) {
        Animated.parallel([
          Animated.spring(networkScale,   { toValue: 1, tension: 80, friction: 6, useNativeDriver: true }),
          Animated.timing(networkOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start();
        // Auto-load plans when network detected and phone is complete (11 digits)
        if (phone.replace(/\D/g, '').length === 11 && detected !== confirmedNetwork) {
          loadPlans(detected);
        }
      } else {
        networkScale.setValue(0.85);
        networkOpacity.setValue(0);
      }
    }
  }, [phone]);

  async function loadPlans(net: NetworkKey) {
    setConfirmed(net);
    setFetchingPlans(true);
    setPlansError('');
    setPlanGroups([]);
    setSelectedPlan(null);
    plansOpacity.setValue(0);

    try {
      const plans = await fetchVtpassVariations(DATA_SID[net]);
      if (plans.length === 0) {
        setPlansError('No plans available right now. Try again.');
      } else {
        setPlanGroups(groupDataPlans(plans));
        Animated.timing(plansOpacity, { toValue: 1, duration: 350, useNativeDriver: true }).start();
      }
    } catch {
      setPlansError('Could not load plans. Check your connection.');
    }
    setFetchingPlans(false);
  }

  // ── Submit ───────────────────────────────────────────────────────────────────
  async function handleBuy() {
    setError(''); setSuccess('');
    const ph = phone.trim().replace(/\s/g, '');

    if (!network)          { setError('Enter your phone number first.'); return; }
    if (ph.length !== 11)  { setError('Phone number must be exactly 11 digits.'); return; }
    if (!selectedPlan)     { setError('Select a data plan.'); return; }
    if (balance !== null && balance < selectedPlan.amount) {
      setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return;
    }

    setLoading(true);
    logger.transaction('Data purchase initiated', { network, phone: ph, plan: selectedPlan.code, amount: selectedPlan.amount });
    try {
      const result = await callVtpass({
        service_id: DATA_SID[network!], phone: ph,
        amount: selectedPlan.amount, variation_code: selectedPlan.code,
      });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg || 'Data purchase failed. Please try again.');
        logger.error('Data purchase failed', msg);
      } else {
        const ref = String(result?.reference ?? '');
        setSuccess(`Data activated!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Data purchase successful', { ref });
        setPhone(''); setSelectedPlan(null); setPlanGroups([]);
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);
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
          <Text style={[s.title, { color: colors.text }]}>Mobile Data</Text>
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
            {network && phone.replace(/\D/g,'').length === 11 && !fetchingPlans && planGroups.length === 0 && !plansError && (
              <TouchableOpacity
                style={[s.loadBtn, { backgroundColor: Colors.goldDim }]}
                onPress={() => loadPlans(network)}
                activeOpacity={0.8}
              >
                <Text style={[s.loadBtnText, { color: Colors.gold }]}>Load {network} plans</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* ── Plans loading skeleton ── */}
          {fetchingPlans && (
            <View style={s.skeletonWrap}>
              <Skeleton width="40%" height={11} radius={4} style={{ marginBottom: 14 }} />
              <View style={s.planGrid}>
                {[1,2,3,4,5,6].map(i => (
                  <Skeleton key={i} width="48%" height={72} radius={16} />
                ))}
              </View>
            </View>
          )}

          {/* ── Plans error ── */}
          {!!plansError && !fetchingPlans && (
            <View style={[s.plansErrorBox, { backgroundColor: colors.bg3 }]}>
              <Icon name="alert" size={16} color={colors.text3} />
              <Text style={[s.plansErrorText, { color: colors.text3 }]}>{plansError}</Text>
              {network && (
                <TouchableOpacity onPress={() => loadPlans(network)} activeOpacity={0.8}>
                  <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold, fontSize: 12 }}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* ── Grouped plan cards ── */}
          {!fetchingPlans && planGroups.length > 0 && (
            <Animated.View style={{ opacity: plansOpacity }}>
              {planGroups.map(group => (
                <View key={group.title} style={s.groupWrap}>
                  <Text style={[s.groupTitle, { color: colors.text }]}>
                    {group.emoji} {group.title}
                  </Text>
                  <View style={s.planGrid}>
                    {group.plans.map((plan, idx) => {
                      const selected = selectedPlan?.code === plan.code;
                      // Parse size from label for display
                      const sizeMatch = plan.label.match(/(\d+\.?\d*\s*(GB|MB))/i);
                      const size = sizeMatch ? sizeMatch[0] : '';
                      const durationMatch = plan.label.match(/(\d+\s*(day|week|month|hr|hour)s?)/i);
                      const duration = durationMatch ? durationMatch[0] : plan.label.replace(size, '').trim();

                      return (
                        <TouchableOpacity
                          key={`${plan.code}-${idx}`}
                          style={[
                            s.planCard,
                            { backgroundColor: selected ? Colors.goldDim : colors.card },
                            selected && { borderColor: Colors.gold, borderWidth: 1.5 },
                          ]}
                          onPress={() => setSelectedPlan(selected ? null : plan)}
                          activeOpacity={0.75}
                        >
                          <Text style={[s.planSize, { color: selected ? Colors.gold : colors.text }]}>
                            {size || plan.label.slice(0, 8)}
                          </Text>
                          {!!duration && (
                            <Text style={[s.planDuration, { color: selected ? Colors.gold + 'BB' : colors.text3 }]}>
                              {duration}
                            </Text>
                          )}
                          <Text style={[s.planPrice, { color: selected ? Colors.gold : colors.text2 }]}>
                            ₦{plan.amount.toLocaleString()}
                          </Text>
                          {selected && (
                            <View style={s.selectedTick}>
                              <Icon name="check" size={10} color="#000" />
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
            </Animated.View>
          )}

          {planGroups.length > 0 && (
            <Text style={[s.balNote, { color: colors.text3 }]}>
              Balance: <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{balDisplay} SC</Text>
            </Text>
          )}

          <Feedback error={error} success={success} />

          {(planGroups.length > 0 || selectedPlan) && (
            <TouchableOpacity
              style={[s.btn, (!selectedPlan || loading) && { opacity: 0.5 }]}
              onPress={handleBuy}
              disabled={loading || !selectedPlan}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color="#000" />
                : <Text style={s.btnText}>
                    {selectedPlan
                      ? `Buy ${selectedPlan.label.match(/\d+\.?\d*\s*(GB|MB)/i)?.[0] ?? 'plan'} — ₦${selectedPlan.amount.toLocaleString()}`
                      : 'Select a plan'}
                  </Text>
              }
            </TouchableOpacity>
          )}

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

  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: Radius.md, paddingRight: 12, overflow: 'hidden',
  },
  input: {
    flex: 1, paddingHorizontal: 16, paddingVertical: 16,
    fontFamily: Fonts.lexend.regular, fontSize: 15,
  },
  networkBadge: {
    borderRadius: Radius.full, borderWidth: 1,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  networkBadgeText: { fontFamily: Fonts.lexend.extraBold, fontSize: 10, letterSpacing: 0.5 },

  loadBtn: {
    marginTop: 10, borderRadius: Radius.full,
    paddingVertical: 10, alignItems: 'center',
  },
  loadBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },

  skeletonWrap: { marginBottom: 20 },
  plansErrorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 14, borderRadius: Radius.lg, marginBottom: 16,
  },
  plansErrorText: { fontFamily: Fonts.lexend.regular, fontSize: 12, flex: 1 },

  groupWrap:  { marginBottom: 24 },
  groupTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginBottom: 12, letterSpacing: -0.2 },

  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  planCard: {
    width: '48%', borderRadius: 18, padding: 14,
    minHeight: 80, justifyContent: 'space-between', position: 'relative',
  },
  planSize:     { fontFamily: Fonts.lexend.extraBold, fontSize: 17, letterSpacing: -0.5 },
  planDuration: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 2 },
  planPrice:    { fontFamily: Fonts.lexend.bold, fontSize: 12, marginTop: 6 },
  selectedTick: {
    position: 'absolute', top: 10, right: 10,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },

  balNote: { fontFamily: Fonts.lexend.semiBold, fontSize: 11.5, marginBottom: 14, marginTop: 4 },

  btn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full,
    paddingVertical: 18, alignItems: 'center',
    marginTop: 8, ...Shadow.gold,
  },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
});
