import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import SunPaySecureSheet from '../../components/SunPaySecureSheet';
import { bills } from '../../lib/api';
import { hapticConfirm, hapticError, hapticSuccess } from '../../lib/haptics';

type Method = 'suncredits' | 'flutterwave' | 'crypto';

export default function BillPaymentScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<Record<string, string>>();
  const method = (params.method ?? 'suncredits') as Method;
  const amount = Number(params.amount ?? 0);
  const [quote, setQuote] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [secureVisible, setSecureVisible] = useState(false);
  const [secureMethod, setSecureMethod] = useState<Method>('suncredits');
  const [error, setError] = useState('');

  const title = params.billType === 'electricity' ? 'Review electricity' : 'Review subscription';
  const recipient = params.billType === 'electricity' ? `Meter ${params.billersCode}` : `IUC ${params.billersCode}`;

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true); setError('');
      try {
        const result = await bills.quote({
          service_type: params.billType === 'electricity' ? 'electricity' : 'cable_tv',
          service_id: params.service_id,
          phone_or_meter: params.billersCode,
          variation_code: params.variation_code || undefined,
          billers_code: params.billersCode,
          amount_ngn: amount,
          pay_method: method,
          crypto_currency: method === 'crypto' ? 'USDT' : undefined,
        });
        if (!result || result.error) throw new Error(result?.error || 'We could not prepare this payment.');
        if (active) setQuote(result);
      } catch (e: any) {
        if (active) { setError(e?.message ?? 'We could not prepare this payment.'); hapticError(); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  async function completeSunCredits() {
    if (!quote?.order_ref) return;
    setPaying(true); setError('');
    try {
      const result = await bills.payWithSunCredits(quote.order_ref);
      if (result?.error) throw new Error(result.error);
      hapticSuccess();
      Alert.alert(
        result?.status === 'pending' ? 'Still processing' : 'Payment complete',
        result?.status === 'pending'
          ? 'Your payment is still being confirmed. We’ll keep checking it for you.'
          : 'Your service has been paid successfully.',
        [{ text: 'Done', onPress: () => router.replace('/(tabs)/history') }],
      );
    } catch (e: any) {
      hapticError();
      setError(e?.message ?? 'We could not complete this payment.');
    } finally {
      setPaying(false);
    }
  }

  async function completeFlutterwave() {
    if (!quote?.order_ref) return;
    setPaying(true); setError('');
    try {
      const result = await bills.initiateFlutterwave(quote.order_ref);
      if (result?.error || !result?.link) throw new Error(result?.error || 'We could not start secure checkout.');
      const supported = await Linking.canOpenURL(result.link);
      if (!supported) throw new Error('This device could not open secure checkout.');
      await Linking.openURL(result.link);
    } catch (e: any) {
      hapticError();
      setError(e?.message ?? 'We could not start secure checkout.');
    } finally {
      setPaying(false);
    }
  }

  async function completeCrypto() {
    if (!quote?.order_ref) return;
    setPaying(true); setError('');
    try {
      const result = await bills.initiateCrypto(quote.order_ref);
      if (result?.error || (!result?.payment_url && !result?.address)) {
        throw new Error(result?.error || 'We could not start crypto checkout.');
      }
      hapticSuccess();
      if (result?.payment_url) {
        const supported = await Linking.canOpenURL(result.payment_url);
        if (!supported) throw new Error('This device could not open crypto checkout.');
        await Linking.openURL(result.payment_url);
      } else {
        Alert.alert('Send crypto', `Send exactly ${result.crypto_amount ?? ''} ${result.currency ?? 'crypto'} to the address shown in your crypto payment screen. Your bill will be fulfilled automatically after confirmation.`);
      }
    } catch (e: any) {
      hapticError();
      setError(e?.message ?? 'We could not start crypto checkout.');
    } finally {
      setPaying(false);
    }
  }

  function handlePay() {
    hapticConfirm();
    setSecureMethod(method);
    setSecureVisible(true);
  }

  function confirmSecurePayment() {
    setSecureVisible(false);
    if (secureMethod === 'suncredits') void completeSunCredits();
    else if (secureMethod === 'flutterwave') void completeFlutterwave();
    else void completeCrypto();
  }

  const s = styles(colors);
  const methodLabel = method === 'suncredits' ? 'SunCredits' : method === 'flutterwave' ? 'Bank / Card' : 'Crypto';

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.back} onPress={() => router.back()}><Icon name="chevron-left" size={20} color={colors.text} /></TouchableOpacity>
        <Text style={s.headerTitle}>Secure checkout</Text>
        <View style={s.back} />
      </View>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.brandRow}><View style={s.sun}><Icon name="sun" size={16} color="#000" /></View><Text style={s.brand}>SunPay Secure</Text></View>
        <Text style={s.title}>{title}</Text>
        <Text style={[s.sub, { color: colors.text2 }]}>Check the details before money moves. We verify the bill account first.</Text>

        {loading ? <View style={s.loading}><ActivityIndicator color={Colors.gold} /><Text style={[s.loadingText, { color: colors.text2 }]}>Preparing your secure payment…</Text></View> : error && !quote ? (
          <View style={s.error}><Icon name="alert" size={15} color={Colors.red} /><Text style={s.errorText}>{error}</Text></View>
        ) : (
          <>
            <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Row label="Account" value={recipient} colors={colors} s={s} />
              <Row label="Verified name" value={quote?.verified_name || 'Verified by provider'} colors={colors} s={s} />
              <Row label="Delivery phone" value={params.phone} colors={colors} s={s} />
              <View style={s.divider} />
              <Row label="You pay" value={`₦${amount.toLocaleString('en-NG')}`} strong colors={colors} s={s} />
              <Row label="Payment method" value={methodLabel} colors={colors} s={s} />
            </View>

            {method === 'crypto' && quote?.locked_rate ? <View style={[s.rate, { backgroundColor: colors.bg3 }]}><Text style={[s.rateText, { color: colors.text2 }]}>Live crypto rate locked for this quote.</Text></View> : null}

            {error ? <View style={s.error}><Icon name="alert" size={15} color={Colors.red} /><Text style={s.errorText}>{error}</Text></View> : null}

            <Text style={[s.note, { color: colors.text3 }]}>If anything fails before the service is fulfilled, SunPay keeps the payment state clear and your transaction traceable.</Text>

            <TouchableOpacity style={[s.primary, { opacity: paying ? .65 : 1 }]} onPress={handlePay} disabled={paying}>
              {paying ? <ActivityIndicator color="#000" /> : <Text style={s.primaryText}>{method === 'suncredits' ? `Pay ₦${amount.toLocaleString('en-NG')}` : `Continue with ${methodLabel}`}</Text>}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      <SunPaySecureSheet
        visible={secureVisible}
        amount={amount}
        recipient={quote?.verified_name || recipient}
        onClose={() => setSecureVisible(false)}
        onDecline={() => setSecureVisible(false)}
        onConfirm={confirmSecurePayment}
      />
    </View>
  );
}

