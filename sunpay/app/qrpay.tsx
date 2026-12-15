import React from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, SafeAreaView, StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from '../components/Icon';
import SunPayLogo from '../components/SunPayLogo';
import GlowOrb from '../components/GlowOrb';

export default function QRPayScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const s = styles(colors);

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <GlowOrb size={420} style={s.glow} />

      <View style={s.topbar}>
        <TouchableOpacity style={[s.closeBtn, { backgroundColor: colors.bg3 }]} onPress={() => router.back()} activeOpacity={0.8}>
          <Icon name="chevron-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={s.brandRow}>
          <SunPayLogo variant={isDark ? 'dark' : 'light'} width={27} height={27} />
          <Text style={[s.brand, { color: colors.text }]}>SUN<Text style={{ color: Colors.gold }}>PAY</Text></Text>
        </View>
        <View style={s.closeSpacer} />
      </View>

      <View style={s.content}>
        <View style={[s.heroIcon, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.heroInner}>
            <Icon name="qr" size={42} color={Colors.gold} />
            <View style={s.pauseBadge}>
              <Icon name="freeze" size={14} color={Colors.red} />
            </View>
          </View>
        </View>

        <View style={s.statusPill}>
          <View style={s.statusDot} />
          <Text style={s.statusText}>TEMPORARILY SUSPENDED</Text>
        </View>

        <Text style={[s.title, { color: colors.text }]}>QR Pay is taking a pause.</Text>
        <Text style={[s.body, { color: colors.text2 }]}>
          We have temporarily suspended QR Pay while we complete the remaining product and payment safeguards. No QR payment will be started from this screen.
        </Text>

        <View style={[s.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.infoRow}>
            <View style={[s.infoIcon, { backgroundColor: Colors.goldDim }]}><Icon name="lock" size={17} color={Colors.gold} /></View>
            <View style={s.infoCopy}>
              <Text style={[s.infoTitle, { color: colors.text }]}>Nothing will be charged</Text>
              <Text style={[s.infoBody, { color: colors.text3 }]}>Scanning, payment creation and QR settlement are disabled.</Text>
            </View>
          </View>
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <View style={s.infoRow}>
            <View style={[s.infoIcon, { backgroundColor: Colors.blue + '18' }]}><Icon name="phone" size={17} color={Colors.blue} /></View>
            <View style={s.infoCopy}>
              <Text style={[s.infoTitle, { color: colors.text }]}>You can still use SunPay</Text>
              <Text style={[s.infoBody, { color: colors.text3 }]}>Top up, transfer and pay for available utilities from the app.</Text>
            </View>
          </View>
        </View>

        <View style={s.actions}>
          <TouchableOpacity style={s.primaryBtn} onPress={() => router.replace('/(tabs)/services')} activeOpacity={0.85}>
            <Text style={s.primaryText}>Explore available services</Text>
            <Icon name="chevron-right" size={16} color="#000" />
          </TouchableOpacity>

          <TouchableOpacity style={[s.secondaryBtn, { borderColor: colors.border }]} onPress={() => router.back()} activeOpacity={0.8}>
            <Text style={[s.secondaryText, { color: colors.text }]}>Back to home</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[s.footer, { color: colors.text3 }]}>We will make QR Pay available again only when it is ready.</Text>
    </SafeAreaView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  glow: { position: 'absolute', top: 70, right: -160, opacity: 0.55 },
  topbar: { height: 72, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeBtn: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  closeSpacer: { width: 42 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brand: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, letterSpacing: 1.8 },
  content: { flex: 1, paddingHorizontal: 24, justifyContent: 'center', paddingBottom: 30 },
  heroIcon: { width: 128, height: 128, borderRadius: 40, borderWidth: 1, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 22, ...Shadow.card },
  heroInner: { width: 82, height: 82, borderRadius: 28, backgroundColor: Colors.goldDim, alignItems: 'center', justifyContent: 'center' },
  pauseBadge: { position: 'absolute', right: -6, bottom: -5, width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.redDim, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg },
  statusPill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: Colors.redDim, marginBottom: 14 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.red },
  statusText: { fontFamily: Fonts.lexend.extraBold, fontSize: 11, letterSpacing: 1.1, color: Colors.red },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 28, letterSpacing: -1, textAlign: 'center', marginBottom: 10 },
  body: { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 21, textAlign: 'center', paddingHorizontal: 4 },
  infoCard: { marginTop: 26, borderWidth: 1, borderRadius: 24, padding: 17, gap: 15 },
  infoRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  infoIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  infoCopy: { flex: 1 },
  infoTitle: { fontFamily: Fonts.lexend.bold, fontSize: 13, marginBottom: 3 },
  infoBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 16 },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { marginTop: 24, gap: 10 },
  primaryBtn: { minHeight: 54, borderRadius: Radius.full, backgroundColor: Colors.gold, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, ...Shadow.gold },
  primaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  secondaryBtn: { minHeight: 52, borderRadius: Radius.full, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  footer: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', paddingHorizontal: 28, paddingBottom: 22 },
});
