import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import SunPayLogo from '../../components/SunPayLogo';
import Icon from '../../components/Icon';
import { auth } from '../../lib/api';
import { savePushToken } from '../../lib/notifications';
import { logger } from '../../lib/logger';

export const BIOMETRIC_KEY = 'sunpay_credentials';

function friendlyError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login') || m.includes('invalid credentials') || m.includes('wrong')) {
    return 'Wrong email or password. Try again.';
  }
  if (m.includes('email not confirmed') || m.includes('not confirmed')) {
    return 'Please verify your email before logging in.';
  }
  if (m.includes('network') || m.includes('fetch')) {
    return 'Connection failed. Check your internet and try again.';
  }
  if (m.includes('too many')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return 'Something went wrong. Please try again.';
}

type LoginMode = 'form' | 'biometric';

export default function LoginScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const [mode, setMode]                 = useState<LoginMode>('form');
  const [hasBiometric, setHasBiometric] = useState(false);

  const headerAnim  = useRef(new Animated.Value(0)).current;
  const headerSlide = useRef(new Animated.Value(-20)).current;
  const formAnim    = useRef(new Animated.Value(0)).current;
  const formSlide   = useRef(new Animated.Value(24)).current;
  const btnAnim     = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(headerAnim,  { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(headerSlide, { toValue: 0, tension: 40, friction: 7, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(formAnim,  { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(formSlide, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
      Animated.timing(btnAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();

    checkBiometric();
  }, []);

  async function checkBiometric() {
    try {
      const [bio, saved] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        SecureStore.getItemAsync(BIOMETRIC_KEY),
      ]);
      const enrolled = bio ? await LocalAuthentication.isEnrolledAsync() : false;
      const hasRealCreds = !!saved && saved !== 'pending';

      setHasBiometric(bio && enrolled && hasRealCreds);

      if (bio && enrolled && hasRealCreds) {
        triggerBiometric();
      }
    } catch (_) {
      setMode('form');
    }
  }

  async function triggerBiometric() {
    setMode('biometric');
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Sign in to SunPay',
        fallbackLabel: 'Use Password',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
      if (result.success) {
        try {
          const credsStr = await SecureStore.getItemAsync(BIOMETRIC_KEY);
          if (!credsStr || credsStr === 'pending') {
            await SecureStore.deleteItemAsync(BIOMETRIC_KEY);
            setMode('form');
            return;
          }
          const creds = JSON.parse(credsStr);
          if (!creds?.email || !creds?.password) {
            await SecureStore.deleteItemAsync(BIOMETRIC_KEY);
            setMode('form');
            return;
          }
          await doSignIn(creds.email, creds.password, true);
        } catch (_) {
          try { await SecureStore.deleteItemAsync(BIOMETRIC_KEY); } catch (_) {}
          setMode('form');
        }
      } else {
        setMode('form');
      }
    } catch (_) {
      setMode('form');
    }
  }

  async function doSignIn(e: string, p: string, silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const { data, error: authError } = await auth.signIn(e, p);
      if (authError) {
        logger.auth('Login failed', { error: authError.message });
        setError(friendlyError(authError.message));
        setMode('form');
      } else if (data.user) {
        logger.auth('Login successful', { userId: data.user.id });
        savePushToken(data.user.id).catch(() => {});

        // ── Process any pending referral code stored at registration ──────
        try {
          const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
          const pendingReferral = await AsyncStorage.getItem('sunpay_pending_referral');
          if (pendingReferral && data.session?.access_token) {
            const SUPABASE_URL = 'https://ndvwrdunisfhvospvufo.supabase.co'; const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdndyZHVuaXNmaHZvc3B2dWZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzNjQyNzksImV4cCI6MjA5MTk0MDI3OX0.dzcPcNcbEgeo0zcq3zxghiWY3DcvIZSzr-SECmEcdmQ';
            fetch(`${SUPABASE_URL}/functions/v1/process-referral`, {
              method: 'POST',
              headers: {
                'Content-Type':  'application/json',
                'Authorization': `Bearer ${data.session.access_token}`,
                'apikey':        SUPABASE_ANON,
              },
              body: JSON.stringify({ referral_code: pendingReferral }),
            }).catch(() => {});
            await AsyncStorage.removeItem('sunpay_pending_referral');
          }
        } catch (_) {}
        // ─────────────────────────────────────────────────────────────────

        if (!silent) {
          try {
            await SecureStore.setItemAsync(BIOMETRIC_KEY, JSON.stringify({ email: e, password: p }));
          } catch (_) {}
        }
      }
    } catch (_) {
      setError('Something went wrong. Please try again.');
      setMode('form');
    }
    if (!silent) setLoading(false);
  }

  const handleSignIn = () => {
    if (!email.trim() || !password) { setError('Please enter your email and password.'); return; }
    doSignIn(email.trim(), password);
  };

  const s = styles(colors);

  if (mode === 'biometric') {
    return (
      <View style={[s.root, { justifyContent: 'center', alignItems: 'center', padding: 32 }]}>
        <View style={[s.biometricBox, { backgroundColor: colors.card }]}>
          <View style={[s.bioIcon, { backgroundColor: Colors.goldDim }]}>
            <Icon name="lock" size={36} color={Colors.gold} />
          </View>
          <Text style={[s.bioTitle, { color: colors.text }]}>Biometric Sign In</Text>
          <Text style={[s.bioSub, { color: colors.text2 }]}>Use your fingerprint or face to sign in</Text>
          <TouchableOpacity style={s.btnPrimary} onPress={triggerBiometric} activeOpacity={0.85}>
            <Text style={s.btnPrimaryText}>Use Fingerprint</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.btnGhost} onPress={() => setMode('form')} activeOpacity={0.7}>
            <Text style={[s.btnGhostText, { color: colors.text2 }]}>Use Password Instead</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)')} activeOpacity={0.7}>
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>

        <Animated.View style={[s.header, { opacity: headerAnim, transform: [{ translateY: headerSlide }] }]}>
          <SunPayLogo variant={isDark ? 'dark' : 'light'} width={44} height={44} />
          <View style={{ marginLeft: 12 }}>
            <Text style={s.wordmark}>SUN<Text style={s.wordmarkAccent}>PAY</Text></Text>
          </View>
        </Animated.View>

        <Animated.View style={[s.titleBlock, { opacity: headerAnim, transform: [{ translateY: headerSlide }] }]}>
          <Text style={s.title}>Welcome{'\n'}<Text style={s.titleAccent}>back.</Text></Text>
          <Text style={[s.subtitle, { color: colors.text2 }]}>Sign in to your SunPay account</Text>
        </Animated.View>

        <Animated.View style={[s.form, { opacity: formAnim, transform: [{ translateY: formSlide }] }]}>
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>EMAIL ADDRESS</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={email} onChangeText={setEmail}
              placeholder="john@email.com" placeholderTextColor={colors.text3}
              keyboardType="email-address" autoCapitalize="none"
            />
          </View>

          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>PASSWORD</Text>
            <View style={[s.inputRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={password} onChangeText={setPassword}
                placeholder="••••••••" placeholderTextColor={colors.text3}
                secureTextEntry={!showPass}
              />
              <TouchableOpacity style={s.eyeBtn} onPress={() => setShowPass(p => !p)} activeOpacity={0.7}>
                <Icon name={showPass ? 'eye-off' : 'eye'} size={16} color={colors.text3} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity activeOpacity={0.7} style={s.forgotRow} onPress={() => router.push('/(auth)/forgot-password')}>
            <Text style={s.forgotText}>Forgot password?</Text>
          </TouchableOpacity>
        </Animated.View>

        {error ? (
          <View style={s.errorRow}>
            <Icon name="alert" size={13} color={Colors.red} />
            <Text style={s.errorText}>{error}</Text>
          </View>
        ) : null}

        <Animated.View style={[s.btnBlock, { opacity: btnAnim }]}>
          <TouchableOpacity style={[s.btnPrimary, { opacity: loading ? 0.7 : 1 }]} onPress={handleSignIn} activeOpacity={0.85} disabled={loading}>
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnPrimaryText}>Sign In</Text>
            }
          </TouchableOpacity>

          {hasBiometric && (
            <TouchableOpacity
              style={[s.altBtn, { backgroundColor: colors.bg3, borderColor: colors.border }]}
              onPress={triggerBiometric}
              activeOpacity={0.8}
            >
              <Icon name="lock" size={16} color={Colors.gold} />
              <Text style={[s.altBtnText, { color: colors.text }]}>Use Fingerprint</Text>
            </TouchableOpacity>
          )}

          <View style={s.dividerRow}>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[s.dividerText, { color: colors.text3 }]}>or</Text>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
          </View>
          <TouchableOpacity style={s.btnGhost} onPress={() => router.push('/(auth)/register')} activeOpacity={0.7}>
            <Text style={[s.btnGhostText, { color: colors.text2 }]}>
              Don't have an account? <Text style={{ color: Colors.gold }}>Register</Text>
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 26, paddingTop: 56, paddingBottom: 40 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center', marginBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  wordmark: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, color: colors.text, letterSpacing: 2 },
  wordmarkAccent: { color: Colors.gold },
  titleBlock: { marginBottom: 36 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: colors.text, lineHeight: 40, letterSpacing: -0.5 },
  titleAccent: { color: Colors.gold },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 13, marginTop: 8 },
  form: { gap: 16, marginBottom: 8 },
  fieldWrap: { gap: 7 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 12, letterSpacing: 1.2 },
  input: { paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14, color: colors.text, borderWidth: 1, borderRadius: Radius.md, borderColor: colors.border },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingRight: 12 },
  eyeBtn: { padding: 4 },
  forgotRow: { alignSelf: 'flex-end', marginTop: 4 },
  forgotText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.gold },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 4 },
  errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  btnBlock: { marginTop: 24, gap: 12 },
  btnPrimary: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  btnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  btnGhost: { alignItems: 'center', paddingVertical: 14 },
  btnGhostText: { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  altBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 13, borderRadius: Radius.full, borderWidth: 1 },
  altBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  biometricBox: { width: '100%', borderRadius: 24, padding: 32, alignItems: 'center' },
  bioIcon: { width: 80, height: 80, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  bioTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, marginBottom: 8 },
  bioSub: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 28 },
});
