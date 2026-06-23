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
import { supabase } from '../lib/api';
import Icon from '../components/Icon';

const AMOUNTS = ['₦1,000', '₦5,000', '₦10,000', '₦20,000', '₦50,000', '₦100,000'];

// ─── FIX: Use hardcoded values (same as api.ts) instead of process.env ────────
// process.env.EXPO_PUBLIC_* variables were undefined at runtime because they
// were not defined in .env — this caused "Network request failed" on topup.
const SUPABASE_URL  = 'https://ndvwrdunisfhvospvufo.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';
// ─────────────────────────────────────────────────────────────────────────────

type PayMethod = 'card' | 'crypto';

export default function TopUpScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [selectedAmount, setSelectedAmount] = useState('₦5,000');
  const [typedAmount, setTypedAmount]       = useState('');
  const [isTyping, setIsTyping]             = useState(false);
  const [payMethod, setPayMethod]           = useState<PayMethod>('card');
  const [success, setSuccess]               = useState(false);
  const [initiating, setInitiating]         = useState(false);
  const [paymentUrl, setPaymentUrl]         = useState<string | null>(null);
  const [showWebView, setShowWebView]       = useState(false);
  const [userId, setUserId]                 = useState<string | null>(null);
  const [userLoading, setUserLoading]       = useState(true);
  const [token, setToken]                   = useState<string | null>(null);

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

  const handlePay = async () => {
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
                = {numericAmount > 0 ? numericAmount.toLocaleString() : '—'} SunCoins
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

        {/* Payment method toggle */}
        <View style={[s.methodToggle, { backgroundColor: colors.bg3 }]}>
          <TouchableOpacity
            style={[s.methodBtn, payMethod === 'card' && s.methodBtnActive]}
            onPress={() => setPayMethod('card')}
            activeOpacity={0.7}
          >
            <Icon name="credit-card" size={14} color={payMethod === 'card' ? '#000' : colors.text3} />
            <Text style={[s.methodBtnText, payMethod === 'card' && s.methodBtnTextActive]}>Card / Bank</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.methodBtn, payMethod === 'crypto' && s.methodBtnActive]}
            onPress={() => setPayMethod('crypto')}
            activeOpacity={0.7}
          >
            <Icon name="zap" size={14} color={payMethod === 'crypto' ? '#000' : colors.text3} />
            <Text style={[s.methodBtnText, payMethod === 'crypto' && s.methodBtnTextActive]}>Crypto</Text>
          </TouchableOpacity>
        </View>

        {payMethod === 'crypto' ? (
          <View style={[s.comingSoonBox, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
            <Icon name="clock" size={28} color={colors.text3} />
            <Text style={[s.comingSoonTitle, { color: colors.text }]}>Coming Soon</Text>
            <Text style={[s.comingSoonSub, { color: colors.text3 }]}>
              Crypto top-up is currently in the works. Check back soon!
            </Text>
          </View>
        ) : userLoading ? (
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
                    : `Load ₦${numericAmount.toLocaleString()} → SunCoins`}
                </Text>
            }
          </TouchableOpacity>
        )}

        <Text style={[s.disclaimer, { color: colors.text3 }]}>
          SunCoins are valid only at Sun Jade Nigeria Limited locations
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

      {success && (
        <Animated.View style={[s.successOverlay, { opacity: successOpacity }]}>
          <Animated.View style={[s.successBox, { backgroundColor: colors.card, transform: [{ scale: successScale }] }]}>
            <Text style={s.successCheck}>✓</Text>
            <Text style={[s.successTitle, { color: colors.text }]}>Top Up Initiated</Text>
            <Text style={[s.successSub, { color: colors.text2 }]}>Your SunCoins will be credited shortly</Text>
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
  amountSub:           { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 6, textAlign: 'center' },
  amountError:         { fontFamily: Fonts.lexend.semiBold, fontSize: 11, color: Colors.red, marginTop: 6 },
  amountGrid:          { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  amountChip:          { width: '30%', paddingVertical: 13, borderRadius: 13, borderWidth: 1, alignItems: 'center' },
  amountChipText:      { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  methodToggle:        { flexDirection: 'row', borderRadius: Radius.full, padding: 4, marginBottom: 20 },
  methodBtn:           { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.full },
  methodBtnActive:     { backgroundColor: Colors.gold },
  methodBtnText:       { fontFamily: Fonts.lexend.bold, fontSize: 13, color: colors.text3 },
  methodBtnTextActive: { color: '#000' },
  comingSoonBox:       { borderRadius: Radius.xl, borderWidth: 1, borderStyle: 'dashed', padding: 36, alignItems: 'center', gap: 10, marginTop: 4, marginBottom: 16 },
  comingSoonTitle:     { fontFamily: Fonts.lexend.extraBold, fontSize: 17, marginTop: 4 },
  comingSoonSub:       { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  btn:                 { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 4, marginBottom: 12, ...Shadow.gold },
  btnText:             { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  disclaimer:          { fontFamily: Fonts.lexend.regular, fontSize: 10.5, textAlign: 'center', marginTop: 8 },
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
});
