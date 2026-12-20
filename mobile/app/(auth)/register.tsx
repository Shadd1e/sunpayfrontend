import React, { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import SunPayLogo from '../../components/SunPayLogo';
import Icon from '../../components/Icon';
import { registerUser, verifyOtp, resendOtp, supabase } from '../../lib/api';

type Step = 'name' | 'email' | 'password' | 'phone' | 'referral' | 'otp';

const STEPS: Step[] = ['name', 'email', 'password', 'phone', 'referral'];

export default function RegisterScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [referralValid, setReferralValid] = useState<boolean | null>(null);
  const [referralChecking, setReferralChecking] = useState(false);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const otpRefs = useRef<Array<TextInput | null>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [phoneReview, setPhoneReview] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;

  const index = STEPS.indexOf(step);
  const progress = index < 0 ? 1 : (index + 1) / STEPS.length;

  function transition(next: Step) {
    Animated.sequence([
      Animated.timing(fade, { toValue: 0, duration: 100, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start(() => setStep(next));
  }

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const passwordChecks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9\s]/.test(password),
    noSpaces: !/\s/.test(password),
  };
  const passwordValid = passwordChecks.length && passwordChecks.uppercase && passwordChecks.lowercase && passwordChecks.number && passwordChecks.symbol && passwordChecks.noSpaces;

  const checkReferralCode = async (code: string) => {
    if (!code.trim()) { setReferralValid(null); return true; }
    setReferralChecking(true);
    try {
      const { data } = await supabase.from('profiles').select('id').eq('referral_code', code.trim().toUpperCase()).single();
      const valid = !!data;
      setReferralValid(valid);
      return valid;
    } catch { setReferralValid(false); return false; }
    finally { setReferralChecking(false); }
  };

  async function next() {
    setError('');
    if (step === 'name') {
      if (!name.trim()) return setError('What should we call you?');
      transition('email');
    } else if (step === 'email') {
      if (!email.trim() || !isValidEmail(email)) return setError('Enter a valid email address.');
      transition('password');
    } else if (step === 'password') {
      if (!passwordValid) return setError('Finish the password checklist before continuing.');
      transition('phone');
    } else if (step === 'phone') {
      // Phone is useful profile information, but is intentionally not required to enter SunPay.
      if (phone.trim() && !phoneReview) {
        setPhoneReview(true);
        return;
      }
      setPhoneReview(false);
      transition('referral');
    } else if (step === 'referral') {
      if (referralCode.trim() && referralValid !== true) {
        const valid = await checkReferralCode(referralCode);
        if (!valid) return setError('That referral code could not be verified. You can leave it blank.');
      }
      await createAccount();
    }
  }

  async function createAccount() {
    setLoading(true);
    try {
      if (referralCode.trim()) await AsyncStorage.setItem('sunpay_pending_referral', referralCode.trim().toUpperCase());
      await registerUser({ name, email, phone, password, role: 'buyer' });
      setResendCooldown(60);
      setStep('otp');
      startCooldown();
    } catch (err: any) {
      setError(err.message ?? 'We could not create your account. Please try again.');
    } finally { setLoading(false); }
  }

  function startCooldown() {
    const id = setInterval(() => setResendCooldown(v => { if (v <= 1) { clearInterval(id); return 0; } return v - 1; }), 1000);
  }

  async function handleVerifyOtp() {
    setError('');
    const token = otp.join('');
    if (token.length !== 6) return setError('Enter the 6-digit code we sent to your email.');

    setLoading(true);
    try {
      await verifyOtp({ email, token });

      // Root layout owns the next route after authentication so OTP verification
      // cannot race a second router.replace call.
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('Your email was verified, but your session could not be started. Please sign in.');
      }
    } catch (err: any) {
      setError(err.message ?? 'That code is invalid or expired.');
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    if (resendCooldown || loading) return;
    setLoading(true); setError('');
    try { await resendOtp({ email }); setOtp(['','','','','','']); setResendCooldown(60); startCooldown(); }
    catch (err: any) { setError(err.message ?? 'Could not resend the code.'); }
    finally { setLoading(false); }
  }

  function handleOtpChange(digit: string, idx: number) {
    const cleaned = digit.replace(/[^0-9]/g, '').slice(-1);
    const nextOtp = [...otp]; nextOtp[idx] = cleaned; setOtp(nextOtp);
    if (cleaned && idx < 5) otpRefs.current[idx + 1]?.focus();
  }

  function goBack() {
    setError('');
    if (step === 'phone' && phoneReview) { setPhoneReview(false); return; }
    if (step === 'otp') return;
    if (index <= 0) return router.canGoBack() ? router.back() : router.replace('/(auth)');
    transition(STEPS[index - 1]);
  }

  const s = styles(colors);
  const first = name.trim().split(/\s+/)[0];

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.topbar}>
        <TouchableOpacity style={s.back} onPress={goBack}><Icon name="chevron-left" size={20} color={colors.text} /></TouchableOpacity>
        <View style={s.progressTrack}><View style={[s.progressFill, { width: `${step === 'otp' ? 100 : Math.max(8, progress * 100)}%` }]} /></View>
        <Text style={[s.stepText, { color: colors.text3 }]}>{step === 'otp' ? 'Done' : `${index + 1}/${STEPS.length}`}</Text>
      </View>

      <Animated.View style={[s.content, { opacity: fade }]}>
        <View style={s.brand}><SunPayLogo variant={isDark ? 'dark' : 'light'} width={36} height={36} /><Text style={[s.wordmark, { color: colors.text }]}>SUN<Text style={{ color: Colors.gold }}>PAY</Text></Text></View>

        {step !== 'otp' ? (
          <>
            <View style={s.eyebrow}><View style={s.sunDot}><Icon name="sun" size={12} color="#000" /></View><Text style={s.eyebrowText}>A little less form. A little more human.</Text></View>

            {step === 'name' && <Question colors={colors} title="Let's get to know you." subtitle="What should we call you?" input={
              <TextInput autoFocus value={name} onChangeText={setName} placeholder="Your full name" placeholderTextColor={colors.text3} style={[s.input, { backgroundColor: colors.card, borderColor: name ? Colors.gold : colors.border, color: colors.text }]} autoCapitalize="words" onSubmitEditing={next} />
            } hint="This is how your name will appear to other SunPay users." />}

            {step === 'email' && <Question colors={colors} title={first ? `Nice to meet you, ${first}.` : 'Let’s keep going.'} subtitle="What email should we use for your account?" input={
              <TextInput autoFocus value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.text3} style={[s.input, { backgroundColor: colors.card, borderColor: email ? Colors.gold : colors.border, color: colors.text }]} keyboardType="email-address" autoCapitalize="none" onSubmitEditing={next} />
            } hint="Your email is your way into SunPay. BVN or NIN verification is not required to get started." />}

            {step === 'password' && <Question colors={colors} title="Make it yours." subtitle="Create a password that’s strong, private, and easy for you to recognize." input={<View>
              <View style={[s.inputRow, { backgroundColor: colors.card, borderColor: password ? (passwordValid ? Colors.green : Colors.gold) : colors.border }]}>
                <TextInput
                  autoFocus
                  value={password}
                  onChangeText={v => { setPassword(v); setError(''); }}
                  placeholder="Create your password"
                  placeholderTextColor={colors.text3}
                  style={[s.input, { flex: 1, borderWidth: 0, color: colors.text, backgroundColor: 'transparent' }]}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={next}
                  returnKeyType="next"
                />
                <TouchableOpacity onPress={() => setShowPass(v => !v)} style={s.passwordToggle} accessibilityLabel={showPass ? 'Hide password' : 'Show password'}>
                  <Icon name={showPass ? 'eye-off' : 'eye'} size={17} color={colors.text3} />
                  <Text style={[s.passwordToggleText, { color: colors.text2 }]}>{showPass ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>

              <View style={[s.passwordChecklist, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[s.passwordChecklistTitle, { color: colors.text }]}>Your password needs:</Text>
                <PasswordRule label="8 or more characters" valid={passwordChecks.length} colors={colors} />
                <PasswordRule label="An uppercase letter" valid={passwordChecks.uppercase} colors={colors} />
                <PasswordRule label="A lowercase letter" valid={passwordChecks.lowercase} colors={colors} />
                <PasswordRule label="A number" valid={passwordChecks.number} colors={colors} />
                <PasswordRule label="A symbol, like ! @ # $" valid={passwordChecks.symbol} colors={colors} />
                <PasswordRule label="No spaces" valid={passwordChecks.noSpaces} colors={colors} />
              </View>
            </View>} hint={passwordValid ? 'Looks good. You will not need to type the password twice.' : 'We’ll check it as you type, so you’ll know exactly what is missing before you continue.'} /> }

            {step === 'phone' && <Question colors={colors} title={phoneReview ? 'One last look.' : 'One last useful detail.'} subtitle={phoneReview ? 'Is this phone number correct?' : 'What’s your phone number?'} input={phoneReview ? (
              <View style={[s.phoneReview, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={s.phoneReviewIcon}><Text style={s.phoneGlyph}>☎</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.phoneReviewLabel, { color: colors.text3 }]}>SunPay phone number</Text>
                  <Text style={[s.phoneReviewNumber, { color: colors.text }]}>{phone}</Text>
                </View>
                <TouchableOpacity onPress={() => setPhoneReview(false)}><Text style={s.inlineText}>Edit</Text></TouchableOpacity>
              </View>
            ) : (
              <TextInput autoFocus value={phone} onChangeText={v => { setPhone(v); setPhoneReview(false); }} placeholder="+234 800 000 0000" placeholderTextColor={colors.text3} style={[s.input, { backgroundColor: colors.card, borderColor: phone ? Colors.gold : colors.border, color: colors.text }]} keyboardType="phone-pad" onSubmitEditing={next} returnKeyType="next" />
            )} hint={phoneReview ? 'Make sure you can receive messages or calls on this number. You can edit it before continuing.' : 'Optional for now. You can complete your profile later.'} optional /> }

            {step === 'referral' && <Question colors={colors} title="Coming with a friend?" subtitle="Have a SunPay referral code?" input={<>
              <TextInput autoFocus value={referralCode} onChangeText={v => { setReferralCode(v.toUpperCase()); setReferralValid(null); }} placeholder="SP-ABC123 (optional)" placeholderTextColor={colors.text3} style={[s.input, { backgroundColor: colors.card, borderColor: referralValid === true ? Colors.green : referralValid === false ? Colors.red : colors.border, color: colors.text }]} autoCapitalize="characters" onSubmitEditing={next} />
              {referralValid === true && <Text style={[s.smallStatus, { color: Colors.green }]}>Valid code — you'll both get 100 SunCredits 🎉</Text>}
              {referralValid === false && <Text style={[s.smallStatus, { color: Colors.red }]}>We couldn't verify that code.</Text>}
              {referralCode && referralValid === null && <TouchableOpacity style={s.checkLink} onPress={() => checkReferralCode(referralCode)} disabled={referralChecking}><Text style={s.inlineText}>{referralChecking ? 'Checking…' : 'Check code →'}</Text></TouchableOpacity>}
            </>} hint="No code? No problem. You can continue without one." optional />}

            {error ? <View style={s.error}><Icon name="alert" size={14} color={Colors.red} /><Text style={s.errorText}>{error}</Text></View> : null}

            <TouchableOpacity style={[s.primary, { opacity: loading ? 0.7 : 1 }]} onPress={next} disabled={loading || (step === 'password' && !passwordValid)} activeOpacity={0.88}>
              {loading ? <ActivityIndicator color="#17100A" /> : <Text style={s.primaryText}>{step === 'referral' ? 'Create my SunPay account' : 'Continue'}</Text>}
            </TouchableOpacity>

            <Text style={[s.trustNote, { color: colors.text3 }]}><Icon name="lock" size={11} color={colors.text3} /> Tier 1 starts with your verified email. Tier 2 adds facial verification, then NIN or BVN — so you can build stronger trust when you're ready.</Text>
          </>
        ) : (
          <View style={s.otpScreen}>
            <View style={s.otpIcon}><Icon name="check" size={25} color={Colors.green} /></View>
            <Text style={[s.otpTitle, { color: colors.text }]}>Account created.</Text>
            <Text style={[s.otpSub, { color: colors.text2 }]}>Your SunPay account is ready. We sent a 6-digit verification code to{`\n`}<Text style={{ color: colors.text, fontFamily: Fonts.lexend.semiBold }}>{email}</Text></Text>
            <View style={s.otpRow}>{otp.map((digit, idx) => <TextInput key={idx} ref={r => { otpRefs.current[idx] = r; }} value={digit} onChangeText={v => handleOtpChange(v, idx)} keyboardType="number-pad" maxLength={1} selectTextOnFocus style={[s.otpBox, { backgroundColor: colors.card, borderColor: digit ? Colors.gold : colors.border, color: colors.text }]} textAlign="center" />)}</View>
            {error ? <Text style={s.errorText}>{error}</Text> : null}
            <TouchableOpacity style={s.primary} onPress={handleVerifyOtp} disabled={loading}>{loading ? <ActivityIndicator color="#17100A" /> : <Text style={s.primaryText}>Verify email</Text>}</TouchableOpacity>
            <TouchableOpacity style={s.ghost} onPress={resend} disabled={loading || resendCooldown > 0}><Text style={[s.ghostText, { color: resendCooldown ? colors.text3 : Colors.gold }]}>{resendCooldown ? `Resend in ${resendCooldown}s` : 'Didn’t get it? Send again'}</Text></TouchableOpacity>
            <View style={[s.otpTrust, { backgroundColor: colors.card, borderColor: colors.border }]}><Icon name="lock" size={15} color={Colors.blue} /><Text style={[s.otpTrustText, { color: colors.text2 }]}>Tier 1 · Email verified. Identity verification is a separate Tier 2 step with facial verification, followed by NIN or BVN.</Text></View>
          </View>
        )}
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function PasswordRule({ label, valid, colors }: { label: string; valid: boolean; colors: typeof Colors.light }) {
  return (
    <View style={stylesStatic.ruleRow}>
      <View style={[stylesStatic.ruleDot, { backgroundColor: valid ? Colors.green : colors.bg3 }]}>
        <Icon name="check" size={9} color={valid ? '#FFFFFF' : colors.text3} />
      </View>
      <Text style={[stylesStatic.ruleText, { color: valid ? Colors.green : colors.text2 }]}>{label}</Text>
    </View>
  );
}

function Question({ colors, title, subtitle, input, hint, optional = false }: { colors: typeof Colors.light; title: string; subtitle: string; input: React.ReactNode; hint: string; optional?: boolean }) {
  return <View style={{ flex: 1 }}><Text style={[stylesStatic.question, { color: colors.text }]}>{title}</Text><Text style={[stylesStatic.subtitle, { color: colors.text2 }]}>{subtitle}{optional ? '  (optional)' : ''}</Text><View style={{ marginTop: 34 }}>{input}</View><Text style={[stylesStatic.hint, { color: colors.text3 }]}>{hint}</Text></View>;
}

const stylesStatic = StyleSheet.create({
  question: { fontFamily: Fonts.lexend.extraBold, fontSize: 29, lineHeight: 37, letterSpacing: -0.7 },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 14, lineHeight: 21, marginTop: 8 },
  hint: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 16, marginTop: 12 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  ruleDot: { width: 17, height: 17, borderRadius: 8.5, alignItems: 'center', justifyContent: 'center' },
  ruleText: { fontFamily: Fonts.lexend.medium, fontSize: 12 },
});

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18, gap: 10 },
  back: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { flex: 1, height: 5, borderRadius: 4, backgroundColor: colors.bg3, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: Colors.gold, borderRadius: 4 },
  stepText: { fontFamily: Fonts.lexend.semiBold, fontSize: 11, width: 28, textAlign: 'right' },
  content: { flex: 1, paddingHorizontal: 26, paddingTop: 26, paddingBottom: 28 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 34 },
  wordmark: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: 1.8 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 18 },
  sunDot: { width: 23, height: 23, borderRadius: 8, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  eyebrowText: { fontFamily: Fonts.lexend.medium, fontSize: 11, color: Colors.gold },
  input: { borderWidth: 1, borderRadius: 17, paddingHorizontal: 16, paddingVertical: 17, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 17, paddingRight: 10 },
  passwordToggle: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 5 },
  passwordToggleText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12 },
  passwordChecklist: { borderWidth: 1, borderRadius: 17, padding: 14, marginTop: 12 },
  passwordChecklistTitle: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, marginBottom: 2 },
  phoneReview: { borderWidth: 1, borderRadius: 17, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 11 },
  phoneReviewIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  phoneGlyph: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, color: '#17100A' },
  phoneReviewLabel: { fontFamily: Fonts.lexend.regular, fontSize: 11 },
  phoneReviewNumber: { fontFamily: Fonts.lexend.semiBold, fontSize: 14, marginTop: 3 },
  inlineAction: { paddingVertical: 13 }, inlineText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.gold },
  checkLink: { paddingVertical: 10 }, smallStatus: { fontFamily: Fonts.lexend.medium, fontSize: 12, marginTop: 7 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 20 }, errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  primary: { marginTop: 26, backgroundColor: Colors.gold, borderRadius: 17, paddingVertical: 17, alignItems: 'center', ...Shadow.gold }, primaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#17100A' },
  trustNote: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15, textAlign: 'center', marginTop: 16 },
  otpScreen: { alignItems: 'center', flex: 1, paddingTop: 24 }, otpIcon: { width: 58, height: 58, borderRadius: 20, backgroundColor: Colors.greenDim, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }, otpTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 27, letterSpacing: -0.5 }, otpSub: { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8 }, otpRow: { flexDirection: 'row', gap: 6, width: '100%', marginTop: 30 }, otpBox: { flex: 1, height: 54, borderWidth: 1.5, borderRadius: 15, fontFamily: Fonts.lexend.extraBold, fontSize: 19 }, ghost: { paddingVertical: 14 }, ghostText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12 }, otpTrust: { flexDirection: 'row', gap: 9, padding: 12, borderRadius: 15, borderWidth: 1, marginTop: 16, alignItems: 'center' }, otpTrustText: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15, flex: 1 },
});
