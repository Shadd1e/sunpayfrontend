import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
  ScrollView, ActivityIndicator, TextInput, Alert, Modal, BackHandler, Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radius, Shadow, formatNaira } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { security, topup, topupOutcome } from '../lib/api';
import { parseCheckoutReturn, WEB_URL, type CheckoutOutcome } from '../lib/checkout';
import Icon from '../components/Icon';
import { fmtFull } from '../components/ReceiptModal';
import { hapticConfirm, hapticSuccess, hapticError } from '../lib/haptics';
import { useSecurityGate } from '../components/SecurityGate';

const AMOUNTS = ['₦1,000', '₦5,000', '₦10,000', '₦20,000', '₦50,000', '₦100,000'];

// Shown once, the first time a user tops up, as an optional extra
// security layer on the account (alongside NIN/BVN in Tier 2).
// ─── How the screen moves ────────────────────────────────────────────────────
//  form → hosted checkout or deposit instructions → confirming → success
//                                   ↘ failed        ↘ pending (still waiting)
type Phase = 'form' | 'checkout' | 'deposit' | 'confirming' | 'success' | 'failed' | 'pending';
type Outcome = CheckoutOutcome;
type PendingKind = 'closed' | 'timeout' | 'neterror' | 'loaderror' | 'restored';
type Receipt = { amount: number; reference: string | null; balance: number | null; createdAt: string };
type FundingMethod = 'bank' | 'crypto';
type CryptoDeposit = { address: string; cryptoAmount?: string | number; currency: string; expiresAt?: string };

