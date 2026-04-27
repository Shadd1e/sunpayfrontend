import { useRef, useEffect, useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView, ActivityIndicator, TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { supabase, FLW_PUBLIC_KEY } from '../lib/api';
// @ts-ignore
import { PayWithFlutterwave } from 'flutterwave-react-native';

const AMOUNTS = ['₦1,000', '₦5,000', '₦10,000', '₦20,000', '₦50,000', 'Custom'];

export default function TopUpScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [selectedAmount, setSelectedAmount] = useState('₦5,000');
  const [customAmount, setCustomAmount]     = useState('');
  const [customError, setCustomError]       = useState('');
  const [success, setSuccess] = useState(false);

  const [userId, setUserId]       = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('user@sunpay.ng');
  const [userName, setUserName]   = useState('SunPay User');
  const [userLoading, setUserLoading] = useState(true);

  // Generate tx_ref once per mount
  const txRef = useRef(`SUNPAY-${Date.now()}`);

  const slideAnim = useRef(new Animated.Value(60)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const successScale   = useRef(new Animated.Value(0)).current;
  const successOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]).start();
  }, []);

  // Handle deep link redirect from Flutterwave (sunpay://topup-complete)
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (url.includes('topup-complete')) {
        handlePaymentResponse({ status: 'successful' });
      }
    });
    Linking.getInitialURL().then(url => {
      if (url?.includes('topup-complete')) handlePaymentResponse({ status: 'successful' });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    console.log('[SunPay] FLW_PUBLIC_KEY prefix:', FLW_PUBLIC_KEY.slice(0, 10));
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserId(user.id);
        setUserEmail(user.email ?? 'user@sunpay.ng');
        setUserName(user.user_metadata?.full_name ?? 'SunPay User');
        txRef.current = `SUNPAY-${user.id}-${Date.now()}`;
      }
      setUserLoading(false);
    });
  }, []);

  const isCustom = selectedAmount === 'Custom';
  const numericAmount = isCustom
    ? parseInt(customAmount.replace(/[^0-9]/g, ''), 10) || 0
    : parseInt(selectedAmount.replace(/[₦,]/g, ''), 10) || 5000;
  const isAmountValid = numericAmount >= 100;
  const displayAmount = isCustom
    ? (numericAmount >= 100 ? `₦${numericAmount.toLocaleString()}` : 'Custom')
    : selectedAmount;

  const handleCustomAmountChange = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    setCustomAmount(digits);
    if (!digits) { setCustomError(''); return; }
    const n = parseInt(digits, 10);
    if (n < 100)            setCustomError('Minimum amount is ₦100');
    else if (n > 1_000_000) setCustomError('Maximum amount is ₦1,000,000');
    else                    setCustomError('');
  };

  // Build config only when all values are ready — stored in memo so it never flickers
  const paymentConfig = useMemo(() => {
    if (!userId || numericAmount < 100) return null;
    const config = {
      authorization:   FLW_PUBLIC_KEY,   // v1.x uses 'authorization', not 'public_key'
      tx_ref:          txRef.current,
      amount:          numericAmount,
      currency:        'NGN',
      payment_options: 'card,banktransfer,ussd',
      customer: {
        email:       userEmail,
        name:        userName,
        phonenumber: '',
      },
      customizations: {
        title:       'SunPay Top Up',
        description: 'Add SunCoins to your wallet',
      },
    };
    console.log('[SunPay] paymentConfig:', config);
    return config;
  }, [userId, numericAmount, userEmail, userName]);

  const handlePaymentResponse = (data: { status: string }) => {
    if (data.status === 'successful' || data.status === 'completed') {
      setSuccess(true);
      Animated.parallel([
        Animated.spring(successScale,   { toValue: 1, tension: 40, friction: 6, useNativeDriver: true }),
        Animated.timing(successOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
      ]).start();
      setTimeout(() => router.back(), 2200);
    }
  };

  const s = styles(colors, isDark);

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={s.handle} />
      <View style={s.header}>
        <Text style={s.title}>Top Up Sun Balance</Text>
        <TouchableOpacity style={s.closeBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Text style={[s.closeText, { color: colors.text2 }]}>✕</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        <View style={[s.amountDisplay, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.amountLabel, { color: colors.text2 }]}>You are loading</Text>
          <Text style={s.amountValue}>
            <Text style={{ color: Colors.gold }}>₦</Text>
            {numericAmount > 0 ? numericAmount.toLocaleString() : '—'}
          </Text>
          <Text style={[s.amountSub, { color: colors.text2 }]}>
            = {numericAmount > 0 ? numericAmount.toLocaleString() : '—'} SunCoins added to your balance
          </Text>
        </View>

        <View style={s.amountGrid}>
          {AMOUNTS.map(a => (
            <TouchableOpacity
              key={a}
              style={[
                s.amountChip,
                { backgroundColor: colors.bg3, borderColor: colors.border },
                selectedAmount === a && { borderColor: Colors.gold, backgroundColor: Colors.goldDim },
              ]}
              onPress={() => {
                setSelectedAmount(a);
                if (a !== 'Custom') { setCustomAmount(''); setCustomError(''); }
              }}
              activeOpacity={0.7}
            >
              <Text style={[s.amountChipText, { color: selectedAmount === a ? Colors.gold : colors.text2 }]}>
                {a}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {isCustom && (
          <View style={s.customInputWrap}>
            <View style={[
              s.customInputRow,
              { backgroundColor: colors.bg3, borderColor: customError ? Colors.red : customAmount && !customError ? Colors.gold : colors.border },
            ]}>
              <Text style={[s.customPrefix, { color: Colors.gold }]}>₦</Text>
              <TextInput
                style={[s.customInput, { color: colors.text }]}
                value={customAmount}
                onChangeText={handleCustomAmountChange}
                keyboardType="number-pad"
                placeholder="Enter amount"
                placeholderTextColor={colors.text3}
                autoFocus
              />
            </View>
            {customError ? <Text style={s.customError}>{customError}</Text> : null}
          </View>
        )}

        {userLoading ? (
          <ActivityIndicator color={Colors.gold} style={{ marginTop: 24, marginBottom: 12 }} />
        ) : paymentConfig ? (
          <PayWithFlutterwave
            onRedirect={handlePaymentResponse}
            options={paymentConfig}
            customButton={({ onPress, disabled }: { onPress: () => void; disabled: boolean }) => {
              console.log('[SunPay] customButton rendered, disabled:', disabled);
              return (
                <TouchableOpacity
                  style={[s.btnPrimary, { opacity: disabled ? 0.5 : 1 }]}
                  onPress={onPress}
                  activeOpacity={0.85}
                  disabled={disabled}
                >
                  <Text style={s.btnText}>Load {displayAmount} → SunCoins</Text>
                </TouchableOpacity>
              );
            }}
          />
        ) : (
          <TouchableOpacity style={[s.btnPrimary, { opacity: 0.4 }]} disabled activeOpacity={1}>
            <Text style={s.btnText}>
              {!userId ? 'Loading...' : 'Enter a valid amount'}
            </Text>
          </TouchableOpacity>
        )}

        <Text style={[s.disclaimer, { color: colors.text3 }]}>
          SunCoins are valid only at Sun Jade Nigeria Limited locations
        </Text>
      </ScrollView>

      {success && (
        <Animated.View style={[s.successOverlay, { opacity: successOpacity }]}>
          <Animated.View style={[s.successBox, { backgroundColor: colors.card, transform: [{ scale: successScale }] }]}>
            <Text style={s.successCheck}>✓</Text>
            <Text style={[s.successTitle, { color: colors.text }]}>SunCoins Added!</Text>
            <Text style={[s.successSub, { color: colors.text2 }]}>Your balance has been updated</Text>
          </Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: 12 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 16 },
    title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text },
    closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
    closeText: { fontSize: 14, fontFamily: Fonts.lexend.bold },
    scroll: { paddingHorizontal: 20, paddingBottom: 40 },
    amountDisplay: { borderRadius: Radius.xl, borderWidth: 1, padding: 20, alignItems: 'center', marginBottom: 16 },
    amountLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginBottom: 8 },
    amountValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 36, color: colors.text, letterSpacing: -1 },
    amountSub: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 6, textAlign: 'center' },
    amountGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    amountChip: { width: '30%', paddingVertical: 13, borderRadius: 13, borderWidth: 1, alignItems: 'center' },
    amountChipText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
    customInputWrap: { marginBottom: 16 },
    customInputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 14 },
    customPrefix: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, marginRight: 6 },
    customInput: { flex: 1, fontFamily: Fonts.lexend.extraBold, fontSize: 20 },
    customError: { fontFamily: Fonts.lexend.regular, fontSize: 11, color: Colors.red, marginTop: 5 },
    btnPrimary: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 20, marginBottom: 12, ...Shadow.gold },
    btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
    disclaimer: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, textAlign: 'center' },
    successOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
    successBox: { borderRadius: 24, padding: 40, alignItems: 'center', width: '75%' },
    successCheck: { fontSize: 48, color: Colors.green, marginBottom: 16 },
    successTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, marginBottom: 8 },
    successSub: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center' },
  });