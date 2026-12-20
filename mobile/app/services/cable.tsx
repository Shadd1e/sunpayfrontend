/**
 * app/services/cable.tsx
 * Provider → smartcard/IUC → package (tabbed by tier) → phone → pay with → review → pay.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Type, Space } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton from '../../components/Skeleton';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import { hapticSelect } from '../../lib/haptics';
import {
  BillScreen, BillIntro, Section, Field, BalanceLine, PrimaryButton, OptionTile,
  useCheckout, Checkout, vtpassResult, phoneError,
} from '../../components/BillKit';
import {
  callVtpass, fetchVtpassVariations, CABLE_PROVIDERS, CableLogo, BillPaymentPicker, billMethodLabel,
  type Plan, type BillPayMethod,
} from './_shared';

/** Group cable packages by tier name (Premium, Compact, Jolli, …). */
function groupCablePlans(plans: Plan[]): { title: string; plans: Plan[] }[] {
  const TIERS: { title: string; keywords: string[] }[] = [
    { title: 'Premium',      keywords: ['premium', 'asia'] },
    { title: 'Compact Plus', keywords: ['compact plus', 'compactplus'] },
    { title: 'Compact',      keywords: ['compact'] },
    { title: 'Confam',       keywords: ['confam'] },
    { title: 'Yanga',        keywords: ['yanga'] },
    { title: 'Padi',         keywords: ['padi'] },
    { title: 'Smallie',      keywords: ['smallie'] },
    { title: 'Access',       keywords: ['access'] },
    { title: 'Supa',         keywords: ['supa'] },
    { title: 'Great',        keywords: ['great'] },
    { title: 'Lite',         keywords: ['lite'] },
    { title: 'Max',          keywords: ['max'] },
    { title: 'Smart',        keywords: ['smart'] },
    { title: 'Basic',        keywords: ['basic', 'antenna', 'nova'] },
    { title: 'Add-ons',      keywords: ['add-on', 'addon', 'extra'] },
  ];
  const groups: Record<string, Plan[]> = {};
  const assigned = new Set<string>();
  for (const tier of TIERS) {
    for (const plan of plans) {
      if (assigned.has(plan.code)) continue;
      const lower = plan.label.toLowerCase();
      if (tier.keywords.some(k => lower.includes(k))) {
        (groups[tier.title] ??= []).push(plan);
        assigned.add(plan.code);
      }
    }
  }
  const others = plans.filter(p => !assigned.has(p.code));
  if (others.length) groups['Other'] = others;
  return [...TIERS.map(t => t.title), 'Other']
    .filter(t => groups[t]?.length)
    .map(t => ({ title: t, plans: groups[t].sort((a, b) => a.amount - b.amount) }));
}

function cleanPlanName(label: string) {
  return label.replace(/\s*[-—]\s*N?₦?[\d,.]+\s*$/, '').trim();
}

