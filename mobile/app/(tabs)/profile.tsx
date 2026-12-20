import { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  ActivityIndicator, Share, Alert, Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton from '../../components/Skeleton';
import { profile, wallet, referral, security, supabase } from '../../lib/api';

const AVATAR_COLOR_KEY = 'sunpay_avatar_color';
const AVATAR_COLORS = [
  '#F5A623', '#E74C3C', '#3498DB', '#2ECC71',
  '#9B59B6', '#1ABC9C', '#E67E22', '#34495E',
  '#E91E63', '#00BCD4', '#FF5722', '#607D8B',
];

function initials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('').toUpperCase() || '?';
}

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [profileData, setProfileData]   = useState<any>(null);
  const [sunCredits, setSunCredits]     = useState<number | null>(null);
  const [tapCount, setTapCount]         = useState<number>(0);
  const [billCount, setBillCount]       = useState<number>(0);
  const [loading, setLoading]           = useState(true);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [codeCopied, setCodeCopied]     = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);

  const [avatarColor, setAvatarColor]   = useState('#F5A623');
  const [avatarModal, setAvatarModal]   = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 7, useNativeDriver: true }),
    ]).start();

    const load = async () => {
      try {
        // Load saved avatar colour
        const savedColor = await AsyncStorage.getItem(AVATAR_COLOR_KEY);
        if (savedColor) setAvatarColor(savedColor);

        const [profileRes, userRes, walletRes, trustRes] = await Promise.all([
          profile.get(),
          supabase.auth.getUser(),
          wallet.get(),
          security.getTrustStatus(),
        ]);
        setEmailVerified(!!userRes.data.user?.email_confirmed_at);
        setProfileData({
          ...profileRes.data,
          bvn_verified: !!trustRes.data?.bvn_verified,
          nin_verified: !!trustRes.data?.nin_verified,
          email: profileRes.data?.email || userRes.data.user?.email || '',
        });
        setSunCredits(walletRes.data?.balance ?? 0);

        const uid = userRes.data.user?.id;
        if (uid) {
          const [tapRes, billRes] = await Promise.all([
            supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('user_id', uid).eq('type', 'nfc_tap'),
            supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('user_id', uid).in('type', ['airtime','electricity','cable_tv','data']),
          ]);
          setTapCount(tapRes.count ?? 0);
          setBillCount(billRes.count ?? 0);
        }

        const code = await referral.getMyCode();
        setReferralCode(code);
      } catch (e) {
        console.error('[SunPay] profile load error:', e);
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

  async function handleShareReferral() {
    if (!referralCode) return;
    try {
      await Share.share({
        message: `Join SunPay and we both get 100 SunCredits! Use my referral code: ${referralCode}\nDownload: https://sunpaynigeria.online`,
      });
    } catch (_) {}
  }

  async function handleCopyReferral() {
    if (!referralCode) return;
    try {
      await Share.share({ message: referralCode });
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 3000);
    } catch (_) {}
  }

  const fullName = profileData?.full_name ?? '';
  const email    = profileData?.email     ?? '';
  const phone    = profileData?.phone      ?? '';
  const sunpayId = profileData?.sunpay_id ?? '';
  const bvnVerified = !!profileData?.bvn_verified;
  const ninVerified = !!profileData?.nin_verified;
  // Facial verification is suspended for now — Tier 2 is NIN/BVN only.
  const tier2 = bvnVerified || ninVerified;
  const trustLabel = tier2 ? 'Tier 2 · Identity verified' : emailVerified ? 'Tier 1 · Email verified' : 'Account created';

  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={[s.title, { color: colors.text }]}>Profile</Text>
        <TouchableOpacity
          style={[s.gearBtn, { backgroundColor: colors.bg3 }]}
          onPress={() => router.push('/settings' as any)}
          activeOpacity={0.7}
        >
          <Icon name="settings" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>

      <Animated.ScrollView
        style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
      >
        {/* Hero */}
        <View style={[s.hero, { backgroundColor: colors.card }]}>
          {loading ? (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
              <Skeleton width={64} height={64} radius={32} />
              <Skeleton width={120} height={12} radius={5} style={{ marginTop: 4 }} />
              <Skeleton width={80} height={9} radius={4} />
            </View>
          ) : (
            <>
              {/* Tappable avatar with edit badge */}
              <TouchableOpacity
                onPress={() => setAvatarModal(true)}
                activeOpacity={0.8}
                style={s.avatarWrapper}
              >
                <View style={[s.avatar, { backgroundColor: avatarColor }]}>
                  <Text style={s.avatarText}>{initials(fullName)}</Text>
                </View>
                <View style={[s.editBadge, { backgroundColor: Colors.gold }]}>
                  <Icon name="edit" size={10} color="#000" />
                </View>
              </TouchableOpacity>
              <Text style={[s.profileName, { color: colors.text }]}>{fullName}</Text>
              <Text style={[s.profileEmail, { color: colors.text2 }]}>{phone || 'Phone not added'}</Text>
              {email ? <Text style={[s.profileEmail, { color: colors.text3, marginTop: 2 }]}>{email}</Text> : null}
              <View style={[s.trustBadge, { backgroundColor: tier2 ? Colors.green + '15' : '#4A90E215', borderColor: tier2 ? Colors.green + '35' : '#4A90E235' }]}>
                <View style={[s.trustDot, { backgroundColor: tier2 ? Colors.green : '#4A90E2' }]} />
                <Text style={[s.trustBadgeText, { color: tier2 ? Colors.green : '#4A90E2' }]}>{trustLabel}</Text>
              </View>
              {sunpayId ? (
                <Text style={[s.profileId, { color: colors.text3 }]}>{sunpayId}</Text>
              ) : null}
            </>
          )}
        </View>

        {/* Stats Row */}
        <View style={[s.statsRow, { backgroundColor: colors.card }]}>
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>{tapCount}</Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>Taps</Text>
          </View>
          <View style={[s.statDivider, { backgroundColor: colors.border }]} />
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>
              {sunCredits !== null ? sunCredits.toLocaleString() : '—'}
            </Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>SunCredits</Text>
          </View>
          <View style={[s.statDivider, { backgroundColor: colors.border }]} />
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>{billCount}</Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>Bills Paid</Text>
          </View>
        </View>

        {/* Menu */}
        <View style={s.menuList}>
          {[
            { section: 'Account' },
            { label: 'Personal Information', icon: 'user', route: '/profile/edit' },
            { label: 'Trust & Verification', icon: 'shield', route: '/profile/verification' },
            { label: 'Security', icon: 'lock', route: '/settings' },
            { section: 'SunPay' },
            { label: 'My Card', icon: 'card', route: '/(tabs)/card' },
            { label: 'SunPay Outlets', icon: 'map', route: '/card/get-card' },
            { label: 'Refer & Earn', icon: 'gift', route: '/profile/referral' },
            { section: 'Help' },
            { label: 'Support & Help', icon: 'help-circle', route: '/profile/support' },
            { label: 'Notifications', icon: 'bell', route: '/profile/notifications' },
          ].map((item: any) => item.section ? (
            <Text key={item.section} style={[s.menuSection, { color: colors.text3 }]}>{item.section}</Text>
          ) : (
            <TouchableOpacity
              key={item.route}
              style={[s.menuItem, { backgroundColor: colors.card }]}
              onPress={() => router.push(item.route as any)}
              activeOpacity={0.8}
            >
              <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
                <Icon name={item.icon} size={16} color={Colors.gold} />
              </View>
              <Text style={[s.menuLabel, { color: colors.text }]}>{item.label}</Text>
              <Icon name="chevron-right" size={16} color={colors.text3} />
            </TouchableOpacity>
          ))}

          {/* Sign Out */}
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card }]}
            onPress={() => {
              Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign Out', style: 'destructive', onPress: async () => {
                  const { supabase } = require('../../lib/api');
                  await supabase.auth.signOut();
                  router.replace('/(auth)' as any);
                }},
              ]);
            }}
            activeOpacity={0.8}
          >
            <View style={[s.menuIcon, { backgroundColor: '#FF000018' }]}>
              <Icon name="log-out" size={16} color={Colors.red} />
            </View>
            <Text style={[s.menuLabel, { color: Colors.red }]}>Sign Out</Text>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>
        </View>

        <Text style={[s.brand, { color: colors.text3 }]}>Sun Jade Nigeria Limited · v1.0.0</Text>
      </Animated.ScrollView>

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
                  <Text style={s.colorCircleText}>{initials(fullName)}</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, letterSpacing: -0.5 },
  gearBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  hero: { alignItems: 'center', padding: 24, borderRadius: 20, marginBottom: 12 },
  avatarWrapper: { position: 'relative', marginBottom: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: '#000' },
  editBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  profileName: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3 },
  profileEmail: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 4 },
  trustBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, marginTop: 8 },
  trustDot: { width: 6, height: 6, borderRadius: 3 },
  trustBadgeText: { fontFamily: Fonts.lexend.bold, fontSize: 11 },
  profileId: { fontFamily: Fonts.lexend.bold, fontSize: 12, marginTop: 4, letterSpacing: 0.5 },
  statsRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.lg, marginBottom: 12, paddingVertical: 16 },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.5 },
  statLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 3, letterSpacing: 0.3 },
  statDivider: { width: 1, height: 32 },
  referCard: { borderRadius: Radius.xl, borderWidth: 1, padding: 18, marginBottom: 12 },
  referTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  referIconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  referTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, letterSpacing: -0.2 },
  referSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 3, lineHeight: 16 },
  codeBox: { borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', marginBottom: 14 },
  codeText: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: Colors.gold, letterSpacing: 4 },
  referBtns: { flexDirection: 'row', gap: 10 },
  referBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 12, borderRadius: Radius.full },
  referBtnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  referBtnSecondaryText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  menuSection: { fontFamily: Fonts.lexend.bold, fontSize: 12, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: 14, marginBottom: 2, paddingHorizontal: 4 },
  menuList: { gap: 7, marginBottom: 24 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg },
  menuIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { fontFamily: Fonts.lexend.bold, fontSize: 13, flex: 1 },
  brand: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', letterSpacing: 0.5 },
  // Avatar modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  colorSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 44 },
  colorSheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3, marginBottom: 20, textAlign: 'center' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginBottom: 24 },
  colorCircle: {
    width: 60, height: 60, borderRadius: 30,
    alignItems: 'center', justifyContent: 'center',
  },
  colorCircleSelected: {
    borderWidth: 3, borderColor: Colors.gold,
  },
  colorCircleText: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, color: '#000' },
  colorCancelBtn: { borderWidth: 1, borderRadius: Radius.full, paddingVertical: 14, alignItems: 'center' },
  colorCancelText: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
});
