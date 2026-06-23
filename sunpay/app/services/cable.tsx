/**
 * app/services/cable.tsx
 * Dedicated Cable TV subscription screen.
 * — Provider as compact branded cards (DSTV / GOtv / Startimes)
 * — Smart card number input
 * — Plans fetched from VTPass, grouped by package tier
 * — 2-col compact plan cards, not a list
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
import Skeleton from '../../components/Skeleton';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import { callVtpass, fetchVtpassVariations, CABLE_PROVIDERS, Feedback, type Plan, type PlanGroup } from './_shared';

// Group cable plans by package tier name
function groupCablePlans(plans: Plan[]): PlanGroup[] {
  const TIERS = [
    { title: 'Premium',      emoji: '⭐', keywords: ['premium', 'asia'] },
    { title: 'Compact Plus', emoji: '🔝', keywords: ['compact plus', 'compactplus'] },
    { title: 'Compact',      emoji: '📺', keywords: ['compact'] },
    { title: 'Confam',       emoji: '✅', keywords: ['confam'] },
    { title: 'Yanga',        emoji: '🎯', keywords: ['yanga'] },
    { title: 'Padi',         emoji: '🤝', keywords: ['padi'] },
    { title: 'Smallie',      emoji: '🌱', keywords: ['smallie'] },
    { title: 'Access',       emoji: '🔑', keywords: ['access'] },
    { title: 'Supa',         emoji: '💪', keywords: ['supa'] },
    { title: 'Great',        emoji: '🌟', keywords: ['great'] },
    { title: 'Lite',         emoji: '🔅', keywords: ['lite'] },
    { title: 'Max',          emoji: '🔆', keywords: ['max'] },
    { title: 'Smart',        emoji: '💡', keywords: ['smart'] },
    { title: 'Basic',        emoji: '📦', keywords: ['basic', 'antenna'] },
    { title: 'Add-ons',      emoji: '➕', keywords: ['add-on', 'addon', 'extra'] },
  ];

  const groups: Record<string, { emoji: string; plans: Plan[] }> = {};
  const assigned = new Set<string>();

  for (const tier of TIERS) {
    for (const plan of plans) {
      const lower = plan.label.toLowerCase();
      if (tier.keywords.some(k => lower.includes(k))) {
        if (!groups[tier.title]) groups[tier.title] = { emoji: tier.emoji, plans: [] };
        groups[tier.title].plans.push(plan);
        assigned.add(plan.code);
      }
    }
  }

  const others = plans.filter(p => !assigned.has(p.code));
  if (others.length > 0) groups['Other'] = { emoji: '📋', plans: others };

  return [...TIERS, { title: 'Other', emoji: '📋', keywords: [] }]
    .filter(t => groups[t.title]?.plans.length)
    .map(t => ({ title: t.title, emoji: groups[t.title].emoji, plans: groups[t.title].plans }));
}

export default function CableScreen() {
  const router      = useRouter();
  const { colors }  = useTheme();

  const [provider, setProvider]         = useState(CABLE_PROVIDERS[0]);
  const [card, setCard]                 = useState('');
  const [phone, setPhone]               = useState('');
  const [planGroups, setPlanGroups]     = useState<PlanGroup[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [fetchingPlans, setFetchingPlans] = useState(false);
  const [plansError, setPlansError]     = useState('');
  const [balance, setBalance]           = useState<number | null>(null);
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');

  // ── Animations ─────────────────────────────────────────────────────────────
  const screenSlide    = useRef(new Animated.Value(32)).current;
  const screenOpacity  = useRef(new Animated.Value(0)).current;
  const plansOpacity   = useRef(new Animated.Value(0)).current;
  const providerAnims  = useRef(CABLE_PROVIDERS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(screenSlide,   { toValue: 0, tension: 50, friction: 9, useNativeDriver: true }),
      Animated.timing(screenOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
    Animated.stagger(60, providerAnims.map(a =>
      Animated.spring(a, { toValue: 1, tension: 55, friction: 8, useNativeDriver: true })
    )).start();
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
    // Auto-load plans for default provider
    loadPlans(CABLE_PROVIDERS[0].id);
  }, []);

  async function loadPlans(providerId: string) {
    setFetchingPlans(true);
    setPlansError('');
    setPlanGroups([]);
    setSelectedPlan(null);
    plansOpacity.setValue(0);
    try {
      const plans = await fetchVtpassVariations(providerId);
      if (plans.length === 0) {
        setPlansError('No plans available right now. Try again.');
      } else {
        setPlanGroups(groupCablePlans(plans));
        Animated.timing(plansOpacity, { toValue: 1, duration: 350, useNativeDriver: true }).start();
      }
    } catch {
      setPlansError('Could not load plans. Check your connection.');
    }
    setFetchingPlans(false);
  }

  function selectProvider(p: typeof CABLE_PROVIDERS[0]) {
    setProvider(p);
    setSelectedPlan(null);
    loadPlans(p.id);
  }

  async function handleRenew() {
    setError(''); setSuccess('');
    const c  = card.trim();
    const ph = phone.trim().replace(/\s/g, '');

    if (!c)                                              { setError('Enter your SmartCard / IUC number.'); return; }
    if (!selectedPlan)                                   { setError('Select a subscription plan.'); return; }
    if (ph.length !== 11)                                { setError('Enter a valid 11-digit phone number.'); return; }
    if (balance !== null && balance < selectedPlan.amount) {
      setError(`Insufficient balance. You have ${balance.toLocaleString('en-NG')} SC.`); return;
    }

    setLoading(true);
    logger.transaction('Cable TV renewal initiated', { provider: provider.id, card: c, plan: selectedPlan.code, amount: selectedPlan.amount });
    try {
      const result = await callVtpass({
        service_id: provider.id, phone: ph, amount: selectedPlan.amount,
        billersCode: c, variation_code: selectedPlan.code,
      });
      if (result?.error) {
        const msg = String(result.error);
        setError(msg || 'Renewal failed. Please try again.');
        logger.error('Cable TV renewal failed', msg);
      } else {
        const ref = String(result?.reference ?? '');
        setSuccess(`${provider.label} renewed!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Cable TV renewal successful', { ref });
        setCard(''); setPhone(''); setSelectedPlan(null);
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
          <Text style={[s.title, { color: colors.text }]}>Cable TV</Text>
          <View style={s.balPill}>
            <Text style={s.balPillText}>{balDisplay} SC</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* ── Provider cards ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>SELECT PROVIDER</Text>
            <View style={s.providerRow}>
              {CABLE_PROVIDERS.map((p, i) => {
                const active = provider.id === p.id;
                return (
                  <Animated.View
                    key={p.id}
                    style={{ flex: 1, opacity: providerAnims[i], transform: [{ scale: providerAnims[i] }] }}
                  >
                    <TouchableOpacity
                      style={[
                        s.providerCard,
                        { backgroundColor: active ? Colors.goldDim : colors.card },
                        active && { borderColor: Colors.gold, borderWidth: 1.5 },
                      ]}
                      onPress={() => selectProvider(p)}
                      activeOpacity={0.75}
                    >
                      <Text style={[s.providerLabel, { color: active ? Colors.gold : colors.text }]}>
                        {p.label}
                      </Text>
                      {active && <View style={s.providerDot} />}
                    </TouchableOpacity>
                  </Animated.View>
                );
              })}
            </View>
          </View>

          {/* ── Card number ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>SMARTCARD / IUC NUMBER</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, color: colors.text }]}
              value={card}
              onChangeText={setCard}
              placeholder="1234567890"
              placeholderTextColor={colors.text3}
              keyboardType="numeric"
            />
          </View>

          {/* ── Phone number ── */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>PHONE NUMBER</Text>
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
              <TouchableOpacity onPress={() => loadPlans(provider.id)} activeOpacity={0.8}>
                <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold, fontSize: 12 }}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── Grouped plan cards ── */}
          {!fetchingPlans && planGroups.length > 0 && (
            <Animated.View style={{ opacity: plansOpacity }}>
              <Text style={[s.label, { color: colors.text3, marginBottom: 12 }]}>SELECT PLAN</Text>
              {planGroups.map(group => (
                <View key={group.title} style={s.groupWrap}>
                  <Text style={[s.groupTitle, { color: colors.text }]}>
                    {group.emoji} {group.title}
                  </Text>
                  <View style={s.planGrid}>
                    {group.plans.map((plan, idx) => {
                      const selected = selectedPlan?.code === plan.code;
                      // Extract duration from label
                      const monthMatch = plan.label.match(/(\d+)\s*month/i);
                      const duration = monthMatch ? `${monthMatch[1]} month${Number(monthMatch[1]) > 1 ? 's' : ''}` : '';
                      const shortLabel = plan.label.replace(/\s*—\s*₦[\d,]+/, '').trim();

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
                          <Text style={[s.planName, { color: selected ? Colors.gold : colors.text }]} numberOfLines={2}>
                            {shortLabel}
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
              onPress={handleRenew}
              disabled={loading || !selectedPlan}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color="#000" />
                : <Text style={s.btnText}>
                    {selectedPlan
                      ? `Renew ${provider.label} — ₦${selectedPlan.amount.toLocaleString()}`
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

const styles = (colors: typeof Colors.dark) => StyleSheet.create({
  root:   { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 56, paddingBottom: 18, gap: 12,
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center',
  },
  title:       { fontFamily: Fonts.lexend.extraBold, fontSize: 22, flex: 1, letterSpacing: -0.5 },
  balPill:     { backgroundColor: Colors.goldDim, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  balPillText: { fontFamily: Fonts.lexend.bold, fontSize: 11, color: Colors.gold },

  scroll:    { paddingHorizontal: 20, paddingBottom: 48 },
  fieldWrap: { marginBottom: 22 },
  label:     { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 8 },

  providerRow: { flexDirection: 'row', gap: 10 },
  providerCard: {
    flex: 1, paddingVertical: 18, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  providerLabel: { fontFamily: Fonts.lexend.extraBold, fontSize: 13 },
  providerDot:   { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.gold },

  input: {
    borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 16,
    fontFamily: Fonts.lexend.regular, fontSize: 15,
  },

  skeletonWrap:   { marginBottom: 20 },
  plansErrorBox:  { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: Radius.lg, marginBottom: 16 },
  plansErrorText: { fontFamily: Fonts.lexend.regular, fontSize: 12, flex: 1 },

  groupWrap:  { marginBottom: 22 },
  groupTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginBottom: 10, letterSpacing: -0.2 },

  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  planCard: {
    width: '48%', borderRadius: 18, padding: 14,
    minHeight: 80, justifyContent: 'space-between', position: 'relative',
  },
  planName:     { fontFamily: Fonts.lexend.bold, fontSize: 12, lineHeight: 16 },
  planDuration: { fontFamily: Fonts.lexend.regular, fontSize: 10, marginTop: 2 },
  planPrice:    { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginTop: 4 },
  selectedTick: {
    position: 'absolute', top: 10, right: 10,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center',
  },

  balNote: { fontFamily: Fonts.lexend.semiBold, fontSize: 11.5, marginBottom: 14, marginTop: 4 },

  btn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full,
    paddingVertical: 18, alignItems: 'center', ...Shadow.gold,
  },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
});
