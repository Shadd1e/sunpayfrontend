import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import SunPayLogo from '../../components/SunPayLogo';
import Icon from '../../components/Icon';
import { auth, merchant as merchantApi } from '../../lib/api';
import { logger } from '../../lib/logger';

function friendlyError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('already registered') || m.includes('already exists') || m.includes('duplicate')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (m.includes('password') && (m.includes('short') || m.includes('weak') || m.includes('length'))) {
    return 'Password must be at least 6 characters.';
  }
  if (m.includes('invalid email') || m.includes('valid email')) {
    return 'Please enter a valid email address.';
  }
  if (m.includes('network') || m.includes('fetch')) {
    return 'Connection failed. Check your internet and try again.';
  }
  return 'Something went wrong. Please try again.';
}

type RegisterRole = 'customer' | 'merchant';

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const { colors, isDark } = useTheme();

  const [registerRole, setRegisterRole] = useState<RegisterRole>(
    params.role === 'merchant' ? 'merchant' : 'customer'
  );
  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [phone, setPhone]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [verifyEmailSent, setVerifyEmailSent] = useState(false);

  // Merchant-specific fields
  const [businessName, setBusinessName] = useState('');
  const [cacNumber, setCacNumber]       = useState('');
  const [cacDocUri, setCacDocUri]       = useState<string | null>(null);
  const [cacDocName, setCacDocName]     = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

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
  }, []);

  async function pickCACDoc() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission required', 'Allow access to your photos to upload CAC certificate.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets.length > 0) {
      const asset = result.assets[0];
      setCacDocUri(asset.uri);
      setCacDocName(asset.fileName ?? `cac_${Date.now()}.jpg`);
    }
  }

  const handleRegister = async () => {
    if (!name.trim()) { setError('Full name is required.'); return; }
    if (!email.trim()) { setError('Email address is required.'); return; }
    if (!password) { setError('Password is required.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (registerRole === 'merchant') {
      if (!businessName.trim()) { setError('Business name is required.'); return; }
      if (!cacNumber.trim()) { setError('CAC number is required.'); return; }
      if (!phone.trim()) { setError('Phone number is required for merchants.'); return; }
    }
    setLoading(true);
    setError('');

    try {
      const { error: authError } = await auth.signUp(
        email.trim(), password, name.trim(), phone.trim()
      );
      if (authError) {
        logger.auth('Registration failed', { error: authError.message });
        setError(friendlyError(authError.message));
        setLoading(false);
        return;
      }

      logger.auth('User registered', { email: email.trim(), role: registerRole });

      if (registerRole === 'merchant') {
        let docUrl: string | null = null;
        if (cacDocUri) {
          setUploadingDoc(true);
          try {
            docUrl = await merchantApi.uploadCACDoc(cacDocUri, cacDocName);
          } catch (_) {}
          setUploadingDoc(false);
        }
        try {
          await merchantApi.createApplication({
            business_name: businessName.trim(),
            cac_number:    cacNumber.trim(),
            phone:         phone.trim(),
            cac_doc_url:   docUrl ?? undefined,
          });
        } catch (_) {}
      }

      setVerifyEmailSent(true);
    } catch (e) {
      logger.error('Registration threw', e);
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const s = styles(colors);

  if (verifyEmailSent) {
    return (
      <View style={[s.root, { justifyContent: 'center', alignItems: 'center', padding: 32 }]}>
        <View style={[s.verifyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.verifyIcon}>
            <Icon name="check" size={32} color={Colors.green} strokeWidth={2.5} />
          </View>
          <Text style={[s.verifyTitle, { color: colors.text }]}>Check your email!</Text>
          <Text style={[s.verifySub, { color: colors.text2 }]}>
            We sent a verification link to{'\n'}
            <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{email}</Text>
            {'\n\n'}
            {registerRole === 'merchant'
              ? 'After verifying, your merchant application will be reviewed within 3–5 business days.'
              : 'Click the link to verify your account, then come back to sign in.'}
          </Text>
          <TouchableOpacity style={s.btnPrimary} onPress={() => router.replace('/(auth)/login')} activeOpacity={0.85}>
            <Text style={s.btnPrimaryText}>Go to Sign In</Text>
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
          <Text style={s.title}>Create your{'\n'}<Text style={s.titleAccent}>account.</Text></Text>
          <Text style={[s.subtitle, { color: colors.text2 }]}>Start using SunPay in seconds</Text>
        </Animated.View>

        {/* Role toggle */}
        <View style={[s.roleToggle, { backgroundColor: colors.bg3 }]}>
          {(['customer', 'merchant'] as RegisterRole[]).map(r => (
            <TouchableOpacity
              key={r}
              style={[s.roleBtn, registerRole === r && s.roleBtnActive]}
              onPress={() => { setRegisterRole(r); setError(''); }}
              activeOpacity={0.7}
            >
              <Text style={[s.roleBtnText, registerRole === r && s.roleBtnTextActive]}>
                {r === 'customer' ? 'Customer' : 'Merchant'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Animated.View style={[s.form, { opacity: formAnim, transform: [{ translateY: formSlide }] }]}>
          {[
            { label: 'FULL NAME',     value: name,  set: setName,  type: 'default' as const,       capitalize: 'words' as const  },
            { label: 'EMAIL ADDRESS', value: email, set: setEmail, type: 'email-address' as const, capitalize: 'none' as const   },
          ].map(f => (
            <View key={f.label} style={s.fieldWrap}>
              <Text style={[s.label, { color: colors.text3 }]}>{f.label}</Text>
              <TextInput
                style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={f.value} onChangeText={f.set} keyboardType={f.type} autoCapitalize={f.capitalize}
                placeholder={f.label === 'FULL NAME' ? 'First and last name e.g. John Doe' : 'john@email.com'}
                placeholderTextColor={colors.text3}
              />
            </View>
          ))}

          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>
              PHONE NUMBER{registerRole === 'customer' ? ' (OPTIONAL)' : ''}
            </Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="e.g. 08012345678"
              placeholderTextColor={colors.text3}
            />
          </View>

          {/* Merchant-only fields */}
          {registerRole === 'merchant' && (
            <>
              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>BUSINESS NAME</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={businessName}
                  onChangeText={setBusinessName}
                  placeholder="e.g. Sunshine Stores"
                  placeholderTextColor={colors.text3}
                  autoCapitalize="words"
                />
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>CAC NUMBER</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={cacNumber}
                  onChangeText={setCacNumber}
                  placeholder="e.g. RC-1234567"
                  placeholderTextColor={colors.text3}
                  autoCapitalize="characters"
                />
              </View>

              <View style={s.fieldWrap}>
                <Text style={[s.label, { color: colors.text3 }]}>CAC CERTIFICATE (OPTIONAL)</Text>
                <TouchableOpacity
                  style={[
                    s.uploadBtn,
                    { backgroundColor: colors.bg3, borderColor: cacDocUri ? Colors.green : colors.border },
                  ]}
                  onPress={pickCACDoc}
                  activeOpacity={0.8}
                >
                  <Icon
                    name={cacDocUri ? 'check' : 'download'}
                    size={16}
                    color={cacDocUri ? Colors.green : colors.text3}
                  />
                  <Text style={[s.uploadText, { color: cacDocUri ? Colors.green : colors.text3 }]}>
                    {cacDocUri ? cacDocName : 'Upload CAC Certificate'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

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
            <Text style={[s.helperText, { color: colors.text3 }]}>At least 6 characters</Text>
          </View>

          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>REFERRAL CODE (OPTIONAL)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={referralCode}
              onChangeText={setReferralCode}
              placeholder="Enter referral code"
              placeholderTextColor={colors.text3}
              autoCapitalize="characters"
            />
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
            style={[s.btnPrimary, { opacity: loading || uploadingDoc ? 0.7 : 1 }]}
            onPress={handleRegister}
            activeOpacity={0.85}
            disabled={loading || uploadingDoc}
          >
            {loading || uploadingDoc
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnPrimaryText}>
                  {registerRole === 'merchant' ? 'Apply as Merchant' : 'Create Account'}
                </Text>
            }
          </TouchableOpacity>
          <View style={s.dividerRow}>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[s.dividerText, { color: colors.text3 }]}>or</Text>
            <View style={[s.dividerLine, { backgroundColor: colors.border }]} />
          </View>
          <TouchableOpacity style={s.btnGhost} onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)')} activeOpacity={0.7}>
            <Text style={[s.btnGhostText, { color: colors.text2 }]}>
              Already have an account? <Text style={{ color: Colors.gold }}>Sign In</Text>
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
  titleBlock: { marginBottom: 24 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: colors.text, lineHeight: 40, letterSpacing: -0.5 },
  titleAccent: { color: Colors.gold },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 13, marginTop: 8 },
  roleToggle: {
    flexDirection: 'row', borderRadius: Radius.full,
    padding: 4, marginBottom: 24,
  },
  roleBtn: {
    flex: 1, paddingVertical: 10, borderRadius: Radius.full, alignItems: 'center',
  },
  roleBtnActive: { backgroundColor: Colors.gold },
  roleBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: colors.text3 },
  roleBtnTextActive: { color: '#000' },
  form: { gap: 16, marginBottom: 8 },
  fieldWrap: { gap: 7 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingRight: 12 },
  eyeBtn: { padding: 4 },
  helperText: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 2 },
  uploadBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderRadius: Radius.md, borderStyle: 'dashed',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  uploadText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13, flex: 1 },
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
  verifyBox: { width: '100%', borderRadius: 24, borderWidth: 1, padding: 32, alignItems: 'center' },
  verifyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: Colors.green + '14', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  verifyTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, marginBottom: 12 },
  verifySub: { fontFamily: Fonts.lexend.regular, fontSize: 13.5, textAlign: 'center', lineHeight: 21, marginBottom: 28 },
});
