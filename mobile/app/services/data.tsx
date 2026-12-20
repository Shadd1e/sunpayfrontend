/**
 * app/services/data.tsx
 * Phone number → network (auto-detected) → plan (tabbed by validity) → review → pay.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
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
  detectNetwork, callVtpass, fetchVtpassVariations, categorisePlans, parsePlanLabel,
  DATA_SID, NetworkLogo, NetworkPicker,
  type NetworkKey, type Plan, type TabCategory,
} from './_shared';

export default function DataScreen() {
  const { colors } = useTheme();
  const checkout = useCheckout();

  const [phone, setPhone]         = useState('');
  const [manualNet, setManualNet] = useState<NetworkKey | null>(null);
  const [balance, setBalance]     = useState<number | null>(null);
  const [attempted, setAttempted] = useState(false);

  const [plansFor, setPlansFor]   = useState<NetworkKey | null>(null);
  const [tabs, setTabs]           = useState<{ tab: TabCategory; plans: Plan[] }[]>([]);
  const [activeTab, setActiveTab] = useState<TabCategory>('Hot');
  const [plan, setPlan]           = useState<Plan | null>(null);
  const [fetching, setFetching]   = useState(false);
  const [plansError, setPlansError] = useState('');
  const planRequestId = useRef(0);

  const digits   = phone.replace(/\D/g, '');
  const detected = detectNetwork(digits);
  const network  = manualNet ?? detected;

  useEffect(() => { refreshBalance(); }, []);

  // Load plans as soon as we know the network (no need to wait for all 11 digits).
  useEffect(() => {
    if (network && network !== plansFor) loadPlans(network);
  }, [network]);

  function refreshBalance() {
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }

  async function loadPlans(net: NetworkKey) {
    const requestId = ++planRequestId.current;
    setPlansFor(net);
    setFetching(true);
    setPlansError('');
    setTabs([]);
    setPlan(null);
    try {
      const plans = await fetchVtpassVariations(DATA_SID[net]);
      if (requestId !== planRequestId.current) return;
      if (plans.length === 0) setPlansError(`No ${net} plans are available right now.`);
      else {
        const grouped = categorisePlans(plans);
        setTabs(grouped);
        setActiveTab(grouped[0]?.tab ?? 'Hot');
      }
    } catch {
      if (requestId === planRequestId.current) setPlansError('Couldn’t load plans. Check your connection and try again.');
    } finally {
      if (requestId === planRequestId.current) setFetching(false);
    }
  }

  const visible = tabs.find(t => t.tab === activeTab)?.plans ?? [];
  const amount  = plan?.amount ?? null;
  const errors = {
    phone:   phoneError(phone),
    network: network ? undefined : 'Choose the network for this number.',
    plan:    plan ? undefined : 'Pick a data plan.',
  };
  const valid = !errors.phone && !errors.network && !errors.plan;
  const short = balance !== null && amount !== null && amount > balance;

  function onContinue() {
    setAttempted(true);
    if (!valid || short) return;
    checkout.open();
  }

  const planInfo = plan ? parsePlanLabel(plan.label) : null;
  const summary = useMemo(() => (valid && network && plan ? {
    title: `${network} Data · ${planInfo?.displaySize || 'Bundle'}`,
    amount: plan.amount,
    media: <NetworkLogo network={network} size={56} />,
    rows: [
      { label: 'Phone number', value: digits },
      { label: 'Plan', value: plan.label.replace(/\s*[-—]\s*N?₦?[\d,.]+$/, '') },
      ...(planInfo?.duration ? [{ label: 'Validity', value: planInfo.duration }] : []),
    ],
    payWith: 'SunPay wallet',
    fromWallet: true,
  } : null), [valid, network, plan, digits]);

  async function execute() {
    logger.transaction('Data initiated', { network, phone: digits, plan: plan!.code, amount: plan!.amount });
    const raw = await callVtpass({
      service_id: DATA_SID[network!], phone: digits, amount: plan!.amount, variation_code: plan!.code,
    });
    const r = vtpassResult(raw, 'Data purchase failed. Please try again.');
    r.ok ? logger.transaction('Data success', { ref: r.reference }) : logger.error('Data failed', r.message);
    refreshBalance();
    return r;
  }

  return (
    <BillScreen
      title="Mobile data"
      balance={balance}
      footer={
        <>
          <BalanceLine balance={balance} amount={amount} />
          <PrimaryButton
            label={plan ? `Continue · ${planInfo?.displaySize ?? ''} for ₦${plan.amount.toLocaleString('en-NG')}` : 'Continue'}
            onPress={onContinue}
          />
        </>
      }
    >
      <BillIntro icon="wifi" title="Find your right data plan." description="We load available bundles from the provider, so you can compare data size, validity and price before paying." />
      <Section label="Phone number">
        <Field
          value={phone}
          onChangeText={t => { setPhone(t.replace(/[^\d+]/g, '')); setManualNet(null); }}
          placeholder="0801 234 5678"
          keyboardType="phone-pad"
          maxLength={11}
          accessibilityLabel="Phone number"
          error={attempted ? errors.phone : undefined}
          left={network ? <View style={{ marginRight: Space.md }}><NetworkLogo network={network} size={26} /></View> : undefined}
        />
      </Section>

      <Section label="Network" hint={detected && !manualNet ? `Detected ${detected} from the number.` : undefined}>
        <NetworkPicker value={network} onChange={setManualNet} />
        {attempted && errors.network && <Text style={[Type.caption, { color: Colors.red, marginTop: Space.sm }]}>{errors.network}</Text>}
      </Section>

      {!network ? (
        <View style={{ alignItems: 'center', paddingVertical: Space.xxl, gap: Space.sm }}>
          <Icon name="sim" size={28} color={colors.text3} />
          <Text style={[Type.caption, { color: colors.text3, textAlign: 'center' }]}>
            Enter a number or pick a network to see plans.
          </Text>
        </View>
      ) : (
        <Section label="Choose a plan">
          {fetching && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
              {[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} width="48.5%" height={92} radius={Radius.lg} />)}
            </View>
          )}

          {!!plansError && !fetching && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, borderRadius: Radius.lg, backgroundColor: colors.bg3 }}>
              <Icon name="alert" size={18} color={colors.text3} />
              <Text style={[Type.caption, { color: colors.text2, flex: 1 }]}>{plansError}</Text>
              <TouchableOpacity onPress={() => loadPlans(network)} accessibilityRole="button">
                <Text style={[Type.label, { color: Colors.gold }]}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {!fetching && tabs.length > 0 && (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Space.sm, paddingBottom: Space.md }}
              >
                {tabs.map(({ tab }) => {
                  const active = tab === activeTab;
                  return (
                    <TouchableOpacity
                      key={tab}
                      onPress={() => { hapticSelect(); setActiveTab(tab); }}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={{
                        paddingHorizontal: Space.lg, paddingVertical: 9, borderRadius: Radius.full,
                        backgroundColor: active ? colors.text : colors.bg3,
                      }}
                    >
                      <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 13, color: active ? colors.bg : colors.text2 }}>
                        {tab === 'Hot' ? 'Popular' : tab}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
                {visible.map((p, idx) => {
                  const { displaySize, duration } = parsePlanLabel(p.label);
                  return (
                    <OptionTile
                      key={`${p.code}-${idx}`}
                      selected={plan?.code === p.code}
                      onPress={() => setPlan(plan?.code === p.code ? null : p)}
                      title={displaySize || p.label.slice(0, 14)}
                      subtitle={duration || undefined}
                      a11yLabel={`${displaySize} ${duration} for ${p.amount} naira`}
                      style={{ width: '48.5%', minHeight: 92 }}
                      titleStyle={{ fontFamily: Fonts.lexend.extraBold, fontSize: 20, letterSpacing: -0.5 }}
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
      )}

      <Checkout
        checkout={checkout}
        summary={summary}
        balance={balance}
        execute={execute}
        onDone={() => { setPhone(''); setManualNet(null); setPlan(null); setAttempted(false); }}
      />
    </BillScreen>
  );
}
