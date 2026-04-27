import { useRef, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView, ActivityIndicator, Share, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { profile, wallet, referral, supabase } from '../../lib/api';

function initials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('').toUpperCase() || '?';
}

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [profileData, setProfileData]   = useState<any>(null);
  const [sunCoins, setSunCoins]         = useState<number | null>(null);
  const [tapCount, setTapCount]         = useState<number>(0);
  const [billCount, setBillCount]       = useState<number>(0);
  const [loading, setLoading]           = useState(true);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [codeCopied, setCodeCopied]     = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 7, useNativeDriver: true }),
    ]).start();

    const load = async () => {
      try {
        const [profileRes, userRes, walletRes] = await Promise.all([
          profile.get(),
          supabase.auth.getUser(),
          wallet.get(),
        ]);
        setProfileData({
          ...profileRes.data,
          email: profileRes.data?.email || userRes.data.user?.email || '',
        });
        setSunCoins(walletRes.data?.balance ?? 0);

        const uid = userRes.data.user?.id;
        if (uid) {
          const [tapRes, billRes] = await Promise.all([
            supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('user_id', uid).eq('type', 'tap'),
            supabase.from('transactions').select('*', { count: 'exact', head: true }).eq('user_id', uid).eq('type', 'bill'),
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

  async function handleShareReferral() {
    if (!referralCode) return;
    try {
      await Share.share({
        message: `Join SunPay and we both get 100 SunCoins! Use my referral code: ${referralCode}\nDownload: https://sunpay.com.ng`,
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
  const sunpayId = profileData?.sunpay_id ?? '';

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
        <View style={[s.hero, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {loading ? (
            <ActivityIndicator color={Colors.gold} style={{ marginVertical: 8 }} />
          ) : (
            <>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{initials(fullName)}</Text>
              </View>
              <Text style={[s.profileName, { color: colors.text }]}>{fullName}</Text>
              <Text style={[s.profileEmail, { color: colors.text2 }]}>{email}</Text>
              {sunpayId ? (
                <Text style={[s.profileId, { color: colors.text3 }]}>{sunpayId}</Text>
              ) : null}
            </>
          )}
        </View>

        {/* Stats Row */}
        <View style={[s.statsRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>{tapCount}</Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>Taps</Text>
          </View>
          <View style={[s.statDivider, { backgroundColor: colors.border }]} />
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>
              {sunCoins !== null ? sunCoins.toLocaleString() : '—'}
            </Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>SunCoins</Text>
          </View>
          <View style={[s.statDivider, { backgroundColor: colors.border }]} />
          <View style={s.statItem}>
            <Text style={[s.statValue, { color: colors.text }]}>{billCount}</Text>
            <Text style={[s.statLabel, { color: colors.text3 }]}>Bills Paid</Text>
          </View>
        </View>

        {/* Refer & Earn */}
        {referralCode ? (
          <View style={[s.referCard, { backgroundColor: colors.card, borderColor: Colors.gold + '40' }]}>
            <View style={s.referTop}>
              <View style={[s.referIconWrap, { backgroundColor: Colors.goldDim }]}>
                <Icon name="star" size={18} color={Colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.referTitle, { color: colors.text }]}>Refer & Earn</Text>
                <Text style={[s.referSub, { color: colors.text3 }]}>
                  You and your friend each get 100 SunCoins
                </Text>
              </View>
            </View>

            <View style={[s.codeBox, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <Text style={s.codeText}>{referralCode}</Text>
            </View>

            <View style={s.referBtns}>
              <TouchableOpacity
                style={[s.referBtn, { backgroundColor: Colors.gold }]}
                onPress={handleShareReferral}
                activeOpacity={0.85}
              >
                <Icon name="share" size={15} color="#000" />
                <Text style={s.referBtnPrimaryText}>Share</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.referBtn, { backgroundColor: colors.bg3, borderWidth: 1, borderColor: colors.border }]}
                onPress={handleCopyReferral}
                activeOpacity={0.85}
              >
                <Icon name="copy" size={15} color={codeCopied ? Colors.green : colors.text} />
                <Text style={[s.referBtnSecondaryText, { color: codeCopied ? Colors.green : colors.text }]}>
                  {codeCopied ? 'Copied!' : 'Copy'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Edit Profile */}
        <View style={s.menuList}>
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/profile/edit' as any)}
            activeOpacity={0.8}
          >
            <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
              <Icon name="edit" size={16} color={Colors.gold} />
            </View>
            <Text style={[s.menuLabel, { color: colors.text }]}>Edit Profile</Text>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>
        </View>

        <Text style={[s.brand, { color: colors.text3 }]}>Sun Jade Nigeria Limited · v1.0.0</Text>
      </Animated.ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, letterSpacing: -0.5 },
  gearBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  hero: { alignItems: 'center', padding: 24, borderRadius: 20, borderWidth: 1, marginBottom: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarText: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: '#000' },
  profileName: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3 },
  profileEmail: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 4 },
  profileId: { fontFamily: Fonts.lexend.bold, fontSize: 11, marginTop: 4, letterSpacing: 0.5 },
  statsRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.lg, borderWidth: 1, marginBottom: 12, paddingVertical: 16 },
  statItem: { flex: 1, alignItems: 'center' },
  statValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.5 },
  statLabel: { fontFamily: Fonts.lexend.regular, fontSize: 10, marginTop: 3, letterSpacing: 0.3 },
  statDivider: { width: 1, height: 32 },
  referCard: { borderRadius: Radius.xl, borderWidth: 1.5, padding: 18, marginBottom: 12 },
  referTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  referIconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  referTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, letterSpacing: -0.2 },
  referSub: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 3, lineHeight: 16 },
  codeBox: { borderRadius: Radius.md, borderWidth: 1, paddingVertical: 12, alignItems: 'center', marginBottom: 14 },
  codeText: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: Colors.gold, letterSpacing: 4 },
  referBtns: { flexDirection: 'row', gap: 10 },
  referBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 12, borderRadius: Radius.full },
  referBtnPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  referBtnSecondaryText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  menuList: { gap: 7, marginBottom: 24 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg, borderWidth: 1 },
  menuIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { fontFamily: Fonts.lexend.bold, fontSize: 12.5, flex: 1 },
  brand: { fontFamily: Fonts.lexend.regular, fontSize: 10, textAlign: 'center', letterSpacing: 0.5 },
});
