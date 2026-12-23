import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { WebView } from 'react-native-webview';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import SunPaySecureSheet from '../../components/SunPaySecureSheet';
import { useSecurityGate } from '../../components/SecurityGate';
import { bills } from '../../lib/api';
import { hapticConfirm, hapticError, hapticSuccess } from '../../lib/haptics';
import { parseCheckoutReturn, WEB_URL, type CheckoutOutcome } from '../../lib/checkout';

type Method = 'suncredits' | 'flutterwave' | 'crypto';

type CryptoDeposit = {
  address: string;
  crypto_amount?: string | number;
  currency?: string;
  expires_at?: string;
};

export default function BillPaymentScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<Record<string, string>>();
  const method = (params.method ?? 'suncredits') as Method;
  const amount = Number(params.amount ?? 0);
  const [quote, setQuote] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const securityGate = useSecurityGate();
  const [secureVisible, setSecureVisible] = useState(false);
  const [secureMethod, setSecureMethod] = useState<Method>('suncredits');
  const [error, setError] = useState('');
  const [cryptoDeposit, setCryptoDeposit] = useState<CryptoDeposit | null>(null);
  const [copied, setCopied] = useState<'address' | 'amount' | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const returnedRef = useRef(false);

  const title = params.billType === 'electricity' ? 'Review electricity' : 'Review subscription';
  const recipient = params.billType === 'electricity' ? `Meter ${params.billersCode}` : `IUC ${params.billersCode}`;

  useEffect(() => {
    let active = true;

    // Breet is deliberately isolated from the rest of SunPay for this build.
    // Do not request a bill quote or call any crypto Edge Function while the
    // crypto provider is unavailable. Wallet, bank/card and other app flows
    // continue to work independently.
    if (method === 'crypto') {
      setLoading(false);
      setQuote(null);
      setError('Crypto payments are temporarily unavailable. We are experiencing downtime with our crypto payment provider. Please try again later. Your other SunPay services remain available.');
      return () => { active = false; };
    }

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
      const result = await securityGate.run(answer => bills.payWithSunCredits(quote.order_ref, answer));
      if (!result) return; // cancelled at the security prompt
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
      // Checkout opens inside the app so we can see how it ended.
      returnedRef.current = false;
      setCheckoutUrl(result.link);
    } catch (e: any) {
      hapticError();
      setError(e?.message ?? 'We could not start secure checkout.');
    } finally {
      setPaying(false);
    }
  }

  // ─── Flutterwave checkout (inside the app) ───────────
  function goToHistory() {
    router.replace('/(tabs)/history');
  }

  function onCheckoutReturn(outcome: CheckoutOutcome) {
    if (returnedRef.current) return;
    returnedRef.current = true;
    setCheckoutUrl(null);
    if (outcome === 'success' || outcome === 'unknown') {
      // This app never marks a bill as paid. The server confirms it after Flutterwave
      // reports the charge, and the result shows up in History.
      hapticSuccess();
      Alert.alert(
        outcome === 'success' ? 'Payment received' : 'Waiting for confirmation',
        'Your bill is being processed. You can follow it in History.',
        [{ text: 'Done', onPress: goToHistory }],
      );
    } else if (outcome === 'cancelled') {
      setError('You cancelled the payment, so nothing was charged.');
    } else {
      hapticError();
      setError("The payment didn't go through. Try again, and contact support from your profile if you were charged.");
    }
  }

  function handleCheckoutRequest(req: { url: string; isTopFrame?: boolean }) {
    const topFrame = req.isTopFrame !== false;
    const outcome = topFrame ? parseCheckoutReturn(req.url) : null;
    if (outcome) {
      onCheckoutReturn(outcome);
      return false;
    }
    if (WEB_URL.test(req.url)) return true;
    // Links to other apps (e.g. a bank app) open only when the checkout page itself asks; never sunpay://.
    if (topFrame && !/^sunpay:/i.test(req.url)) Linking.openURL(req.url).catch(() => {});
    return false;
  }

  function onCheckoutLoadError() {
    if (returnedRef.current) return;
    returnedRef.current = true;
    setCheckoutUrl(null);
    Alert.alert(
      'Payment page unavailable',
      'The payment page stopped loading. If you were charged, your bill will be paid automatically and show in History.',
      [{ text: 'Stay here', style: 'cancel' }, { text: 'Go to History', onPress: goToHistory }],
    );
  }

  function leaveCheckout() {
    Alert.alert(
      'Leave checkout?',
      'If you have already paid, your bill will still be paid automatically and show in History.',
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: () => {
            returnedRef.current = true;
            setCheckoutUrl(null);
          },
        },
      ],
    );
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
        // No hosted checkout page: show the deposit address in-app.
        setCryptoDeposit({
          address: String(result.address),
          crypto_amount: result.crypto_amount,
          currency: result.currency ?? 'USDT',
          expires_at: result.expires_at,
        });
      }
    } catch (e: any) {
      hapticError();
      setError(e?.message ?? 'We could not start crypto checkout.');
    } finally {
      setPaying(false);
    }
  }

  async function copyValue(kind: 'address' | 'amount', value: string) {
    await Clipboard.setStringAsync(value);
    hapticSuccess();
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  }

  function finishCryptoDeposit() {
    setCryptoDeposit(null);
    Alert.alert(
      'Waiting for confirmation',
      'Once the network confirms your transfer, your bill is paid automatically. You can follow it in History.',
      [{ text: 'Done', onPress: () => router.replace('/(tabs)/history') }],
    );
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

      {securityGate.prompt}

      <SunPaySecureSheet
        visible={secureVisible}
        amount={amount}
        recipient={quote?.verified_name || recipient}
        onClose={() => setSecureVisible(false)}
        onDecline={() => setSecureVisible(false)}
        onConfirm={confirmSecurePayment}
      />

      <Modal visible={!!checkoutUrl} animationType="slide" onRequestClose={leaveCheckout}>
        <View style={s.root}>
          <View style={s.header}>
            <TouchableOpacity style={s.back} onPress={leaveCheckout} accessibilityRole="button" accessibilityLabel="Close checkout">
              <Icon name="chevron-left" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={s.headerTitle}>Secure payment</Text>
            <View style={s.back} />
          </View>
          <Text style={[s.note, { color: colors.text3, marginHorizontal: 20, marginBottom: 10 }]}>
            Paying ₦{amount.toLocaleString('en-NG')} by Bank / Card · Secure payment by Flutterwave
          </Text>
          <View style={s.webWrap}>
            {checkoutUrl ? (
              <WebView
                source={{ uri: checkoutUrl }}
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={handleCheckoutRequest}
                setSupportMultipleWindows={false}
                startInLoadingState
                renderLoading={() => (
                  <View style={s.webLoading}>
                    <ActivityIndicator color={Colors.gold} size="large" />
                    <Text style={[s.loadingText, { color: colors.text2 }]}>Loading payment…</Text>
                  </View>
                )}
                onError={onCheckoutLoadError}
                style={s.web}
              />
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={!!cryptoDeposit} transparent animationType="slide" onRequestClose={() => setCryptoDeposit(null)}>
        <View style={s.overlay}>
          <View style={[s.sheet, { backgroundColor: colors.card }]}>
            <View style={s.handle} />
            <View style={s.depositIcon}><Icon name="bitcoin" size={20} color="#000" /></View>
            <Text style={s.sheetTitle}>Send {cryptoDeposit?.currency ?? 'crypto'}</Text>
            <Text style={[s.sheetSub, { color: colors.text2 }]}>
              Send exactly this amount to the address below, on the {cryptoDeposit?.currency ?? 'correct'} network. Sending a different amount or coin can delay or lose your payment.
            </Text>

            {cryptoDeposit?.crypto_amount != null ? (
              <View style={[s.depositBox, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
                <Text style={[s.label, { color: colors.text3 }]}>Amount</Text>
                <View style={s.depositRow}>
                  <Text style={[s.depositValue, { color: colors.text }]} selectable>{String(cryptoDeposit.crypto_amount)} {cryptoDeposit.currency}</Text>
                  <TouchableOpacity style={s.copyBtn} onPress={() => copyValue('amount', String(cryptoDeposit.crypto_amount))}>
                    <Icon name={copied === 'amount' ? 'check' : 'copy'} size={15} color={Colors.gold} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <View style={[s.depositBox, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <Text style={[s.label, { color: colors.text3 }]}>Deposit address</Text>
              <View style={s.depositRow}>
                <Text style={[s.depositAddress, { color: colors.text }]} selectable>{cryptoDeposit?.address}</Text>
                <TouchableOpacity style={s.copyBtn} onPress={() => cryptoDeposit && copyValue('address', cryptoDeposit.address)}>
                  <Icon name={copied === 'address' ? 'check' : 'copy'} size={15} color={Colors.gold} />
                </TouchableOpacity>
              </View>
            </View>

            {cryptoDeposit?.expires_at ? (
              <Text style={[s.note, { color: colors.text3, marginTop: 4 }]}>
                Send before {new Date(cryptoDeposit.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Payments after this rate lock expires are held for manual review.
              </Text>
            ) : null}

            <TouchableOpacity style={s.primary} onPress={finishCryptoDeposit}>
              <Text style={s.primaryText}>I've sent it</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.secondary} onPress={() => setCryptoDeposit(null)}>
              <Text style={[s.secondaryText, { color: colors.text3 }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  secondary: { alignItems: 'center', paddingVertical: 14 },
  secondaryText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  overlay: { flex: 1, backgroundColor: 'rgba(8,11,17,0.62)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28 },
  handle: { width: 38, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.45, alignSelf: 'center', marginBottom: 18 },
  depositIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  sheetTitle: { color: colors.text, fontFamily: Fonts.lexend.extraBold, fontSize: 19 },
  sheetSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 16 },
  depositBox: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  depositRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  depositValue: { flex: 1, fontFamily: Fonts.lexend.extraBold, fontSize: 17 },
  depositAddress: { flex: 1, fontFamily: Fonts.lexend.semiBold, fontSize: 13, lineHeight: 19 },
  webWrap: { flex: 1, marginHorizontal: 16, marginBottom: 24, borderRadius: 18, overflow: 'hidden', backgroundColor: '#fff' },
  web: { flex: 1, backgroundColor: '#fff' },
  webLoading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.bg },
  copyBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.goldDim },
});