export default function CableScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const checkout = useCheckout();

  const [provider, setProvider]   = useState(CABLE_PROVIDERS[0]);
  const [card, setCard]           = useState('');
  const [phone, setPhone]         = useState('');
  const [groups, setGroups]       = useState<{ title: string; plans: Plan[] }[]>([]);
  const [activeGroup, setActiveGroup] = useState('');
  const [plan, setPlan]           = useState<Plan | null>(null);
  const [fetching, setFetching]   = useState(false);
  const [plansError, setPlansError] = useState('');
  const [payMethod, setPayMethod] = useState<BillPayMethod>('suncredits');
  const [balance, setBalance]     = useState<number | null>(null);
  const [attempted, setAttempted] = useState(false);
  const planRequestId = useRef(0);

  useEffect(() => {
    refreshBalance();
    loadPlans(CABLE_PROVIDERS[0].id);
  }, []);

  function refreshBalance() {
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }

  async function loadPlans(providerId: string) {
    const requestId = ++planRequestId.current;
    setFetching(true);
    setPlansError('');
    setGroups([]);
    setPlan(null);
    try {
      const plans = await fetchVtpassVariations(providerId);
      if (requestId !== planRequestId.current) return;
      if (!plans.length) setPlansError('No packages are available right now.');
      else {
        const g = groupCablePlans(plans);
        setGroups(g);
        setActiveGroup(g[0]?.title ?? '');
      }
    } catch {
      if (requestId === planRequestId.current) setPlansError('Couldn’t load packages. Check your connection and try again.');
    } finally {
      if (requestId === planRequestId.current) setFetching(false);
    }
  }

  function selectProvider(p: typeof CABLE_PROVIDERS[number]) {
    if (p.id === provider.id) return;
    setProvider(p);
    loadPlans(p.id);
  }

  const cardDigits  = card.replace(/\D/g, '');
  const phoneDigits = phone.replace(/\D/g, '');
  const amount      = plan?.amount ?? null;
  const fromWallet  = payMethod === 'suncredits';
  const visible     = groups.find(g => g.title === activeGroup)?.plans ?? [];

  const errors = {
    card:  cardDigits.length < 10 ? 'Smartcard / IUC numbers are at least 10 digits.' : undefined,
    plan:  plan ? undefined : 'Pick a package.',
    phone: phoneError(phone),
  };
  const valid = !errors.card && !errors.plan && !errors.phone;
  const short = fromWallet && balance !== null && amount !== null && amount > balance;

  function onContinue() {
    setAttempted(true);
    if (!valid || short) return;
    checkout.open();
  }

  const summary = useMemo(() => (valid && plan ? {
    title: `${provider.label} · ${cleanPlanName(plan.label)}`,
    amount: plan.amount,
    media: <CableLogo providerId={provider.id} size={56} />,
    rows: [
      { label: 'Smartcard / IUC', value: cardDigits },
      { label: 'Package', value: cleanPlanName(plan.label) },
      { label: 'Phone number', value: phoneDigits },
    ],
    payWith: billMethodLabel(payMethod),
    fromWallet,
    confirmLabel: fromWallet ? undefined : `Continue to ${billMethodLabel(payMethod).toLowerCase()}`,
  } : null), [valid, plan, provider, cardDigits, phoneDigits, payMethod]);

  async function execute() {
    if (!fromWallet) {
      router.push({
        pathname: payMethod === 'flutterwave' ? '/bill-pay/flutterwave' : '/bill-pay/crypto',
        params: {
          billType: 'cable', service_id: provider.id, amount: String(plan!.amount),
          billersCode: cardDigits, variation_code: plan!.code, phone: phoneDigits,
        },
      });
      return null;
    }
    logger.transaction('Cable initiated', { provider: provider.id, card: cardDigits, plan: plan!.code, amount: plan!.amount });
    const raw = await callVtpass({
      service_id: provider.id, phone: phoneDigits, amount: plan!.amount,
      billersCode: cardDigits, variation_code: plan!.code,
    });
    const r = vtpassResult(raw, 'Subscription failed. Please try again.');
    r.ok ? logger.transaction('Cable success', { ref: r.reference }) : logger.error('Cable failed', r.message);
    refreshBalance();
    return r;
  }

  return (
    <BillScreen
      title="Cable TV"
      balance={balance}
      footer={
        <>
          <BalanceLine balance={balance} amount={amount} show={fromWallet} />
          <PrimaryButton
            label={plan ? `Continue · ₦${plan.amount.toLocaleString('en-NG')}` : 'Continue'}
            onPress={onContinue}
          />
        </>
      }
    >
      <BillIntro icon="tv" title="Your favourite shows, uninterrupted." description="Renew your TV subscription with the right package. Your available plans are loaded directly from the service provider." />
      <Section label="Provider">
        <View style={{ flexDirection: 'row', gap: Space.sm }}>
          {CABLE_PROVIDERS.map(p => (
            <OptionTile
              key={p.id}
              selected={provider.id === p.id}
              onPress={() => selectProvider(p)}
              title={p.label}
              media={<CableLogo providerId={p.id} size={36} />}
              style={{ flex: 1, alignItems: 'center' }}
            />
          ))}
        </View>
      </Section>

      <Section label="Smartcard / IUC number">
        <Field
          value={card}
          onChangeText={t => setCard(t.replace(/\D/g, ''))}
          placeholder="e.g. 7012345678"
          keyboardType="number-pad"
          maxLength={12}
          accessibilityLabel="Smartcard or IUC number"
          error={attempted ? errors.card : undefined}
        />
      </Section>

      <Section label="Package">
        {fetching && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
            {[0, 1, 2, 3].map(i => <Skeleton key={i} width="48.5%" height={92} radius={Radius.lg} />)}
          </View>
        )}

        {!!plansError && !fetching && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: colors.bg3 }}>
            <Icon name="alert" size={18} color={colors.text3} />
            <Text style={[Type.caption, { color: colors.text2, flex: 1 }]}>{plansError}</Text>
            <TouchableOpacity onPress={() => loadPlans(provider.id)} accessibilityRole="button">
              <Text style={[Type.label, { color: Colors.gold }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {!fetching && groups.length > 0 && (
          <>
            {groups.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.sm, paddingBottom: Space.md }}>
                {groups.map(g => {
                  const active = g.title === activeGroup;
                  return (
                    <TouchableOpacity
                      key={g.title}
                      onPress={() => { hapticSelect(); setActiveGroup(g.title); }}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={{ paddingHorizontal: Space.lg, paddingVertical: 9, borderRadius: Radius.full, backgroundColor: active ? colors.text : colors.bg3 }}
                    >
                      <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 13, color: active ? colors.bg : colors.text2 }}>{g.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
              {visible.map((p, idx) => {
                const months = p.label.match(/(\d+)\s*month/i)?.[1];
                return (
                  <OptionTile
                    key={`${p.code}-${idx}`}
                    selected={plan?.code === p.code}
                    onPress={() => setPlan(plan?.code === p.code ? null : p)}
                    title={cleanPlanName(p.label)}
                    subtitle={months ? `${months} month${months === '1' ? '' : 's'}` : undefined}
                    a11yLabel={`${cleanPlanName(p.label)} for ${p.amount} naira`}
                    style={{ width: '48.5%', minHeight: 100 }}
                    footer={
                      <Text style={{ fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: Colors.gold, marginTop: 'auto' }}>
                        ₦{p.amount.toLocaleString('en-NG')}
                      </Text>
                    }
                  />
                );
              })}
            </View>
            {attempted && errors.plan && <Text style={[Type.caption, { color: Colors.red, marginTop: Space.sm }]}>{errors.plan}</Text>}
          </>
        )}
      </Section>

      <Section label="Phone number">
        <Field
          value={phone}
          onChangeText={t => setPhone(t.replace(/[^\d+]/g, ''))}
          placeholder="0801 234 5678"
          keyboardType="phone-pad"
          maxLength={11}
          accessibilityLabel="Phone number"
          error={attempted ? errors.phone : undefined}
        />
      </Section>

      <BillPaymentPicker value={payMethod} onChange={setPayMethod} />

      <Checkout
        checkout={checkout}
        summary={summary}
        balance={balance}
        execute={execute}
        onDone={() => { setPlan(null); setAttempted(false); }}
      />
    </BillScreen>
  );
}