function Row({ label, value, strong, colors, s }: any) {
  return <View style={s.row}><Text style={[s.label, { color: colors.text3 }]}>{label}</Text><Text style={[s.value, { color: colors.text }, strong && s.strong]} numberOfLines={2}>{value}</Text></View>;
}

const styles = (colors: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingTop: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg3 },
  headerTitle: { fontFamily: Fonts.lexend.bold, fontSize: 14, color: colors.text },
  scroll: { padding: 20, paddingBottom: 48 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22 },
  sun: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold },
  brand: { color: colors.text, fontFamily: Fonts.lexend.bold, fontSize: 12 },
  title: { color: colors.text, fontFamily: Fonts.lexend.extraBold, fontSize: 29, letterSpacing: -.7, marginTop: 18 },
  sub: { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 24 },
  loading: { alignItems: 'center', paddingVertical: 64, gap: 12 },
  loadingText: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 8 },
  label: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  value: { flex: 1, textAlign: 'right', fontFamily: Fonts.lexend.semiBold, fontSize: 12 },
  strong: { fontFamily: Fonts.lexend.extraBold, fontSize: 17 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
  rate: { borderRadius: 14, padding: 12, marginTop: 12 },
  rateText: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  note: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 16, marginTop: 18 },
  error: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, backgroundColor: Colors.redDim, padding: 12, borderRadius: 14 },
  errorText: { flex: 1, color: Colors.red, fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 16 },
  primary: { marginTop: 20, minHeight: 54, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold },
  primaryText: { color: '#000', fontFamily: Fonts.lexend.extraBold, fontSize: 13 },
});
