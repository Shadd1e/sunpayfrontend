/**
 * app/services/electricity.tsx
 * Provider → meter type → meter number → amount → token phone → pay with → review → pay.
 */
import { useEffect, useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Type, Space, formatNaira } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { wallet } from '../../lib/api';
import { logger } from '../../lib/logger';
import {
  BillScreen, BillIntro, Section, Field, Chips, Segmented, BalanceLine, PrimaryButton, OptionTile,
  useCheckout, Checkout, vtpassResult, phoneError,
} from '../../components/BillKit';
import { callVtpass, DISCOS, BillPaymentPicker, billMethodLabel, type BillPayMethod } from './_shared';

const PRESETS = [1000, 2000, 5000, 10000, 20000];
const MIN_AMOUNT = 1000;

export default function ElectricityScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const checkout = useCheckout();

  const [disco, setDisco]         = useState(DISCOS[0]);
  const [meterType, setMeterType] = useState<'prepaid' | 'postpaid'>('prepaid');
  const [meter, setMeter]         = useState('');
  const [amountText, setAmountText] = useState('');
  const [phone, setPhone]         = useState('');
  const [payMethod, setPayMethod] = useState<BillPayMethod>('suncredits');
  const [balance, setBalance]     = useState<number | null>(null);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => { refreshBalance(); }, []);
  function refreshBalance() {
    wallet.get().then(({ data }) => { if (data) setBalance(data.balance); }).catch(() => {});
  }

  const meterDigits = meter.replace(/\D/g, '');
  const phoneDigits = phone.replace(/\D/g, '');
  const amount = parseInt(amountText, 10) || null;
  const fromWallet = payMethod === 'suncredits';

  const errors = {
    meter:  meterDigits.length < 10 ? 'Meter numbers are at least 10 digits.' : undefined,
    amount: !amount ? 'Enter an amount.' : amount < MIN_AMOUNT ? `Minimum is ₦${MIN_AMOUNT.toLocaleString('en-NG')}.` : undefined,
    phone:  phoneError(phone),
  };
  const valid = !errors.meter && !errors.amount && !errors.phone;
  const short = fromWallet && balance !== null && amount !== null && amount > balance;

  function onContinue() {
    setAttempted(true);
    if (!valid || short) return;
    checkout.open();
  }

  const summary = useMemo(() => (valid && amount ? {
    title: `${disco.sub} Electricity (${disco.label})`,
    amount,
    media: (
      <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: Colors.goldDim, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="bulb" size={26} color={Colors.gold} />
      </View>
    ),
    rows: [
      { label: 'Meter number', value: meterDigits },
      { label: 'Meter type', value: meterType === 'prepaid' ? 'Prepaid' : 'Postpaid' },
      { label: meterType === 'prepaid' ? 'Token sent to' : 'Receipt sent to', value: phoneDigits },
    ],
    payWith: billMethodLabel(payMethod),
    fromWallet,
    confirmLabel: fromWallet ? undefined : `Continue to ${billMethodLabel(payMethod).toLowerCase()}`,
  } : null), [valid, amount, disco, meterDigits, meterType, phoneDigits, payMethod]);

  async function execute() {
    if (!fromWallet) {
      router.push({
        pathname: payMethod === 'flutterwave' ? '/bill-pay/flutterwave' : '/bill-pay/crypto',
        params: {
          billType: 'electricity', service_id: disco.id, amount: String(amount),
          billersCode: meterDigits, variation_code: meterType, phone: phoneDigits,
        },
      });
      return null;
    }
    logger.transaction('Electricity initiated', { disco: disco.id, meter: meterDigits, amount, type: meterType });
    const raw = await callVtpass({
      service_id: disco.id, phone: phoneDigits, amount, billersCode: meterDigits, variation_code: meterType,
    });
    const r = vtpassResult(raw, 'Electricity purchase failed. Please try again.');
    r.ok ? logger.transaction('Electricity success', { ref: r.reference }) : logger.error('Electricity failed', r.message);
    refreshBalance();
    return r;
  }

  return (
    <BillScreen
      title="Electricity"
      balance={balance}
      footer={
        <>
          <BalanceLine balance={balance} amount={amount} show={fromWallet} />
          <PrimaryButton label={amount ? `Continue · ₦${formatNaira(amount, { kobo: false })}` : 'Continue'} onPress={onContinue} />
        </>
      }
    >
      <BillIntro icon="bulb" title="Keep the lights on." description="Pay electricity bills in a few simple steps. Choose your provider, enter your meter details and review everything before you pay." />
      <Section label="Provider">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
          {DISCOS.map(d => (
            <OptionTile
              key={d.id}
              selected={disco.id === d.id}
              onPress={() => setDisco(d)}
              title={d.sub}
              subtitle={d.label}
              a11yLabel={`${d.sub} Electricity, ${d.label}`}
              style={{ width: '48.5%' }}
            />
          ))}
        </View>
      </Section>

      <Section label="Meter type">
        <Segmented
          value={meterType}
          onChange={setMeterType}
          options={[{ value: 'prepaid', label: 'Prepaid' }, { value: 'postpaid', label: 'Postpaid' }]}
        />
      </Section>

      <Section label="Meter number">
        <Field
          value={meter}
          onChangeText={t => setMeter(t.replace(/\D/g, ''))}
          placeholder="e.g. 45012345678"
          keyboardType="number-pad"
          maxLength={13}
          accessibilityLabel="Meter number"
          error={attempted ? errors.meter : undefined}
        />
      </Section>

      <Section label="Amount">
        <Field
          value={amountText ? Number(amountText).toLocaleString('en-NG') : ''}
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

      <Section
        label={meterType === 'prepaid' ? 'Phone number for your token' : 'Phone number for your receipt'}
        hint={meterType === 'prepaid' ? 'We’ll also show the token on screen after payment.' : undefined}
      >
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
        onDone={() => { setMeter(''); setAmountText(''); setAttempted(false); }}
      />
    </BillScreen>
  );
}
