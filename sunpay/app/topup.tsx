import { useRef, useEffect, useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
  ScrollView, ActivityIndicator, TextInput, Alert, Modal,
  SafeAreaView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { supabase, security } from '../lib/api';
import Icon from '../components/Icon';
import { hapticSuccess } from '../lib/haptics';

const AMOUNTS = ['₦1,000', '₦5,000', '₦10,000', '₦20,000', '₦50,000', '₦100,000'];

// Shown once, the first time a user tops up, as an optional extra
// security layer on the account (alongside NIN/BVN in Tier 2).
const SECURITY_QUESTIONS = [
  "What was your first pet's name?",
  'What city were you born in?',
  "What is your mother's maiden name?",
  'What was the name of your first school?',
  'What is your favorite food?',
];

// ─── FIX: Use hardcoded values (same as api.ts) instead of process.env ────────
// process.env.EXPO_PUBLIC_* variables were undefined at runtime because they
// were not defined in .env — this caused "Network request failed" on topup.
const SUPABASE_URL  = 'https://ndvwrdunisfhvospvufo.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';
// ─────────────────────────────────────────────────────────────────────────────
//
// NOTE: crypto (Bitnob/Breet) is deliberately NOT offered here. Crypto is only
// available as a payment method on utility bills (electricity/cable — see
// BillPaymentPicker in app/services/_shared.tsx). SunCredits funding is
// card/bank (Flutterwave) only.

export default function TopUpScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [selectedAmount, setSelectedAmount] = useState('₦5,000');
  const [typedAmount, setTypedAmount]       = useState('');
  const [isTyping, setIsTyping]             = useState(false);
  const [success, setSuccess]               = useState(false);
  const [initiating, setInitiating]         = useState(false);
  const [paymentUrl, setPaymentUrl]         = useState<string | null>(null);
  const [showWebView, setShowWebView]       = useState(false);
  const [userId, setUserId]                 = useState<string | null>(null);
  const [userLoading, setUserLoading]       = useState(true);
  const [token, setToken]                   = useState<string | null>(null);

  // ─── First-topup security question ───────────────────
  const [securityQuestionSet, setSecurityQuestionSet] = useState<boolean | null>(null); // null = still checking
  const [showSecurityModal, setShowSecurityModal]     = useState(false);
  const [selectedQuestion, setSelectedQuestion]       = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer]           = useState('');
  const [savingSecurity, setSavingSecurity]           = useState(false);

  const amountInputRef = useRef<TextInput>(null);
  const slideAnim      = useRef(new Animated.Value(60)).current;
  const fadeAnim       = useRef(new Animated.Value(0)).current;
  const successScale   = useRef(new Animated.Value(0)).current;
  const successOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]).start();

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUserId(session.user.id);
        setToken(session.access_token);
        security.hasSecurityQuestion()
          .then(setSecurityQuestionSet)
          .catch(() => setSecurityQuestionSet(false));
      }
      setUserLoading(false);
    });
  }, []);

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

  const triggerSuccess = () => {
    hapticSuccess();
    setShowWebView(false);
    setPaymentUrl(null);
    setSuccess(true);
    Animated.parallel([
      Animated.spring(successScale,   { toValue: 1, tension: 40, friction: 6, useNativeDriver: true }),
      Animated.timing(successOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
    setTimeout(() => router.back(), 2500);
  };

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

  const initiatePayment = async () => {
    if (!isAmountValid || !token) return;
    setInitiating(true);
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/initiate-topup`, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${token}`,
          'apikey':        SUPABASE_ANON,
        },
        body: JSON.stringify({ amount: numericAmount }),
      });

      const json = await res.json();

      if (!json.link) {
        Alert.alert('Error', json.error ?? 'Could not initiate payment. Please try again.');
        setInitiating(false);
        return;
      }

      setPaymentUrl(json.link);
      setShowWebView(true);
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'Something went wrong. Please try again.');
    }
    setInitiating(false);
  };

  // Entry point for the pay button. First-time top-up users are asked
  // to set an optional security question before the payment proceeds.
  const handlePay = () => {
    if (!isAmountValid || !token) return;
    if (securityQuestionSet === false) {
      setShowSecurityModal(true);
      return;
    }
    initiatePayment();
  };

  const handleSaveSecurityQuestion = async () => {
    if (!securityAnswer.trim()) {
      Alert.alert('Answer required', 'Please provide an answer to your chosen question.');
      return;
    }
    setSavingSecurity(true);
    try {
      await security.setSecurityQuestion(selectedQuestion, securityAnswer);
      setSecurityQuestionSet(true);
      setShowSecurityModal(false);
      setSecurityAnswer('');
      initiatePayment();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
    } finally {
      setSavingSecurity(false);
    }
  };

  const handleSkipSecurityQuestion = () => {
    setShowSecurityModal(false);
    setSecurityAnswer('');
    initiatePayment();
  };

  // Detect when Flutterwave redirects to sunpay://topup-complete
  const handleWebViewNav = (navState: { url: string }) => {
    const { url } = navState;
    if (
      url.includes('topup-complete') ||
      url.includes('status=successful') ||
      url.includes('status=completed')
    ) {
      triggerSuccess();
    }
    if (url.includes('status=cancelled') || url.includes('status=failed')) {
      setShowWebView(false);
      setPaymentUrl(null);
      Alert.alert('Payment Cancelled', 'Your payment was not completed.');
    }
  };

  const handleCloseWebView = () => {
    setShowWebView(false);
    setPaymentUrl(null);
    Alert.alert(
      'Payment Complete?',
      'Did you complete the payment?',
      [
        { text: 'No, cancel', style: 'cancel' },
        { text: 'Yes, I paid', onPress: triggerSuccess },
      ]
    );
  };

  const s = styles(colors);

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={s.handle} />
      <View style={s.header}>
        <Text style={s.title}>Top Up Sun Balance</Text>
        <TouchableOpacity style={s.closeBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Text style={[s.closeText, { color: colors.text2 }]}>✕</Text>
        </TouchableOpacity>
      </View>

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

        {userLoading ? (
          <ActivityIndicator color={Colors.gold} style={{ marginTop: 24, marginBottom: 12 }} />
        ) : (
          <TouchableOpacity
            style={[s.btn, { opacity: (!isAmountValid || initiating) ? 0.5 : 1 }]}
            onPress={handlePay}
            activeOpacity={0.85}
            disabled={!isAmountValid || initiating || !userId}
          >
            {initiating
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnText}>
                  {!userId
                    ? 'Loading…'
                    : !isAmountValid
                    ? 'Enter a valid amount'
                    : `Load ₦${numericAmount.toLocaleString()} → SunCredits`}
                </Text>
            }
          </TouchableOpacity>
        )}

        <Text style={[s.disclaimer, { color: colors.text3 }]}>
          SunCredits are valid only at Sun Jade Nigeria Limited locations
        </Text>
      </ScrollView>

      {/* Inline WebView payment modal */}
      <Modal
        visible={showWebView}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={handleCloseWebView}
      >
        <SafeAreaView style={s.webViewContainer}>
          <View style={s.webViewHeader}>
            <Text style={s.webViewTitle}>Secure Payment</Text>
            <TouchableOpacity onPress={handleCloseWebView} style={s.webViewClose} activeOpacity={0.7}>
              <Icon name="x" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>
          {paymentUrl ? (
            <WebView
              source={{ uri: paymentUrl }}
              onNavigationStateChange={handleWebViewNav}
              startInLoadingState
              renderLoading={() => (
                <View style={s.webViewLoading}>
                  <ActivityIndicator color={Colors.gold} size="large" />
                  <Text style={[s.webViewLoadingText, { color: colors.text2 }]}>Loading payment…</Text>
                </View>
              )}
              style={{ flex: 1 }}
            />
          ) : null}
        </SafeAreaView>
      </Modal>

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
              {SECURITY_QUESTIONS.map(q => (
                <TouchableOpacity
                  key={q}
                  style={[
                    s.secQuestionRow,
                    { borderColor: colors.border, backgroundColor: colors.bg3 },
                    selectedQuestion === q && { borderColor: Colors.gold, backgroundColor: Colors.goldDim },
                  ]}
                  onPress={() => setSelectedQuestion(q)}
                  activeOpacity={0.8}
                >
                  <View style={[s.secRadio, { borderColor: selectedQuestion === q ? Colors.gold : colors.text3 }]}>
                    {selectedQuestion === q ? <View style={s.secRadioDot} /> : null}
                  </View>
                  <Text style={[s.secQuestionText, { color: colors.text }]}>{q}</Text>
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

      {success && (
        <Animated.View style={[s.successOverlay, { opacity: successOpacity }]}>
          <Animated.View style={[s.successBox, { backgroundColor: colors.card, transform: [{ scale: successScale }] }]}>
            <Text style={s.successCheck}>✓</Text>
            <Text style={[s.successTitle, { color: colors.text }]}>Top Up Initiated</Text>
            <Text style={[s.successSub, { color: colors.text2 }]}>Your SunCredits will be credited shortly</Text>
          </Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root:                { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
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
  btn:                 { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 4, marginBottom: 12, ...Shadow.gold },
  btnText:             { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  disclaimer:          { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', marginTop: 8 },
  webViewContainer:    { flex: 1, backgroundColor: colors.bg },
  webViewHeader:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  webViewTitle:        { fontFamily: Fonts.lexend.extraBold, fontSize: 16, color: colors.text },
  webViewClose:        { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  webViewLoading:      { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 12 },
  webViewLoadingText:  { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  successOverlay:      { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  successBox:          { borderRadius: 24, padding: 40, alignItems: 'center', width: '75%' },
  successCheck:        { fontSize: 48, color: Colors.green, marginBottom: 16 },
  successTitle:        { fontFamily: Fonts.lexend.extraBold, fontSize: 20, marginBottom: 8 },
  successSub:          { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center' },
  secOverlay:          { flex: 1, backgroundColor: 'rgba(8,11,17,0.62)', justifyContent: 'flex-end' },
  secSheet:            { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28, maxHeight: '88%' },
  handle2:             { width: 38, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.45, alignSelf: 'center', marginBottom: 18 },
  secIconCircle:       { width: 48, height: 48, borderRadius: 16, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  secTitle:            { fontFamily: Fonts.lexend.extraBold, fontSize: 19 },
  secSub:              { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 16 },
  secQuestionList:      { gap: 8, marginBottom: 12 },
  secQuestionRow:       { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12 },
  secRadio:             { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  secRadioDot:          { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.gold },
  secQuestionText:      { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 12 },
  secInput:             { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 12 },
  secSkip:              { alignItems: 'center', paddingVertical: 13 },
  secSkipText:          { fontFamily: Fonts.lexend.bold, fontSize: 12 },
});
