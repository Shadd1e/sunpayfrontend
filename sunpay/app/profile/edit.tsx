import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { profile, supabase } from '../../lib/api';

function initials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('').toUpperCase() || '?';
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [name, setName]     = useState('');
  const [phone, setPhone]   = useState('');
  const [email, setEmail]   = useState('');
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [profileRes, userRes] = await Promise.all([
          profile.get(),
          supabase.auth.getUser(),
        ]);
        setName(profileRes.data?.full_name ?? '');
        setPhone(profileRes.data?.phone ?? '');
        setEmail(userRes.data.user?.email ?? profileRes.data?.email ?? '');
      } catch (e) {
        console.error('[SunPay] edit profile load error:', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleSave = async () => {
    if (!name.trim()) { setError('Full name is required.'); return; }
    setSaving(true);
    setError('');
    setSuccess(false);
    try {
      const { error: profileErr } = await profile.update({ full_name: name.trim() });
      if (profileErr) throw profileErr;
      setSuccess(true);
      setTimeout(() => router.back(), 1200);
    } catch (e: any) {
      console.error('[SunPay] profile update error:', e);
      setError(e?.message ?? 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as any)}
          activeOpacity={0.7}
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={s.title}>Edit Profile</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={Colors.gold} style={{ marginTop: 60 }} />
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {/* Avatar */}
          <View style={s.avatarWrap}>
            <View style={s.avatar}>
              <Text style={s.avatarText}>{initials(name)}</Text>
            </View>
          </View>

          {/* Full Name */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>FULL NAME</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              placeholder="First and last name"
              placeholderTextColor={colors.text3}
            />
          </View>

          {/* Phone */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>PHONE NUMBER</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="e.g. 08012345678"
              placeholderTextColor={colors.text3}
            />
          </View>

          {/* Email — display only */}
          <View style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>EMAIL ADDRESS</Text>
            <View style={[s.emailRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <Text style={[s.emailValue, { color: colors.text2 }]} numberOfLines={1}>
                {email || '—'}
              </Text>
            </View>
            <Text style={[s.emailNote, { color: colors.text3 }]}>
              Contact support to change your email.
            </Text>
          </View>

          {error ? (
            <View style={s.errorRow}>
              <Icon name="alert" size={13} color={Colors.red} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[s.btn, { opacity: saving ? 0.7 : 1 }]}
            onPress={handleSave}
            activeOpacity={0.85}
            disabled={saving}
          >
            {saving
              ? <ActivityIndicator color="#000" />
              : <Text style={s.btnText}>{success ? '✓ Saved' : 'Save Changes'}</Text>
            }
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, color: colors.text },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  avatarWrap: { alignItems: 'center', marginBottom: 32 },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: Fonts.lexend.extraBold, fontSize: 28, color: '#000' },
  fieldWrap: { marginBottom: 16 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 7 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  emailRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, gap: 10 },
  emailValue: { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  emailNote: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 6, lineHeight: 16 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red, flex: 1 },
  btn: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 8, shadowColor: Colors.gold, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
});