const POLL_MS = 3000;
const POLL_MAX_MS = 8000;              // polling slows down gradually up to this
const MAX_POLL_ERRORS = 5;             // consecutive failed status checks before we stop and say so
const CONFIRM_AFTER_RETURN_MS = 90_000; // Provider returned success: wait for the webhook
const RECHECK_MS = 45_000;              // user pressed "Check again"

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export default function TopUpScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [phase, setPhase]                 = useState<Phase>('form');
  const [selectedAmount, setSelectedAmount] = useState('₦5,000');
  const [typedAmount, setTypedAmount]     = useState('');
  const [isTyping, setIsTyping]           = useState(false);
  const [starting, setStarting]           = useState(false);
  const [checkoutUrl, setCheckoutUrl]     = useState<string | null>(null);
  const [fundingMethod, setFundingMethod] = useState<FundingMethod>('bank');
  const [cryptoDeposit, setCryptoDeposit] = useState<CryptoDeposit | null>(null);
  const [addressCopied, setAddressCopied] = useState(false);
  const [receipt, setReceipt]             = useState<Receipt | null>(null);
  const [failMsg, setFailMsg]             = useState('');
  const [pendingKind, setPendingKind]     = useState<PendingKind>('timeout');

  // ─── First-topup security question ───────────────────
  const securityGate = useSecurityGate();
  const [securityQuestionSet, setSecurityQuestionSet] = useState<boolean | null>(null); // null = unknown
  const [showSecurityModal, setShowSecurityModal]     = useState(false);
  const [selectedQuestion, setSelectedQuestion]       = useState<number | null>(null);
  const [securityQuestions, setSecurityQuestions]     = useState<{ id: number; question: string }[]>([]);
  const [securityAnswer, setSecurityAnswer]           = useState('');
  const [savingSecurity, setSavingSecurity]           = useState(false);

  const amountInputRef = useRef<TextInput>(null);
  const slideAnim = useRef(new Animated.Value(60)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const popAnim   = useRef(new Animated.Value(0)).current;

  // Bookkeeping for the confirmation step
  const alive            = useRef(true);
  const runId            = useRef(0);
  const startingRef      = useRef(false);
  const returnedRef      = useRef(false);
  const amountRef        = useRef(0);
  const baselineCreated  = useRef<string | null>(null);

  useEffect(() => {
    alive.current = true;
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]).start();

    security.getSecurityQuestions()
      .then(list => {
        setSecurityQuestions(list);
        setSelectedQuestion(list[0]?.id ?? null);
      })
      .catch(() => {});
    security.hasSecurityQuestion()
      .then(setSecurityQuestionSet)
      .catch(() => setSecurityQuestionSet(null)); // can't tell → don't interrupt the payment

    return () => { alive.current = false; };
  }, []);

  // Result icon pops in when a final screen appears
  useEffect(() => {
    if (phase === 'success' || phase === 'failed' || phase === 'pending') {
      popAnim.setValue(0);
      Animated.spring(popAnim, { toValue: 1, tension: 40, friction: 6, useNativeDriver: true }).start();
    }
  }, [phase]);

  const numericAmount = useMemo(() => {
    if (typedAmount) return parseInt(typedAmount, 10) || 0;
    return parseInt(selectedAmount.replace(/[₦,]/g, ''), 10) || 0;
  }, [typedAmount, selectedAmount]);

  const isAmountValid = numericAmount >= 100 && numericAmount <= 1_000_000;

  const amountError = useMemo(() => {
    if (!typedAmount) return '';
    if (numericAmount < 100)       return 'Minimum is ₦100';
    if (numericAmount > 1_000_000) return 'Maximum is ₦1,000,000';
    return '';
  }, [numericAmount, typedAmount]);

  // ─── Final states ────────────────────────────────────
  const finishSuccess = (r: Receipt) => {
    hapticSuccess();
    topup.clearPending();
    setReceipt(r);
    setPhase('success');
  };

  const finishFailed = (message: string) => {
    hapticError();
    topup.clearPending();
    setFailMsg(message);
    setPhase('failed');
  };

  /**
   * Waits for the server to confirm the top-up. Looks for a new top-up
   * transaction (written by the webhook) with a gradually slower poll. The
   * wallet balance is deliberately NOT used as proof of payment: an incoming
   * transfer or refund of the same size would look identical. If the status
   * check keeps failing we stop and say so instead of spinning silently.
   */
  const runConfirm = useCallback(async (maxMs: number, timeoutKind: PendingKind = 'timeout') => {
    const id = ++runId.current;
    const current = () => alive.current && runId.current === id;
    const deadline = Date.now() + maxMs;
    let delay = POLL_MS;
    let errors = 0;
    setPhase('confirming');

    while (current()) {
      const { tx, failed } = await topup.findNewTopup(baselineCreated.current);
      if (!current()) return;

      if (failed) {
        errors += 1;
        if (errors >= MAX_POLL_ERRORS) {
          setPendingKind('neterror');
          setPhase('pending');
          return;
        }
      } else {
        errors = 0;
        if (tx) {
          const outcome = topupOutcome(tx.status);
          if (outcome === 'success') {
            finishSuccess({
              amount: Number(tx.amount) || amountRef.current,
              reference: tx.reference ?? null,
              balance: tx.balance_after ?? null,
              createdAt: tx.created_at,
            });
            return;
          }
          if (outcome === 'failed') {
            finishFailed('The payment was declined, so no SunCredits were added.');
            return;
          }
          // 'pending' → keep waiting
        }
      }

      if (Date.now() >= deadline) {
        setPendingKind(timeoutKind);
        setPhase('pending');
        return;
      }
      await sleep(delay);
      delay = Math.min(Math.round(delay * 1.3), POLL_MAX_MS);
    }
  }, []);

  // If the app was closed while a payment was in progress, pick it up again
  // the next time the top-up screen opens.
  useEffect(() => {
    topup.loadPending().then(p => {
      if (!p || !alive.current || startingRef.current) return;
      baselineCreated.current = p.baselineCreated;
      amountRef.current = p.amount;
      returnedRef.current = true;
      runConfirm(8_000, 'restored');
    }).catch(() => {});
  }, []);

  // ─── Start a payment ─────────────────────────────────
  const startPayment = async () => {
    if (!isAmountValid || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    hapticConfirm();
    try {
      // Snapshot the server's view first, so confirmation only has to look for
      // something newer than this. If the lookup fails we stop: guessing with the
      // device clock could hide the new top-up behind a wrong phone time.
      let created: string | null;
      try {
        created = await topup.latestCreatedAt();
      } catch {
        hapticError();
        Alert.alert('Could not start payment', 'We could not reach your account. Check your connection and try again.');
        return;
      }
      baselineCreated.current = created;
      amountRef.current = numericAmount;

      if (fundingMethod === 'crypto') {
        const res = await topup.startCrypto(numericAmount);
        if (!res.payment_url && !res.address) {
          hapticError();
          Alert.alert('Could not start crypto payment', res.error ?? 'Please try again.');
          return;
        }
        await topup.savePending({ amount: numericAmount, baselineCreated: created });
        returnedRef.current = false;
        if (res.payment_url) {
          setCheckoutUrl(res.payment_url);
          setPhase('checkout');
        } else if (res.address) {
          setCryptoDeposit({ address: res.address, cryptoAmount: res.crypto_amount, currency: res.currency ?? 'USDT', expiresAt: res.expires_at });
          setAddressCopied(false);
          setPhase('deposit');
        }
      } else {
        const res = await securityGate.run(answer => topup.start(numericAmount, answer));
        if (!res) return; // cancelled at the security prompt
        if (!res.link) {
          hapticError();
          Alert.alert('Could not start payment', res.error ?? 'Please try again.');
          return;
        }
        await topup.savePending({ amount: numericAmount, baselineCreated: created });
        returnedRef.current = false;
        setCheckoutUrl(res.link);
        setPhase('checkout');
      }
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  // Entry point for the pay button. First-time top-up users are asked
  // to set an optional security question before the payment proceeds.
  const handlePay = () => {
    if (!isAmountValid) return;
    if (securityQuestionSet === false && securityQuestions.length > 0) {
      setShowSecurityModal(true);
      return;
    }
    startPayment();
  };

  const handleSaveSecurityQuestion = async () => {
    if (selectedQuestion === null || !securityAnswer.trim()) {
      Alert.alert('Answer required', 'Please provide an answer to your chosen question.');
      return;
    }
    setSavingSecurity(true);
    try {
      await security.setSecurityQuestion(selectedQuestion, securityAnswer);
      setSecurityQuestionSet(true);
      setShowSecurityModal(false);
      setSecurityAnswer('');
      startPayment();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
    } finally {
      setSavingSecurity(false);
    }
  };

  const handleSkipSecurityQuestion = () => {
    setShowSecurityModal(false);
    setSecurityAnswer('');
    startPayment();
  };

  // ─── Hosted checkout (Flutterwave or Breet) ───────────
  const onCheckoutReturn = (outcome: Outcome) => {
    if (returnedRef.current) return;
    returnedRef.current = true;
    if (outcome === 'success') {
      runConfirm(CONFIRM_AFTER_RETURN_MS);
    } else if (outcome === 'unknown') {
      // Returned without a status: don't assume anything, ask the server.
      runConfirm(RECHECK_MS);
    } else if (outcome === 'cancelled') {
      finishFailed('You cancelled the payment, so nothing was charged.');
    } else {
      finishFailed("The payment didn't go through. Try again, and contact support from your profile if you were charged.");
    }
  };

  // Every navigation inside hosted checkout passes through here. The return page is
  // handled in-app and web pages stay in the WebView. Links to other apps (for
  // example a bank app) are handed to the phone only when they come from the
  // checkout page itself, and never for SunPay's own sunpay:// links.
  const handleShouldStart = (req: { url: string; isTopFrame?: boolean }) => {
    const topFrame = req.isTopFrame !== false;
    const outcome = topFrame ? parseCheckoutReturn(req.url) : null;
    if (outcome) {
      onCheckoutReturn(outcome);
      return false;
    }
    if (WEB_URL.test(req.url)) return true;
    if (topFrame && !/^sunpay:/i.test(req.url)) {
      Linking.openURL(req.url).catch(() => {});
    }
    return false;
  };

  // The payment page failed to load. The customer may or may not have been
  // charged, so don't say "failed": send them to the pending screen.
  const onCheckoutLoadError = () => {
    if (returnedRef.current) return;
    returnedRef.current = true;
    setPendingKind('loaderror');
    setPhase('pending');
  };

  const leaveCheckout = () => {
    Alert.alert(
      'Leave checkout?',
      'If you have already paid, your wallet balance will still update automatically after confirmation.',
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: () => {
            returnedRef.current = true;
            setPendingKind('closed');
            setPhase('pending');
          },
        },
      ],
    );
  };

  // Android back button: confirm while paying, ignore while confirming.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'checkout') { leaveCheckout(); return true; }
      if (phase === 'deposit') { setPendingKind('closed'); setPhase('pending'); return true; }
      if (phase === 'confirming') return true;
      return false;
    });
    return () => sub.remove();
  }, [phase]);

  // ─── Amount input handlers ───────────────────────────
  const handleChipPress = (a: string) => {
    setSelectedAmount(a);
    setTypedAmount('');
    setIsTyping(false);
  };

  const handleAmountTap = () => {
    setIsTyping(true);
    setTimeout(() => amountInputRef.current?.focus(), 60);
  };

  const handleTypedChange = (text: string) => {
    setTypedAmount(text.replace(/[^0-9]/g, ''));
  };

  const handleAmountBlur = () => {
    if (!typedAmount || numericAmount < 100) {
      setIsTyping(false);
      setTypedAmount('');
    }
  };

  const s = styles(colors);
  const naira = (n: number) => `₦${formatNaira(n, { kobo: false })}`;

  const headerTitle =
    phase === 'checkout'   ? (fundingMethod === 'crypto' ? 'Crypto payment' : 'Secure payment')
    : phase === 'deposit'    ? 'Send crypto'
    : phase === 'confirming' ? 'Confirming payment'
    : phase === 'success'    ? 'Payment received'
    : phase === 'failed'     ? 'Payment failed'
    : phase === 'pending'    ? 'Payment status'
    : 'Top Up Sun Balance';

  // ─── Screens ─────────────────────────────────────────
  const renderForm = () => (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={s.scroll}
      keyboardShouldPersistTaps="handled"
    >
      {/* Amount display card */}
      <TouchableOpacity
        style={[s.amountDisplay, { backgroundColor: colors.card, borderColor: isTyping ? Colors.gold : colors.border }]}
        onPress={handleAmountTap}
        activeOpacity={1}
      >
        <Text style={[s.amountLabel, { color: colors.text2 }]}>
          {isTyping ? 'Enter amount' : 'You are loading · tap to change'}
        </Text>
        <View style={s.amountInputRow}>
          <Text style={[s.amountCurrency, { color: Colors.gold }]}>₦</Text>
          <TextInput
            ref={amountInputRef}
            style={[s.amountTypeInput, { color: colors.text }]}
            value={isTyping ? typedAmount : (numericAmount > 0 ? numericAmount.toLocaleString() : '—')}
            onChangeText={handleTypedChange}
            onBlur={handleAmountBlur}
            onFocus={() => setIsTyping(true)}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.text3}
            editable={true}
            caretHidden={!isTyping}
          />
        </View>
        {amountError
          ? <Text style={s.amountError}>{amountError}</Text>
          : <Text style={[s.amountSub, { color: colors.text2 }]}>
              = {numericAmount > 0 ? numericAmount.toLocaleString() : '—'} SunCredits
            </Text>
        }
      </TouchableOpacity>

      {/* Quick-select chips */}
      <View style={s.amountGrid}>
        {AMOUNTS.map(a => {
          const isActive = !typedAmount && selectedAmount === a;
          return (
            <TouchableOpacity
              key={a}
              style={[
                s.amountChip,
                { backgroundColor: colors.bg3, borderColor: colors.border },
                isActive && { borderColor: Colors.gold, backgroundColor: Colors.goldDim },
              ]}
              onPress={() => handleChipPress(a)}
              activeOpacity={0.7}
            >
              <Text style={[s.amountChipText, { color: isActive ? Colors.gold : colors.text2 }]}>
                {a}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ marginTop: 24, marginBottom: 4 }}>
        <Text style={{ color: colors.text, fontFamily: Fonts.lexend.bold, fontSize: 13 }}>Pay with</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          {([
            { key: 'bank' as const, label: 'Bank / Card', icon: 'credit-card' as const },
            { key: 'crypto' as const, label: 'Crypto · Breet', icon: 'bitcoin' as const },
          ]).map(option => {
            const active = fundingMethod === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                onPress={() => setFundingMethod(option.key)}
                activeOpacity={0.8}
                style={{ flex: 1, minHeight: 54, borderRadius: 15, borderWidth: 1, borderColor: active ? Colors.gold : colors.border, backgroundColor: active ? Colors.goldDim : colors.card, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Icon name={option.icon} size={16} color={active ? Colors.gold : colors.text2} />
                <Text style={{ color: active ? Colors.gold : colors.text2, fontFamily: Fonts.lexend.semiBold, fontSize: 11, flexShrink: 1 }}>{option.label}</Text>
                {active ? <Icon name="check" size={14} color={Colors.gold} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[s.amountSub, { color: colors.text2, marginTop: 9, textAlign: 'left' }]}>
          {fundingMethod === 'crypto' ? 'Pay with USDT through Breet. Breet minimum payment and network requirements apply.' : 'Continue to secure bank or card checkout.'}
        </Text>
      </View>

      <TouchableOpacity
        style={[s.btn, { opacity: (!isAmountValid || starting) ? 0.5 : 1 }]}
        onPress={handlePay}
        activeOpacity={0.85}
        disabled={!isAmountValid || starting}
      >
        {starting
          ? <ActivityIndicator color="#000" />
          : <Text style={s.btnText}>
              {!isAmountValid ? 'Enter a valid amount' : `Pay ${naira(numericAmount)}`}
            </Text>
        }
      </TouchableOpacity>

      <Text style={[s.disclaimer, { color: colors.text2 }]}>
        {fundingMethod === 'crypto' ? 'Breet will show the crypto amount and payment instructions. Your balance updates after the payment is confirmed.' : 'Payment opens inside SunPay. Your balance updates as soon as it is confirmed.'}
      </Text>
      <Text style={[s.disclaimer, { color: colors.text3, marginTop: 4 }]}>
        SunCredits can be used for eligible SunPay payments and supported Sun Jade services. Available options are shown at checkout.
      </Text>
    </ScrollView>
  );

  const renderCheckout = () => (
    <View style={s.checkoutWrap}>
      <View style={[s.purchaseBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.purchaseIcon}><Icon name="lock" size={16} color={Colors.gold} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[s.purchaseTitle, { color: colors.text }]}>
            Adding {naira(amountRef.current)} to your SunPay balance
          </Text>
          <Text style={[s.purchaseSub, { color: colors.text3 }]}>{fundingMethod === 'crypto' ? 'Secure crypto payment by Breet' : 'Secure payment by Flutterwave'}</Text>
        </View>
      </View>

      <View style={[s.webWrap, { borderColor: colors.border }]}>
        {checkoutUrl ? (
          <WebView
            source={{ uri: checkoutUrl }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={handleShouldStart}
            setSupportMultipleWindows={false}
            startInLoadingState
            renderLoading={() => (
              <View style={s.webLoading}>
                <ActivityIndicator color={Colors.gold} size="large" />
                <Text style={[s.webLoadingText, { color: colors.text2 }]}>Loading payment…</Text>
              </View>
            )}
            onError={onCheckoutLoadError}
            style={s.web}
          />
        ) : null}
      </View>
    </View>
  );

  const renderConfirming = () => (
    <View style={s.center}>
      <ActivityIndicator color={Colors.gold} size="large" />
      <Text style={[s.resTitle, { color: colors.text, marginTop: 24 }]}>Confirming your payment</Text>
      <Text style={[s.resAmount, { color: Colors.gold }]}>{naira(amountRef.current)}</Text>
      <Text style={[s.resSub, { color: colors.text2 }]}>
        This usually takes less than a minute. Please keep SunPay open.
      </Text>
    </View>
  );

  const resultIcon = (name: 'check' | 'x' | 'info', tint: string, bg: string) => (
    <Animated.View style={[s.resIcon, { backgroundColor: bg, transform: [{ scale: popAnim }] }]}>
      <Icon name={name} size={34} color={tint} strokeWidth={2.4} />
    </Animated.View>
  );

  const renderDeposit = () => (
    <ScrollView contentContainerStyle={[s.resScroll, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
      {resultIcon('info', Colors.gold, Colors.goldDim)}
      <Text style={[s.resTitle, { color: colors.text }]}>Send {cryptoDeposit?.currency ?? 'USDT'}</Text>
      <Text style={[s.resSub, { color: colors.text2 }]}>Use the exact amount and address below. Your wallet is credited only after Breet confirms the transfer.</Text>
      {cryptoDeposit?.cryptoAmount != null ? (
        <View style={[s.receipt, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 18 }]}>
          <Text style={[s.receiptLabel, { color: colors.text2 }]}>Amount to send</Text>
          <Text style={[s.receiptValue, { color: colors.text, fontSize: 18, marginTop: 6 }]}>{String(cryptoDeposit.cryptoAmount)} {cryptoDeposit.currency}</Text>
        </View>
      ) : null}
      <View style={[s.receipt, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 12 }]}>
        <Text style={[s.receiptLabel, { color: colors.text2 }]}>Deposit address</Text>
        <Text selectable style={[s.receiptValue, { color: colors.text, marginTop: 8 }]}>{cryptoDeposit?.address}</Text>
        <TouchableOpacity style={s.btnGhost} onPress={async () => { if (cryptoDeposit?.address) { await Clipboard.setStringAsync(cryptoDeposit.address); setAddressCopied(true); } }}>
          <Text style={[s.btnGhostText, { color: Colors.gold }]}>{addressCopied ? 'Address copied' : 'Copy address'}</Text>
        </TouchableOpacity>
      </View>
      {cryptoDeposit?.expiresAt ? <Text style={[s.disclaimer, { color: colors.text3, marginTop: 12 }]}>Payment instructions expire: {new Date(cryptoDeposit.expiresAt).toLocaleString()}</Text> : null}
      <TouchableOpacity style={s.btn} onPress={() => { returnedRef.current = true; runConfirm(RECHECK_MS); }} activeOpacity={0.85}>
        <Text style={s.btnText}>I've sent the crypto · Check payment</Text>
      </TouchableOpacity>
      <TouchableOpacity style={s.btnGhost} onPress={() => { setPendingKind('closed'); setPhase('pending'); }} activeOpacity={0.7}>
        <Text style={[s.btnGhostText, { color: colors.text2 }]}>I'll do this later</Text>
      </TouchableOpacity>
    </ScrollView>
  );

  const renderSuccess = () => {
    const r = receipt;
    const rows: { label: string; value: string }[] = r ? [
      { label: 'Amount', value: `₦${formatNaira(r.amount)}` },
      { label: 'Status', value: 'Successful' },
      ...(r.balance !== null ? [{ label: 'New balance', value: `₦${formatNaira(r.balance)}` }] : []),
      ...(r.reference ? [{ label: 'Reference', value: r.reference }] : []),
      { label: 'Date', value: fmtFull({ created_at: r.createdAt }) },
    ] : [];
    return (
      <ScrollView contentContainerStyle={[s.resScroll, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
        {resultIcon('check', Colors.green, Colors.greenDim)}
        <Text style={[s.resTitle, { color: colors.text }]}>{r ? `${naira(r.amount)} added` : 'Payment received'}</Text>
        <Text style={[s.resSub, { color: colors.text2 }]}>Your SunPay balance is ready to use.</Text>

        <View style={[s.receipt, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {rows.map((row, i) => (
            <View key={row.label} style={[s.receiptRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
              <Text style={[s.receiptLabel, { color: colors.text2 }]}>{row.label}</Text>
              <Text style={[s.receiptValue, { color: colors.text }]} selectable numberOfLines={1}>{row.value}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity style={s.btn} onPress={() => router.back()} activeOpacity={0.85}>
          <Text style={s.btnText}>Done</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  };

  const renderFailed = () => (
    <View style={[s.center, { paddingBottom: insets.bottom + 24 }]}>
      {resultIcon('x', Colors.red, Colors.redDim)}
      <Text style={[s.resTitle, { color: colors.text }]}>Payment not completed</Text>
      <Text style={[s.resSub, { color: colors.text2 }]}>{failMsg}</Text>
      <View style={s.resActions}>
        <TouchableOpacity style={s.btn} onPress={() => setPhase('form')} activeOpacity={0.85}>
          <Text style={s.btnText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.btnGhost} onPress={() => router.back()} activeOpacity={0.7}>
          <Text style={[s.btnGhostText, { color: colors.text2 }]}>Close</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const pendingTitle: Record<PendingKind, string> = {
    closed:    'Checkout closed',
    timeout:   'Still confirming',
    neterror:  'Connection problem',
    loaderror: 'Payment page unavailable',
    restored:  'Earlier top-up',
  };
  const pendingText: Record<PendingKind, string> = {
    closed:    'No payment has been confirmed yet. If you already paid, your wallet balance will update automatically once the provider confirms it.',
    timeout:   "We haven't received confirmation yet. This can take a few minutes. If your payment is confirmed, your wallet balance will update and appear in Activity.",
    neterror:  "We couldn't check your payment because of a network problem. If your payment is confirmed, your wallet balance will update automatically. Check your connection and tap Check again.",
    loaderror: 'The payment page stopped loading. If your payment is confirmed, your wallet balance will update automatically and show in Activity.',
    restored:  "You have a top-up from earlier that hasn't been confirmed yet. If you paid, your wallet balance will update automatically once confirmed.",
  };

  const startNewTopup = () => {
    topup.clearPending();
    setPhase('form');
  };

  const renderPending = () => (
    <View style={[s.center, { paddingBottom: insets.bottom + 24 }]}>
      {resultIcon('info', Colors.amber, Colors.amberDim)}
      <Text style={[s.resTitle, { color: colors.text }]}>{pendingTitle[pendingKind]}</Text>
      <Text style={[s.resSub, { color: colors.text2 }]}>{pendingText[pendingKind]}</Text>
      <View style={s.resActions}>
        <TouchableOpacity style={s.btn} onPress={() => runConfirm(RECHECK_MS)} activeOpacity={0.85}>
          <Text style={s.btnText}>Check again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.btnGhost}
          onPress={() => (pendingKind === 'restored' ? startNewTopup() : router.back())}
          activeOpacity={0.7}
        >
          <Text style={[s.btnGhostText, { color: colors.text2 }]}>
            {pendingKind === 'restored' ? 'Start a new top-up' : 'Done'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const showClose = phase !== 'confirming';

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={s.handle} />
      <View style={s.header}>
        <Text style={s.title}>{headerTitle}</Text>
        {showClose ? (
          <TouchableOpacity
            style={s.closeBtn}
            onPress={() => (phase === 'checkout' ? leaveCheckout() : phase === 'deposit' ? (setPendingKind('closed'), setPhase('pending')) : router.back())}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={[s.closeText, { color: colors.text2 }]}>✕</Text>
          </TouchableOpacity>
        ) : <View style={s.closeBtn} />}
      </View>

      {phase === 'form'       && renderForm()}
      {phase === 'checkout'   && renderCheckout()}
      {phase === 'deposit'    && renderDeposit()}
      {phase === 'confirming' && renderConfirming()}
      {phase === 'success'    && renderSuccess()}
      {phase === 'failed'     && renderFailed()}
      {phase === 'pending'    && renderPending()}

      {securityGate.prompt}

      {/* First-topup security question (optional Tier 2 add-on layer) */}
      <Modal
        visible={showSecurityModal}
        transparent
        animationType="slide"
        onRequestClose={handleSkipSecurityQuestion}
      >
        <View style={s.secOverlay}>
          <View style={[s.secSheet, { backgroundColor: colors.card }]}>
            <View style={s.handle2} />
            <View style={s.secIconCircle}><Icon name="shield" size={20} color="#000" /></View>
            <Text style={[s.secTitle, { color: colors.text }]}>Set a security question</Text>
            <Text style={[s.secSub, { color: colors.text2 }]}>
              This is optional and adds an extra layer of protection on your account. You can also set this later from Trust & verification.
            </Text>

            <View style={s.secQuestionList}>
              {securityQuestions.map(q => (
                <TouchableOpacity
                  key={q.id}
                  style={[
                    s.secQuestionRow,
                    { borderColor: colors.border, backgroundColor: colors.bg3 },
                    selectedQuestion === q.id && { borderColor: Colors.gold, backgroundColor: Colors.goldDim },
                  ]}
                  onPress={() => setSelectedQuestion(q.id)}
                  activeOpacity={0.8}
                >
                  <View style={[s.secRadio, { borderColor: selectedQuestion === q.id ? Colors.gold : colors.text3 }]}>
                    {selectedQuestion === q.id ? <View style={s.secRadioDot} /> : null}
                  </View>
                  <Text style={[s.secQuestionText, { color: colors.text }]}>{q.question}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={[s.secInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={securityAnswer}
              onChangeText={setSecurityAnswer}
              placeholder="Your answer"
              placeholderTextColor={colors.text3}
              autoCapitalize="none"
            />

            <TouchableOpacity
              style={[s.btn, savingSecurity && { opacity: 0.6 }]}
              onPress={handleSaveSecurityQuestion}
              disabled={savingSecurity}
              activeOpacity={0.85}
            >
              {savingSecurity ? <ActivityIndicator color="#000" /> : <Text style={s.btnText}>Save and continue</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={s.secSkip} onPress={handleSkipSecurityQuestion} disabled={savingSecurity}>
              <Text style={[s.secSkipText, { color: colors.text3 }]}>Set up later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root:                { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  handle:              { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: 12 },
  header:              { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 16 },
  title:               { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text },
  closeBtn:            { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  closeText:           { fontSize: 14, fontFamily: Fonts.lexend.bold },
  scroll:              { paddingHorizontal: 20, paddingBottom: 40 },
  amountDisplay:       { borderRadius: Radius.xl, borderWidth: 1.5, padding: 20, alignItems: 'center', marginBottom: 16 },
  amountLabel:         { fontFamily: Fonts.lexend.regular, fontSize: 12, marginBottom: 10 },
  amountInputRow:      { flexDirection: 'row', alignItems: 'center' },
  amountCurrency:      { fontFamily: Fonts.lexend.extraBold, fontSize: 36, letterSpacing: -1, marginRight: 2 },
  amountTypeInput:     { fontFamily: Fonts.lexend.extraBold, fontSize: 36, letterSpacing: -1, minWidth: 60, padding: 0 },
  amountSub:           { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 6, textAlign: 'center' },
  amountError:         { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, marginTop: 6 },
  amountGrid:          { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  amountChip:          { width: '30%', paddingVertical: 13, borderRadius: 13, borderWidth: 1, alignItems: 'center' },
  amountChipText:      { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  btn:                 { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 4, marginBottom: 12, alignSelf: 'stretch', ...Shadow.gold },
  btnText:             { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  btnGhost:            { paddingVertical: 14, alignItems: 'center', alignSelf: 'stretch' },
  btnGhostText:        { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  disclaimer:          { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 8 },

  // Checkout
  checkoutWrap:        { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
  purchaseBar:         { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: Radius.lg, padding: 14, marginBottom: 12 },
  purchaseIcon:        { width: 34, height: 34, borderRadius: 11, backgroundColor: Colors.goldDim, alignItems: 'center', justifyContent: 'center' },
  purchaseTitle:       { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  purchaseSub:         { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 2 },
  webWrap:             { flex: 1, borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', backgroundColor: '#fff' },
  web:                 { flex: 1, backgroundColor: '#fff' },
  webLoading:          { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.bg },
  webLoadingText:      { fontFamily: Fonts.lexend.regular, fontSize: 13 },

  // Confirming / results
  center:              { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  resScroll:           { alignItems: 'center', paddingHorizontal: 20, paddingTop: 12 },
  resIcon:             { width: 76, height: 76, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  resTitle:            { fontFamily: Fonts.lexend.extraBold, fontSize: 22, letterSpacing: -0.5, textAlign: 'center' },
  resAmount:           { fontFamily: Fonts.lexend.extraBold, fontSize: 30, letterSpacing: -1, marginTop: 8 },
  resSub:              { fontFamily: Fonts.lexend.regular, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 10, maxWidth: 320 },
  resActions:          { alignSelf: 'stretch', marginTop: 28 },
  receipt:             { alignSelf: 'stretch', borderWidth: 1, borderRadius: Radius.xl, paddingHorizontal: 16, marginTop: 24, marginBottom: 20 },
  receiptRow:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16, paddingVertical: 14 },
  receiptLabel:        { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  receiptValue:        { fontFamily: Fonts.lexend.bold, fontSize: 13, flexShrink: 1, textAlign: 'right' },

  // Security question
  secOverlay:          { flex: 1, backgroundColor: 'rgba(8,11,17,0.62)', justifyContent: 'flex-end' },
  secSheet:            { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28, maxHeight: '88%' },
  handle2:             { width: 38, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.45, alignSelf: 'center', marginBottom: 18 },
  secIconCircle:       { width: 48, height: 48, borderRadius: 16, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  secTitle:            { fontFamily: Fonts.lexend.extraBold, fontSize: 19 },
  secSub:              { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 16 },
  secQuestionList:     { gap: 8, marginBottom: 12 },
  secQuestionRow:      { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12 },
  secRadio:            { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  secRadioDot:         { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.gold },
  secQuestionText:     { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 12 },
  secInput:            { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 12 },
  secSkip:             { alignItems: 'center', paddingVertical: 13 },
  secSkipText:         { fontFamily: Fonts.lexend.bold, fontSize: 12 },
});
