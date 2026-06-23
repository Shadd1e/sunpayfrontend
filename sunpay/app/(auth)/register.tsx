import React, { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import SunPayLogo from '../../components/SunPayLogo';
import Icon from '../../components/Icon';
import { registerUser, verifyOtp, resendOtp, supabase } from '../../lib/api';

type Step = 'form' | 'otp';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [name, setName]                       = useState('');
  const [email, setEmail]                     = useState('');
  const [phone, setPhone]                     = useState('');
  const [password, setPassword]               = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass]               = useState(false);
  const [showConfirm, setShowConfirm]         = useState(false);
  const role = 'buyer' as const; // Customer signup only — merchant onboarding is paused for now.
  const [referralCode, setReferralCode]       = useState('');
  const [referralValid, setReferralValid]     = useState<boolean | null>(null);
  const [referralChecking, setReferralChecking] = useState(false);
  const [otp, setOtp]                         = useState(['', '', '', '', '', '']);
  const otpRefs = useRef<Array<TextInput | null>>([]);

  const [step, setStep]                     = useState<Step>('form');
  const [loading, setLoading]               = useState(false);
  const [error, setError]                   = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;
  const btnAnim   = useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(fadeAnim,  { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 7, useNativeDriver: true }),
      ]),
      Animated.timing(btnAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
  }, []);

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const startCooldown = () => {
    setResendCooldown(60);
    const id = setInterval(() => {
      setResendCooldown(prev => {
        if (prev <= 1) { clearInterval(id); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  const checkReferralCode = async (code: string) => {
    if (!code.trim()) { setReferralValid(null); return; }
    setReferralChecking(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .select('id')
        .eq('referral_code', code.trim().toUpperCase())
        .single();
      setReferralValid(!!data);
    } catch {
      setReferralValid(false);
    } finally {
      setReferralChecking(false);
    }
  };

  const handleRegister = async () => {
    setError('');
    if (!name.trim())                 { setError('Name is required.');                       return; }
    if (!email.trim())                { setError('Email is required.');                      return; }
    if (!isValidEmail(email))         { setError('Enter a valid email address.');            return; }
    if (!phone.trim())                { setError('Phone number is required.');               return; }
    if (!password)                    { setError('Password is required.');                   return; }
    if (password.length < 8)         { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match.');                 return; }
    if (referralCode.trim() && referralValid === false) {
      setError('Invalid referral code. Remove it or enter a valid one.');
      return;
    }

    setLoading(true);
    try {
      // Save referral code before signing up — _layout.tsx picks it up after
      // email verification and calls process-referral automatically
      if (referralCode.trim() && referralValid === true) {
        await AsyncStorage.setItem('sunpay_pending_referral', referralCode.trim().toUpperCase());
      }

      await registerUser({ name, email, phone, password, role });
      startCooldown();
      setStep('otp');
    } catch (err: any) {
      setError(err.message ?? 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    const token = otp.join('');
    if (token.length !== 6) { setError('Enter the 6-digit code from your email.'); return; }
    setLoading(true);
    try {
      await verifyOtp({ email, token });
      router.replace('/(tabs)');
    } catch (err: any) {
      setError(err.message ?? 'Invalid or expired code. Please try again.');
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setLoading(true);
    try {
      await resendOtp({ email });
      setOtp(['', '', '', '', '', '']);
      startCooldown();
    } catch (err: any) {
      setError(err.message ?? 'Could not resend code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (digit: string, idx: number) => {
    const cleaned = digit.replace(/[^0-9]/g, '').slice(-1);
    const next = [...otp];
    next[idx] = cleaned;
    setOtp(next);
    if (cleaned && idx < 5) otpRefs.current[idx + 1]?.focus();
  };

  const handleOtpKeyPress = (key: string, idx: number) => {
    if (key === 'Backspace' && !otp[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
  };

  const s = styles(colors);

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        <TouchableOpacity
          style={s.backBtn}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)')}
          activeOpacity={0.7}
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>

        <Animated.View style={[s.header, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <SunPayLogo variant={isDark ? 'dark' : 'light'} width={44} height={44} />
          <View style={{ marginLeft: 12 }}>
            <Text style={s.wordmark}>SUN<Text style={s.wordmarkAccent}>PAY</Text></Text>
          </View>
        </Animated.View>

        {step === 'form' && (
          <>
            <Animated.View style={[s.titleBlock, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
              <Text style={s.title}>Create{'\n'}<Text style={s.titleAccent}>Account.</Text></Text>
              <Text style={[s.subtitle, { color: colors.text2 }]}>Join SunPay and start spending smarter</Text>
            </Animated.View>

            <Animated.View style={[s.form, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>FULL NAME</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={name} onChangeText={setName}
                  placeholder="John Doe" placeholderTextColor={colors.text3}
                  autoCapitalize="words" returnKeyType="next"
                />
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>EMAIL ADDRESS</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={email} onChangeText={setEmail}
                  placeholder="john@email.com" placeholderTextColor={colors.text3}
                  keyboardType="email-address" autoCapitalize="none" returnKeyType="next"
                />
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>PHONE NUMBER</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={phone} onChangeText={setPhone}
                  placeholder="+234 800 000 0000" placeholderTextColor={colors.text3}
                  keyboardType="phone-pad" returnKeyType="next"
                />
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>PASSWORD</Text>
                <View style={[s.inputRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
                  <TextInput
                    style={[s.input, { flex: 1, borderWidth: 0, color: colors.text }]}
                    value={password} onChangeText={setPassword}
                    placeholder="Min. 8 characters" placeholderTextColor={colors.text3}
                    secureTextEntry={!showPass} returnKeyType="next"
                  />
                  <TouchableOpacity style={s.eyeBtn} onPress={() => setShowPass(p => !p)} activeOpacity={0.7}>
                    <Icon name={showPass ? 'eye-off' : 'eye'} size={16} color={colors.text3} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>CONFIRM PASSWORD</Text>
                <View style={[s.inputRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
                  <TextInput
                    style={[s.input, { flex: 1, borderWidth: 0, color: colors.text }]}
                    value={confirmPassword} onChangeText={setConfirmPassword}
                    placeholder="Re-enter password" placeholderTextColor={colors.text3}
                    secureTextEntry={!showConfirm} returnKeyType="next"
                    onSubmitEditing={handleRegister}
                  />
                  <TouchableOpacity style={s.eyeBtn} onPress={() => setShowConfirm(p => !p)} activeOpacity={0.7}>
                    <Icon name={showConfirm ? 'eye-off' : 'eye'} size={16} color={colors.text3} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Optional referral code with inline validation */}
              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>
                  REFERRAL CODE <Text style={s.optional}>(OPTIONAL)</Text>
                </Text>
                <View style={[s.inputRow, {
                  backgroundColor: colors.bg3,
                  borderColor: referralValid === true  ? Colors.green
                             : referralValid === false ? Colors.red
                             : referralCode            ? Colors.gold
                             : colors.border,
                }]}>
                  <Icon
                    name="gift"
                    size={16}
                    color={referralValid === true ? Colors.green : referralCode ? Colors.gold : colors.text3}
                    style={{ marginLeft: 14 }}
                  />
                  <TextInput
                    style={[s.input, { flex: 1, borderWidth: 0, color: colors.text }]}
                    value={referralCode}
                    onChangeText={v => {
                      setReferralCode(v.toUpperCase());
                      setReferralValid(null);
                    }}
                    onBlur={() => checkReferralCode(referralCode)}
                    placeholder="e.g. SP-ABC123"
                    placeholderTextColor={colors.text3}
                    autoCapitalize="characters"
                    returnKeyType="done"
                  />
                  {referralChecking ? (
                    <ActivityIndicator size="small" color={Colors.gold} style={{ marginRight: 8 }} />
                  ) : referralValid === true ? (
                    <Icon name="check" size={16} color={Colors.green} style={{ marginRight: 4 }} />
                  ) : referralValid === false ? (
                    <Icon name="x" size={16} color={Colors.red} style={{ marginRight: 4 }} />
                  ) : referralCode ? (
                    <TouchableOpacity
                      onPress={() => { setReferralCode(''); setReferralValid(null); }}
                      activeOpacity={0.7}
                      style={s.eyeBtn}
                    >
                      <Icon name="x" size={14} color={colors.text3} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {referralValid === true && (
                  <Text style={[s.referralHint, { color: Colors.green }]}>
                    Valid! You and your referrer both get 100 SunCoins 🎉
                  </Text>
                )}
                {referralValid === false && (
                  <Text style={[s.referralHint, { color: Colors.red }]}>
                    Invalid referral code — check and try again
                  </Text>
                )}
                {!referralCode && (
                  <Text style={[s.referralHint, { color: colors.text3 }]}>
                    Have a code? Both you and your referrer get 100 SunCoins!
                  </Text>
                )}
              </View>

            </Animated.View>

            {error ? (
              <View style={s.errorRow}>
                <Icon name="alert" size={13} color={Colors.red} />
                <Text style={s.errorText}>{error}</Text>
              </View>
            ) : null}

            <Animated.View style={[s.btnBlock, { opacity: btnAnim }]}>
              <TouchableOpacity
                style={[s.btnPrimary, { opacity: loading ? 0.7 : 1 }]}
                onPress={handleRegister}
                activeOpacity={0.85}
                disabled={loading}
              >
                {loading
                  ? <ActivityIndicator color="#000" />
                  : <Text style={s.btnPrimaryText}>Create Account</Text>
                }
              </TouchableOpacity>

              <TouchableOpacity style={s.btnGhost} onPress={() => router.push('/(auth)/login')} activeOpacity={0.7}>
                <Text style={[s.btnGhostText, { color: colors.text2 }]}>
                  Already have an account? <Text style={{ color: Colors.gold }}>Sign in</Text>
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </>
        )}

        {step === 'otp' && (
          <>
            <Animated.View style={[s.titleBlock, { opacity: fadeAnim }]}>
              <Text style={s.title}>Verify{'\n'}<Text style={s.titleAccent}>Email.</Text></Text>
              <Text style={[s.subtitle, { color: colors.text2 }]}>
                We sent a 6-digit code to{'\n'}
                <Text style={{ color: colors.text, fontFamily: Fonts.lexend.bold }}>{email}</Text>
              </Text>
            </Animated.View>

            {error ? (
              <View style={s.errorRow}>
                <Icon name="alert" size={13} color={Colors.red} />
                <Text style={s.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={s.otpRow}>
              {otp.map((digit, idx) => (
                <TextInput
                  key={idx}
                  ref={el => { otpRefs.current[idx] = el; }}
                  style={[s.otpBox, {
                    backgroundColor: colors.bg3,
                    borderColor: digit ? Colors.gold : colors.border,
                    color: colors.text,
                  }]}
                  value={digit}
                  onChangeText={d => handleOtpChange(d, idx)}
                  onKeyPress={({ nativeEvent }) => handleOtpKeyPress(nativeEvent.key, idx)}
                  keyboardType="number-pad"
                  maxLength={1}
                  selectTextOnFocus
                  textAlign="center"
                />
              ))}
            </View>

            <View style={s.btnBlock}>
              <TouchableOpacity
                style={[s.btnPrimary, { opacity: loading ? 0.7 : 1 }]}
                onPress={handleVerifyOtp}
                activeOpacity={0.85}
                disabled={loading}
              >
                {loading
                  ? <ActivityIndicator color="#000" />
                  : <Text style={s.btnPrimaryText}>Verify</Text>
                }
              </TouchableOpacity>

              <TouchableOpacity
                style={s.btnGhost}
                onPress={handleResend}
                disabled={resendCooldown > 0 || loading}
                activeOpacity={0.7}
              >
                <Text style={[s.btnGhostText, { color: resendCooldown > 0 ? colors.text3 : Colors.gold }]}>
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Didn't receive a code? Resend"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.btnGhost}
                onPress={() => { setStep('form'); setError(''); setOtp(['', '', '', '', '', '']); }}
                activeOpacity={0.7}
              >
                <Text style={[s.btnGhostText, { color: colors.text2 }]}>← Change email address</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root:           { flex: 1, backgroundColor: colors.bg },
  scroll:         { flexGrow: 1, paddingHorizontal: 26, paddingTop: 56, paddingBottom: 40 },
  backBtn:        { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center', marginBottom: 32 },
  header:         { flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  wordmark:       { fontFamily: Fonts.lexend.extraBold, fontSize: 20, color: colors.text, letterSpacing: 2 },
  wordmarkAccent: { color: Colors.gold },
  titleBlock:     { marginBottom: 32 },
  title:          { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: colors.text, lineHeight: 40, letterSpacing: -0.5 },
  titleAccent:    { color: Colors.gold },
  subtitle:       { fontFamily: Fonts.lexend.regular, fontSize: 13, marginTop: 8, lineHeight: 20 },
  form:           { gap: 16, marginBottom: 8 },
  fieldWrap:      { gap: 7 },
  label:          { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2 },
  optional:       { fontFamily: Fonts.lexend.regular, fontSize: 10, letterSpacing: 0 },
  input:          { paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14, borderWidth: 1, borderRadius: Radius.md },
  inputRow:       { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingRight: 12 },
  eyeBtn:         { padding: 4 },
  referralHint:   { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 5 },
  errorRow:       { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 4 },
  errorText:      { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  btnBlock:       { marginTop: 24, gap: 12 },
  btnPrimary:     { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  btnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
  btnGhost:       { alignItems: 'center', paddingVertical: 14 },
  btnGhostText:   { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  otpRow:         { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 32, gap: 6 },
  otpBox:         { flex: 1, aspectRatio: 1, borderWidth: 1.5, borderRadius: Radius.md, fontSize: 20, fontFamily: Fonts.lexend.extraBold, textAlign: 'center' },
});
