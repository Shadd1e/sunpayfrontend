import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Animated, Modal, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { identity, security, supabase } from '../../lib/api';

type Tier = 1 | 2;

export default function VerificationScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [trust, setTrust] = useState<any>(null);
  const [phone, setPhone] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [openTier, setOpenTier] = useState<Tier | null>(null);
  const [unlockedTier, setUnlockedTier] = useState<Tier | null>(null);
  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [identityType, setIdentityType] = useState<'NIN' | 'BVN'>('NIN');
  const [identityNumber, setIdentityNumber] = useState('');
  const [submittingIdentity, setSubmittingIdentity] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  async function refresh() {
    const userRes = await supabase.auth.getUser();
    const userId = userRes.data.user?.id;
    const [trustRes, profileRes] = await Promise.all([
      security.getTrustStatus(),
      userId ? supabase.from('profiles').select('phone').eq('id', userId).single() : Promise.resolve({ data: null } as any),
    ]);
    setEmailVerified(!!userRes.data.user?.email_confirmed_at);
    setTrust(trustRes.data ?? null);
    setPhone(profileRes.data?.phone ?? '');
  }

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    refresh();
  }, []);

  const bvnVerified = !!trust?.bvn_verified;
  const ninVerified = !!trust?.nin_verified;
  // Facial verification is suspended for now — Tier 2 is complete on
  // NIN or BVN alone.
  const tier2Complete = bvnVerified || ninVerified;

  function requestUnlock(tier: Tier) {
    setOpenTier(tier);
    setPassword('');
  }

  async function unlockTier() {
    setUnlocking(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) throw new Error('No sign-in email is available for this account.');
      if (!password) throw new Error('Enter your password to continue.');
      const { error } = await supabase.auth.signInWithPassword({ email: user.email, password });
      if (error) throw error;
      setUnlockedTier(openTier);
      setOpenTier(null);
      setPassword('');
    } catch (e: any) {
      Alert.alert('Password required', e?.message ?? 'We could not confirm your password.');
    } finally { setUnlocking(false); }
  }

  async function submitIdentity() {
    const cleaned = identityNumber.replace(/\D/g, '');
    if (cleaned.length !== 11) {
      Alert.alert(`Invalid ${identityType}`, `${identityType} numbers must contain 11 digits.`);
      return;
    }
    setSubmittingIdentity(true);
    try {
      const { data, error } = identityType === 'NIN'
        ? await identity.verifyNin(cleaned)
        : await identity.verifyBvn(cleaned);

      if (error || data?.ok === false) {
        Alert.alert(`${identityType} not verified`, data?.error ?? error?.message ?? 'Could not verify that number. Check it and try again.');
        return;
      }

      setIdentityNumber('');
      await refresh();
      Alert.alert(
        'Verified',
        data?.matched_name
          ? `${identityType} verified — matched to ${data.matched_name}.`
          : `${identityType} verified successfully.`,
      );
    } catch (e: any) {
      Alert.alert('Something went wrong', e?.message ?? 'Please try again shortly.');
    } finally {
      setSubmittingIdentity(false);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={styles.header}>
        <TouchableOpacity style={[styles.back, { backgroundColor: colors.bg3 }]} onPress={() => router.back()}>
          <Icon name="chevron-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Trust & verification</Text>
        <View style={{ width: 36 }} />
      </View>

      <Animated.ScrollView style={{ opacity: fade }} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.heroIcon}><Icon name="shield" size={27} color={Colors.gold} /></View>
          <Text style={[styles.heroTitle, { color: colors.text }]}>Build your SunPay trust level</Text>
          <Text style={[styles.heroSub, { color: colors.text2 }]}>Phone is required for every account. Tier 1 confirms your account details; Tier 2 adds identity verification.</Text>
        </View>

        <TierCard
          tier={1}
          label="ACCOUNT"
          color="#4A90E2"
          title="Tier 1"
          summary="Email + phone number"
          status={emailVerified && !!phone ? 'Ready' : 'Complete your details'}
          open={unlockedTier === 1}
          colors={colors}
          onPress={() => requestUnlock(1)}
        >
          <Benefit icon="mail" title="Email verified" body={emailVerified ? 'Your email address is verified.' : 'Verify your email to complete the account layer.'} done={emailVerified} colors={colors} />
          <Benefit icon="phone" title="Phone number" body={phone ? phone : 'A phone number is required on every SunPay account.'} done={!!phone} colors={colors} />
          <Text style={[styles.plusTitle, { color: colors.text }]}>What Tier 1 gives you</Text>
          <Bullet text="A verified account identity layer." colors={colors} />
          <Bullet text="A clear starting trust status inside SunPay." colors={colors} />
          <Bullet text="A required phone number alongside your email account." colors={colors} />
        </TierCard>

        <TierCard
          tier={2}
          label="IDENTITY"
          color={Colors.green}
          title="Tier 2"
          summary="NIN or BVN"
          status={tier2Complete ? 'Identity verified' : 'Not completed'}
          open={unlockedTier === 2}
          colors={colors}
          onPress={() => requestUnlock(2)}
        >
          <Benefit icon="shield" title="NIN or BVN" body={ninVerified || bvnVerified ? `${ninVerified ? 'NIN' : 'BVN'} verified.` : 'Adds a government identity signal to the account.'} done={bvnVerified || ninVerified} colors={colors} />
          <Text style={[styles.plusTitle, { color: colors.text }]}>What Tier 2 is designed to add</Text>
          <Bullet text="A stronger identity trust badge." colors={colors} />
          <Bullet text="Higher-trust payment context for supported features." colors={colors} />
          <Bullet text="Eligibility for higher limits where SunPay enables them." colors={colors} />

          <View style={[styles.identityBox, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
            <Text style={[styles.identityTitle, { color: colors.text }]}>Identity details</Text>
            <Text style={[styles.identitySub, { color: colors.text3 }]}>Choose one identity number to continue. Your entry is not treated as verified until the identity service confirms it.</Text>
            <View style={styles.identityToggle}>
              {(['NIN', 'BVN'] as const).map(type => (
                <TouchableOpacity key={type} style={[styles.identityTab, identityType === type && styles.identityTabActive]} onPress={() => setIdentityType(type)} activeOpacity={0.8}>
                  <Text style={[styles.identityTabText, { color: identityType === type ? '#000' : colors.text2 }]}>{type}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={[styles.identityInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
              value={identityNumber}
              onChangeText={v => setIdentityNumber(v.replace(/\D/g, '').slice(0, 11))}
              placeholder={`Enter ${identityType} number`}
              placeholderTextColor={colors.text3}
              keyboardType="number-pad"
              secureTextEntry
            />
            {(identityType === 'NIN' ? ninVerified : bvnVerified) ? (
              <View style={[styles.identityVerifiedBox, { backgroundColor: Colors.greenDim }]}>
                <Icon name="check" size={13} color={Colors.green} />
                <Text style={[styles.identityVerifiedText, { color: Colors.green }]}>{identityType} is verified on this account.</Text>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.identityBtn, (identityNumber.length !== 11 || submittingIdentity) && { opacity: 0.5 }]}
                disabled={identityNumber.length !== 11 || submittingIdentity}
                onPress={submitIdentity}
                activeOpacity={0.85}
              >
                {submittingIdentity ? <ActivityIndicator color="#000" /> : <Text style={styles.identityBtnText}>Continue verification</Text>}
              </TouchableOpacity>
            )}
          </View>
        </TierCard>

        <View style={[styles.info, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
          <Icon name="lock" size={15} color={colors.text3} />
          <Text style={[styles.infoText, { color: colors.text3 }]}>Opening a tier asks for your password again because verification details are sensitive. SunPay does not show your password after it is entered.</Text>
        </View>
      </Animated.ScrollView>

      <Modal visible={openTier !== null} transparent animationType="fade" onRequestClose={() => setOpenTier(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.passwordSheet, { backgroundColor: colors.card }]}>
            <View style={styles.handle} />
            <View style={styles.lockCircle}><Icon name="lock" size={20} color="#000" /></View>
            <Text style={[styles.passwordTitle, { color: colors.text }]}>Confirm it is you</Text>
            <Text style={[styles.passwordSub, { color: colors.text3 }]}>Enter your SunPay password to view {openTier === 1 ? 'Tier 1 account details' : 'Tier 2 identity verification'}.</Text>
            <TextInput
              style={[styles.passwordInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.text3}
              secureTextEntry
              autoFocus
              onSubmitEditing={unlockTier}
            />
            <TouchableOpacity style={[styles.identityBtn, unlocking && { opacity: 0.6 }]} onPress={unlockTier} disabled={unlocking} activeOpacity={0.85}>
              {unlocking ? <ActivityIndicator color="#000" /> : <Text style={styles.identityBtnText}>Unlock securely</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} onPress={() => setOpenTier(null)}><Text style={[styles.cancelText, { color: colors.text3 }]}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function TierCard({ tier, label, color, title, summary, status, open, colors, onPress, children }: any) {
  return (
    <View style={styles.tierWrap}>
      <TouchableOpacity style={[styles.tierHeader, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={onPress} activeOpacity={0.82}>
        <View style={[styles.tierIcon, { backgroundColor: color + '18' }]}><Text style={[styles.tierNumber, { color }]}>0{tier}</Text></View>
        <View style={{ flex: 1 }}><Text style={[styles.tierTitle, { color: colors.text }]}>{title}</Text><Text style={[styles.tierSummary, { color: colors.text3 }]}>{summary}</Text></View>
        <View style={[styles.statusPill, { backgroundColor: color + '15' }]}><Text style={[styles.statusText, { color }]}>{status}</Text></View>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} color={colors.text3} />
      </TouchableOpacity>
      {open ? <View style={[styles.tierBody, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View> : null}
    </View>
  );
}

function Benefit({ icon, title, body, done, colors }: any) {
  return <View style={styles.benefit}><View style={[styles.benefitIcon, { backgroundColor: done ? Colors.greenDim : Colors.goldDim }]}><Icon name={icon} size={15} color={done ? Colors.green : Colors.gold} /></View><View style={{ flex: 1 }}><View style={styles.benefitTitleRow}><Text style={[styles.benefitTitle, { color: colors.text }]}>{title}</Text>{done ? <View style={styles.done}><Icon name="check" size={9} color="#fff" /></View> : null}</View><Text style={[styles.benefitBody, { color: colors.text3 }]}>{body}</Text></View></View>
}

function Bullet({ text, colors }: any) { return <View style={styles.bullet}><View style={styles.bulletDot} /><Text style={[styles.bulletText, { color: colors.text2 }]}>{text}</Text></View>; }

const styles = StyleSheet.create({
  root: { flex: 1 }, header: { paddingHorizontal: 20, paddingTop: 55, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, headerTitle: { fontFamily: Fonts.lexend.bold, fontSize: 15 }, content: { paddingHorizontal: 20, paddingBottom: 35 },
  hero: { borderWidth: 1, borderRadius: 24, padding: 20, marginBottom: 22 }, heroIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: Colors.gold + '15', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }, heroTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 21 }, heroSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18, marginTop: 7 },
  tierWrap: { marginBottom: 14 }, tierHeader: { minHeight: 72, borderWidth: 1, borderRadius: 20, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, tierIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, tierNumber: { fontFamily: Fonts.lexend.extraBold, fontSize: 14 }, tierTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 14 }, tierSummary: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 3 }, statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5, maxWidth: 100 }, statusText: { fontFamily: Fonts.lexend.bold, fontSize: 10, textAlign: 'center' }, tierBody: { borderWidth: 1, borderTopWidth: 0, borderBottomLeftRadius: 20, borderBottomRightRadius: 20, padding: 15, marginTop: -8, paddingTop: 21 },
  benefit: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 13 }, benefitIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, benefitTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, benefitTitle: { fontFamily: Fonts.lexend.bold, fontSize: 12 }, benefitBody: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15, marginTop: 3 }, done: { width: 14, height: 14, borderRadius: 7, backgroundColor: Colors.green, alignItems: 'center', justifyContent: 'center' },
  plusTitle: { fontFamily: Fonts.lexend.bold, fontSize: 12, marginTop: 5, marginBottom: 8 }, bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 7 }, bulletDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.gold, marginTop: 5 }, bulletText: { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15 },
  identityBox: { borderWidth: 1, borderRadius: 17, padding: 13, marginTop: 12 }, identityTitle: { fontFamily: Fonts.lexend.bold, fontSize: 12 }, identitySub: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15, marginTop: 4, marginBottom: 11 }, identityToggle: { flexDirection: 'row', backgroundColor: '#0000000A', borderRadius: 12, padding: 3, marginBottom: 9 }, identityTab: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' }, identityTabActive: { backgroundColor: Colors.gold }, identityTabText: { fontFamily: Fonts.lexend.bold, fontSize: 12 }, identityInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 13, fontFamily: Fonts.lexend.regular, fontSize: 13, marginBottom: 9 }, identityBtn: { backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 14, alignItems: 'center' }, identityBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: '#000' }, identityVerifiedBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, padding: 12 }, identityVerifiedText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  info: { borderWidth: 1, borderRadius: 16, padding: 13, flexDirection: 'row', gap: 9, alignItems: 'flex-start', marginTop: 6 }, infoText: { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(8,11,17,0.62)', justifyContent: 'flex-end' }, passwordSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28 }, handle: { width: 38, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.45, alignSelf: 'center', marginBottom: 18 }, lockCircle: { width: 48, height: 48, borderRadius: 16, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }, passwordTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 20 }, passwordSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 16, marginTop: 5, marginBottom: 14 }, passwordInput: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 10 }, cancel: { alignItems: 'center', paddingVertical: 13 }, cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
});
