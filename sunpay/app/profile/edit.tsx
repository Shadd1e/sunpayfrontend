import { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton from '../../components/Skeleton';
import { profile, supabase } from '../../lib/api';

const AVATAR_COLOR_KEY = 'sunpay_avatar_color';
const AVATAR_COLORS = [
  '#F5A623', '#E74C3C', '#3498DB', '#2ECC71',
  '#9B59B6', '#1ABC9C', '#E67E22', '#34495E',
  '#E91E63', '#00BCD4', '#FF5722', '#607D8B',
];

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

  const [avatarColor, setAvatarColor] = useState('#F5A623');
  const [avatarModal, setAvatarModal] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        // Load saved avatar colour
        const savedColor = await AsyncStorage.getItem(AVATAR_COLOR_KEY);
        if (savedColor) setAvatarColor(savedColor);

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

  async function selectAvatarColor(color: string) {
    try {
      await AsyncStorage.setItem(AVATAR_COLOR_KEY, color);
      setAvatarColor(color);
      setAvatarModal(false);
    } catch (e) {
      console.error('[SunPay] avatar color save error:', e);
    }
  }

  const handleSave = async () => {
    if (!name.trim()) { setError('Full name is required.'); return; }
    // FIX H-5: Include phone in the update payload (it was silently dropped before)
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !/^0\d{10}$/.test(trimmedPhone)) {
      setError('Enter a valid 11-digit Nigerian phone number.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess(false);
    try {
      const { error: profileErr } = await profile.update({
        full_name: name.trim(),
        phone: trimmedPhone || undefined,
      });
      if (profileErr) {
        // Handle unique constraint violation on phone number
        if (profileErr.code === '23505' || profileErr.message?.toLowerCase().includes('unique')) {
          throw new Error('That phone number is already registered to another account.');
        }
        throw profileErr;
      }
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
        <View style={{ paddingHorizontal: 20, paddingTop: 24, gap: 28, alignItems: 'center' }}>
          <Skeleton width={72} height={72} radius={36} />
          <View style={{ width: '100%', gap: 24 }}>
            <View style={{ gap: 8 }}>
              <Skeleton width={90} height={9} radius={4} />
              <Skeleton width="100%" height={48} radius={Radius.md} />
            </View>
            <View style={{ gap: 8 }}>
              <Skeleton width={110} height={9} radius={4} />
              <Skeleton width="100%" height={48} radius={Radius.md} />
            </View>
            <View style={{ gap: 8 }}>
              <Skeleton width={100} height={9} radius={4} />
              <Skeleton width="100%" height={48} radius={Radius.md} />
            </View>
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {/* Avatar with colour picker */}
          <View style={s.avatarWrap}>
            <TouchableOpacity onPress={() => setAvatarModal(true)} activeOpacity={0.8} style={s.avatarTouchable}>
              <View style={[s.avatar, { backgroundColor: avatarColor }]}>
                <Text style={s.avatarText}>{initials(name)}</Text>
              </View>
              <View style={[s.editBadge, { backgroundColor: Colors.gold }]}>
                <Icon name="edit" size={10} color="#000" />
              </View>
            </TouchableOpacity>
            <Text style={[s.changeLabel, { color: colors.text3 }]}>Change colour</Text>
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

      {/* Avatar Colour Picker Modal */}
      <Modal
        visible={avatarModal}
        transparent
        animationType="slide"
        onRequestClose={() => setAvatarModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={[s.colorSheet, { backgroundColor: colors.card }]}>
            <Text style={[s.colorSheetTitle, { color: colors.text }]}>Choose Avatar Colour</Text>
            <View style={s.colorGrid}>
              {AVATAR_COLORS.map(color => (
                <TouchableOpacity
                  key={color}
                  onPress={() => selectAvatarColor(color)}
                  activeOpacity={0.8}
                  style={[
                    s.colorCircle,
                    { backgroundColor: color },
                    avatarColor === color && s.colorCircleSelected,
                  ]}
                >
                  <Text style={s.colorCircleText}>{initials(name)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[s.colorCancelBtn, { borderColor: colors.border }]}
              onPress={() => setAvatarModal(false)}
              activeOpacity={0.7}
            >
              <Text style={[s.colorCancelText, { color: colors.text3 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  avatarTouchable: { position: 'relative', marginBottom: 8 },
  avatar: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: Fonts.lexend.extraBold, fontSize: 28, color: '#000' },
  editBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  changeLabel: { fontFamily: Fonts.lexend.regular, fontSize: 11 },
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
  // Avatar modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  colorSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 44 },
  colorSheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3, marginBottom: 20, textAlign: 'center' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginBottom: 24 },
  colorCircle: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  colorCircleSelected: { borderWidth: 3, borderColor: Colors.gold },
  colorCircleText: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, color: '#000' },
  colorCancelBtn: { borderWidth: 1, borderRadius: Radius.full, paddingVertical: 14, alignItems: 'center' },
  colorCancelText: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
});
