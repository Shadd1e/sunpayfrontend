// app/reset-password.tsx
// Handles the sunpay://reset-password?access_token=...&refresh_token=... deep link.
// Restores the session from the tokens in the URL, then lets the user set a new password.

import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Animated,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors, Fonts, Radius } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from '../components/Icon';
import SunPayLogo from '../components/SunPayLogo';
import { supabase, auth } from '../lib/api';

type Phase = 'loading' | 'form' | 'success' | 'invalid';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const params = useLocalSearchParams<{
    access_token?: string;
    refresh_token?: string;
  }>();

  const [phase, setPhase]       = useState<Phase>('loading');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [showCf, setShowCf]     = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const fadeAnim = useRef(new Animated.Value(0)).current;

  function fadeIn() {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }

  // On mount, restore session from the tokens passed via deep link
  useEffect(() => {
    async function restoreSession() {
      const accessToken  = params.access_token;
      const refreshToken = params.refresh_token;

      if (!accessToken || !refreshToken) {
        setPhase('invalid');
        fadeIn();
        return;
      }

      try {
        const { error: sessionErr } = await supabase.auth.setSession({
          access_token:  accessToken,
          refresh_token: refreshToken,
        });

        if (sessionErr) {
          setPhase('invalid');
        } else {
          setPhase('form');
        }
      } catch (_) {
        setPhase('invalid');
      }
      fadeIn();
    }

    restoreSession();
  }, []);

  async function handleSubmit() {
    if (!password) { setError('Please enter a new password.'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError("Passwords don't match."); return; }

    setLoading(true);
    setError('');

    try {
      const { error: updateErr } = await auth.updatePassword(password);
      if (updateErr) {
        setError(updateErr.message ?? 'Failed to update password. Try again.');
      } else {
        // Sign out so they log in fresh with the new password
        await supabase.auth.signOut();
        setPhase('success');
        fadeIn();
      }
    } catch (_) {
      setError('Something went wrong. Please try again.');
    }

    setLoading(false);
  }

  const s = styles(colors);

  // ─── Loading ────────────────────────────────────────────────
  if (phase === 'loading') {
    return (
      <View style={[s.root, s.centered]}>
        <ActivityIndicator size="large" color={Colors.gold} />
        <Text style={[s.loadingText, { color: colors.text2 }]}>Verifying link…</Text>
      </View>
    );
  }

  // ─── Invalid / Expired link ──────────────────────────────────
  if (phase === 'invalid') {
    return (
      <Animated.View style={[s.root, s.centered, { opacity: fadeAnim, padding: 32 }]}>
        <View style={[s.iconWrap, { backgroundColor: Colors.red + '18' }]}>
          <Icon name="alert-circle" size={36} color={Colors.red} strokeWidth={1.5} />
        </View>
        <Text style={[s.title, { color: colors.text }]}>Link expired</Text>
        <Text style={[s.subtitle, { color: colors.text2, textAlign: 'center' }]}>
          This password reset link is invalid or has expired. Reset links are valid for 1 hour.
        </Text>
        <TouchableOpacity
          style={[s.btnPrimary, { marginTop: 32 }]}
          onPress={() => router.replace('/(auth)/forgot-password')}
          activeOpacity={0.85}
        >
          <Text style={s.btnPrimaryText}>Request a New Link</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{ marginTop: 16 }}
          onPress={() => router.replace('/(auth)/login')}
          activeOpacity={0.7}
        >
          <Text style={[s.linkText, { color: colors.text3 }]}>Back to Sign In</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  // ─── Success ────────────────────────────────────────────────
  if (phase === 'success') {
    return (
      <Animated.View style={[s.root, s.centered, { opacity: fadeAnim, padding: 32 }]}>
        <View style={[s.iconWrap, { backgroundColor: Colors.gold + '18' }]}>
          <Icon name="check-circle" size={36} color={Colors.gold} strokeWidth={1.5} />
        </View>
        <Text style={[s.title, { color: colors.text }]}>Password updated</Text>
        <Text style={[s.subtitle, { color: colors.text2, textAlign: 'center' }]}>
          Your password has been changed successfully. Sign in with your new password.
        </Text>
        <TouchableOpacity
          style={[s.btnPrimary, { marginTop: 32 }]}
          onPress={() => router.replace('/(auth)/login')}
          activeOpacity={0.85}
        >
          <Text style={s.btnPrimaryText}>Sign In</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  // ─── Form ────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: fadeAnim, flex: 1 }}>
          <View style={s.header}>
            <SunPayLogo variant={isDark ? 'dark' : 'light'} width={44} height={44} />
            <View style={{ marginLeft: 12 }}>
              <Text style={s.wordmark}>
                SUN<Text style={s.wordmarkAccent}>PAY</Text>
              </Text>
            </View>
          </View>

          <View style={s.titleBlock}>
            <Text style={[s.title, { textAlign: 'left', fontSize: 30 }]}>
              New{'\n'}<Text style={s.titleAccent}>password.</Text>
            </Text>
            <Text style={[s.subtitle, { color: colors.text2, textAlign: 'left', marginTop: 8 }]}>
              Choose a strong password — at least 8 characters.
            </Text>
          </View>

          {/* New password */}
          <View style={[s.fieldWrap, { marginBottom: 16 }]}>
            <Text style={[s.label, { color: colors.text3 }]}>NEW PASSWORD</Text>
            <View style={s.inputRow}>
              <TextInput
                style={[s.input, s.inputFlex, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={password}
                onChangeText={t => { setPassword(t); setError(''); }}
                placeholder="••••••••"
                placeholderTextColor={colors.text3}
                secureTextEntry={!showPw}
                autoCapitalize="none"
                autoFocus
              />
              <TouchableOpacity style={s.eyeBtn} onPress={() => setShowPw(v => !v)} activeOpacity={0.7}>
                <Icon name={showPw ? 'eye-off' : 'eye'} size={18} color={colors.text3} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Confirm password */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>CONFIRM PASSWORD</Text>
            <View style={s.inputRow}>
              <TextInput
                style={[s.input, s.inputFlex, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={confirm}
                onChangeText={t => { setConfirm(t); setError(''); }}
                placeholder="••••••••"
                placeholderTextColor={colors.text3}
                secureTextEntry={!showCf}
                autoCapitalize="none"
              />
              <TouchableOpacity style={s.eyeBtn} onPress={() => setShowCf(v => !v)} activeOpacity={0.7}>
                <Icon name={showCf ? 'eye-off' : 'eye'} size={18} color={colors.text3} />
              </TouchableOpacity>
            </View>
          </View>

          {!!error && (
            <View style={s.errorRow}>
              <Icon name="alert" size={13} color={Colors.red} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[s.btnPrimary, { opacity: loading ? 0.7 : 1, marginTop: 32 }]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnPrimaryText}>Update Password</Text>
            }
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root:         { flex: 1, backgroundColor: colors.bg },
  centered:     { justifyContent: 'center', alignItems: 'center' },
  scroll:       { flexGrow: 1, paddingHorizontal: 26, paddingTop: 56, paddingBottom: 40 },
  header:       { flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  wordmark:     { fontFamily: Fonts.lexend.extraBold, fontSize: 20, color: colors.text, letterSpacing: 2 },
  wordmarkAccent: { color: Colors.gold },
  titleBlock:   { marginBottom: 32 },
  title:        { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, textAlign: 'center', letterSpacing: -0.4 },
  titleAccent:  { color: Colors.gold },
  subtitle:     { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  fieldWrap:    { gap: 7 },
  label:        { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2 },
  inputRow:     { flexDirection: 'row', alignItems: 'center' },
  input:        { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  inputFlex:    { flex: 1 },
  eyeBtn:       { position: 'absolute', right: 14 },
  errorRow:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  errorText:    { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  btnPrimary:   { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  btnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000', letterSpacing: 0.3 },
  iconWrap:     { width: 88, height: 88, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  loadingText:  { fontFamily: Fonts.lexend.regular, fontSize: 13, marginTop: 16 },
  linkText:     { fontFamily: Fonts.lexend.regular, fontSize: 13 },
});
