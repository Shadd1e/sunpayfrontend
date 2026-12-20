import { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Animated,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import SunPayLogo from '../../components/SunPayLogo';
import { auth } from '../../lib/api';

type Step = 'email' | 'sent';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [step, setStep]     = useState<Step>('email');
  const [email, setEmail]   = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState('');

  const fadeAnim = useRef(new Animated.Value(0)).current;

  useState(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  });

  async function handleSend() {
    if (!email.trim()) { setError('Please enter your email address.'); return; }
    setLoading(true);
    setError('');
    try {
      const { error: resetErr } = await auth.resetPassword(email.trim());
      if (resetErr) {
        // Don't reveal if email exists — always show "sent" for security
        if (!resetErr.message.toLowerCase().includes('rate')) {
          setStep('sent');
          return;
        }
        setError('Too many attempts. Please wait a few minutes and try again.');
      } else {
        setStep('sent');
      }
    } catch (_) {
      // Still show sent — don't leak whether email exists
      setStep('sent');
    }
    setLoading(false);
  }

  const s = styles(colors);

  if (step === 'sent') {
    return (
      <Animated.View style={[s.root, { opacity: fadeAnim, justifyContent: 'center', alignItems: 'center', padding: 32 }]}>
        <View style={[s.iconWrap, { backgroundColor: Colors.gold + '18' }]}>
          <Icon name="mail" size={36} color={Colors.gold} strokeWidth={1.5} />
        </View>
        <Text style={[s.title, { color: colors.text }]}>Check your email</Text>
        <Text style={[s.subtitle, { color: colors.text2 }]}>
          If an account exists for{' '}
          <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{email}</Text>
          {', we\'ve sent a password reset link.'}
        </Text>
        <Text style={[s.note, { color: colors.text3 }]}>
          The link expires in 1 hour. Check your spam folder if you don't see it.
        </Text>
        <TouchableOpacity
          style={s.btnPrimary}
          onPress={() => router.replace('/(auth)/login')}
          activeOpacity={0.85}
        >
          <Text style={s.btnPrimaryText}>Back to Sign In</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)/login')}
          activeOpacity={0.7}
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>

        <Animated.View style={{ opacity: fadeAnim }}>
          <View style={s.header}>
            <SunPayLogo variant={isDark ? 'dark' : 'light'} width={44} height={44} />
            <View style={{ marginLeft: 12 }}>
              <Text style={s.wordmark}>SUN<Text style={s.wordmarkAccent}>PAY</Text></Text>
            </View>
          </View>

          <View style={s.titleBlock}>
            <Text style={[s.title, { textAlign: 'left', fontSize: 30 }]}>
              Reset your{'\n'}<Text style={s.titleAccent}>password.</Text>
            </Text>
            <Text style={[s.subtitle, { color: colors.text2, textAlign: 'left', marginTop: 8 }]}>
              Enter the email address on your account and we'll send you a reset link.
            </Text>
          </View>

          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>EMAIL ADDRESS</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={email}
              onChangeText={t => { setEmail(t); setError(''); }}
              placeholder="john@email.com"
              placeholderTextColor={colors.text3}
              keyboardType="email-address"
              autoCapitalize="none"
              autoFocus
            />
          </View>

          {!!error && (
            <View style={s.errorRow}>
              <Icon name="alert" size={13} color={Colors.red} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[s.btnPrimary, { opacity: loading ? 0.7 : 1, marginTop: 28 }]}
            onPress={handleSend}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnPrimaryText}>Send Reset Link</Text>
            }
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
  titleBlock: { marginBottom: 32 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, textAlign: 'center', letterSpacing: -0.4 },
  titleAccent: { color: Colors.gold },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  note: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 12, marginBottom: 32 },
  fieldWrap: { gap: 7 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 12, letterSpacing: 1.2 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  btnPrimary: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  btnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
  iconWrap: { width: 88, height: 88, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
});
