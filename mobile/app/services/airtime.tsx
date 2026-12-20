/**
 * app/services/airtime.tsx
 * Phone number → network (auto-detected, tap to change) → amount → review → pay.
 */
import { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Fonts, Radius, Type, Space, formatNaira } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import {
  BillScreen, BillIntro, Section, Field, Chips, BalanceLine, PrimaryButton,
  useCheckout, Checkout, vtpassResult, phoneError,
} from '../../components/BillKit';
import {
  detectNetwork, callVtpass, AIRTIME_SID, NetworkLogo, NetworkPicker,
  FAVOURITES_KEY, MAX_FAVOURITES, type NetworkKey,
} from './_shared';

const PRESETS = [100, 200, 500, 1000, 2000, 5000];
const MIN_AMOUNT = 50;

export default function AirtimeScreen() {
  const { colors } = useTheme();
  const checkout = useCheckout();

  const [phone, setPhone]         = useState('');
  const [manualNet, setManualNet] = useState<NetworkKey | null>(null);
  const [amountText, setAmountText] = useState('');
  const [balance, setBalance]     = useState<number | null>(null);
  const [saved, setSaved]         = useState<string[]>([]);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    refreshBalance();
    AsyncStorage.getItem(FAVOURITES_KEY).then(raw => setSaved(raw ? JSON.parse(raw) : [])).catch(() => {});
  }, []);

  function refreshBalance() {
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }

  const digits    = phone.replace(/\D/g, '');
  const detected  = detectNetwork(digits);
  const network   = manualNet ?? detected;
  const amount    = parseInt(amountText.replace(/\D/g, ''), 10) || null;

  const errors = {
    phone:   phoneError(phone),
    network: network ? undefined : 'Choose the network for this number.',
    amount:  !amount ? 'Enter an amount.' : amount < MIN_AMOUNT ? `Minimum is ₦${MIN_AMOUNT}.` : undefined,
  };
  const valid = !errors.phone && !errors.network && !errors.amount;
  const short = balance !== null && amount !== null && amount > balance;

  function onContinue() {
    setAttempted(true);
    if (!valid || short) return;
    checkout.open();
  }

  async function persistSaved(next: string[]) {
    setSaved(next);
    await AsyncStorage.setItem(FAVOURITES_KEY, JSON.stringify(next)).catch(() => {});
  }

  const summary = useMemo(() => (valid && network && amount ? {
    title: `${network} Airtime`,
    amount,
    media: <NetworkLogo network={network} size={56} />,
    rows: [
      { label: 'Phone number', value: digits },
      { label: 'Network', value: network },
    ],
    payWith: 'SunPay wallet',
    fromWallet: true,
  } : null), [valid, network, amount, digits]);

  async function execute() {
    logger.transaction('Airtime initiated', { network, phone: digits, amount });
    const raw = await callVtpass({ service_id: AIRTIME_SID[network!], phone: digits, amount });
    const r = vtpassResult(raw, 'Airtime purchase failed. Please try again.');
    r.ok ? logger.transaction('Airtime success', { ref: r.reference }) : logger.error('Airtime failed', r.message);
    refreshBalance();
    return r;
  }

  function onDone() {
    const num = digits;
    setPhone(''); setAmountText(''); setManualNet(null); setAttempted(false);
    if (!saved.includes(num) && saved.length < MAX_FAVOURITES) {
      Alert.alert('Save this number?', `Save ${num} so you can pick it next time.`, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Save', onPress: () => persistSaved([num, ...saved].slice(0, MAX_FAVOURITES)) },
      ]);
    }
  }

  return (
    <BillScreen
      title="Airtime"
      balance={balance}
      footer={
        <>
          <BalanceLine balance={balance} amount={amount} />
          <PrimaryButton label={amount ? `Continue · ₦${formatNaira(amount, { kobo: false })}` : 'Continue'} onPress={onContinue} />
        </>
      }
    >
      <BillIntro icon="phone" title="Top up in seconds." description="Choose a network, enter the number and amount, then review your airtime purchase securely." />
      {saved.length > 0 && (
        <Section label="Saved numbers">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Space.sm }}>
            {saved.map(num => {
              const net = detectNetwork(num);
              const active = num === digits;
              return (
                <TouchableOpacity
                  key={num}
                  onPress={() => { setPhone(num); setManualNet(null); }}
                  onLongPress={() => Alert.alert('Remove number', `Remove ${num} from saved numbers?`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => persistSaved(saved.filter(n => n !== num)) },
                  ])}
                  activeOpacity={0.8}
                  accessibilityLabel={`Use saved number ${num}. Long press to remove.`}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 8,
                    paddingLeft: 8, paddingRight: 14, paddingVertical: 8, borderRadius: Radius.full,
                    backgroundColor: active ? Colors.goldDim : colors.bg3,
                    borderWidth: 1.5, borderColor: active ? Colors.gold : 'transparent',
                  }}
                >
                  {net ? <NetworkLogo network={net} size={22} /> : null}
                  <Text style={{ fontFamily: Fonts.lexend.semiBold, fontSize: 14, color: colors.text }}>{num}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Section>
      )}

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

      <Section
        label="Network"
        hint={detected && !manualNet ? `Detected ${detected} from the number. Tap another if you've ported.` : undefined}
      >
        <NetworkPicker value={network} onChange={setManualNet} />
        {attempted && errors.network && <Text style={[Type.caption, { color: Colors.red, marginTop: Space.sm }]}>{errors.network}</Text>}
      </Section>

      <Section label="Amount">
        <Field
          value={amountText ? `${Number(amountText).toLocaleString('en-NG')}` : ''}
          onChangeText={t => setAmountText(t.replace(/\D/g, ''))}
          placeholder="0"
          keyboardType="number-pad"
          accessibilityLabel="Amount in naira"
          error={attempted ? errors.amount : undefined}
          left={<Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 20, color: Colors.gold, marginRight: 6 }}>₦</Text>}
          style={{ fontSize: 22, fontFamily: Fonts.lexend.extraBold }}
        />
        <View style={{ marginTop: Space.md }}>
          <Chips
            options={PRESETS}
            value={amount && PRESETS.includes(amount) ? amount : null}
            onChange={v => setAmountText(String(v))}
            format={v => `₦${v.toLocaleString('en-NG')}`}
          />
        </View>
      </Section>

      <Checkout
        checkout={checkout}
        summary={summary}
        balance={balance}
        execute={execute}
        onDone={onDone}
      />
    </BillScreen>
  );
}

