import { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/api';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import SunPayLogo from '../components/SunPayLogo';

export const TERMS_KEY_PREFIX = 'sunpay_terms_accepted_v2';

const TERMS_SECTIONS = [
  {
    title: '1. About SunPay',
    body: 'SunPay is a proprietary closed-loop payment application operated by Sun Jade Nigeria Limited, a registered technology company under the laws of the Federal Republic of Nigeria. SunPay is NOT a bank, financial institution, or mobile money operator. All underlying financial settlements and payment processing are handled exclusively by our licensed payment gateway partners.',
  },
  {
    title: '2. SunCredits',
    body: 'SunCredits are a proprietary prepaid credit token, valued at ₦1 per unit, issued solely by Sun Jade Nigeria Limited. SunCredits are NOT legal tender, currency, cryptocurrency, or any form of investment. They are redeemable solely for payments at Sun Jade Nigeria Limited locations and services via QR code or NFC tap, and cannot be converted back into Naira, withdrawn to a bank account, or used as a cash substitute under any circumstance.',
  },
  {
    title: '3. Peer-to-Peer Transfers',
    body: 'You may send SunCredit balances to other registered SunPay users instantly and at zero cost. SunCredits sent this way remain closed-loop credit for use within the authorised Sun Jade network — they cannot be converted back into Naira, withdrawn to a bank account, or used as a cash substitute. Peer-to-peer transfers are subject to daily spending limits to protect your account.',
  },
  {
    title: '4. Utility Bill Payments & Cryptocurrency',
    body: 'SunPay enables users to settle utility bills (electricity, cable, airtime, and data) using the payment options shown at checkout. QR Pay is currently suspended and unavailable for new payments until SunPay formally re-enables the feature. SunPay may add, change, or withdraw supported payment methods and partners as the service evolves.',
  },
  {
    title: '5. Payment Processing & Settlement Partners',
    body: 'SunPay routes fiat funding and card collections through Flutterwave and Paystack, bill payments through VTpass, and optional cryptocurrency payments through Bitnob and/or Breet. In the event of a payment dispute, SunPay will facilitate resolution with the relevant gateway partner within a reasonable timeframe. Sun Jade Nigeria Limited is not liable for delays or failures caused by a payment partner\'s infrastructure.',
  },
  {
    title: '6. User Responsibilities',
    body: 'You are responsible for safeguarding your account credentials, login PIN, transaction PIN, and biometric access. SunPay will never ask for your password or PIN. Any unauthorised access resulting from disclosure of your credentials is your responsibility. Report suspicious activity immediately via the support channel.',
  },
  {
    title: '7. Fees & Charges',
    body: 'SunPay may charge transaction fees on certain operations. All fees are disclosed before a transaction is confirmed, and shown at the point of transaction for top-ups and other chargeable operations.',
  },
  {
    title: '8. Account Termination',
    body: 'Sun Jade Nigeria Limited reserves the right to suspend or terminate any account that violates these terms, is found to be engaged in fraudulent activity, or whose owner requests closure. Remaining SunCredits in a terminated account may be forfeited, consistent with their status as a closed-loop prepaid token.',
  },
  {
    title: '9. Limitation of Liability',
    body: 'Sun Jade Nigeria Limited\'s liability to any user is limited to the value of SunCredits in their wallet at the time of a dispute. We are not liable for indirect, incidental, or consequential damages arising from use of the SunPay platform.',
  },
  {
    title: '10. Privacy',
    body: 'We collect and process your personal data in accordance with applicable Nigerian data protection laws. Your data is used solely to provide SunPay services and will not be sold to third parties without your consent. See our Privacy Policy for full details.',
  },
  {
    title: '11. Governing Law',
    body: 'These terms are governed by the laws of the Federal Republic of Nigeria. Any disputes shall be resolved in the appropriate courts of Nigeria.',
  },
];

export default function TermsAcceptScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [agreeing, setAgreeing] = useState(false);
  const btnScale = useRef(new Animated.Value(1)).current;

  function handleScroll({ nativeEvent }: any) {
    const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
    const reached = layoutMeasurement.height + contentOffset.y >= contentSize.height - 40;
    if (reached && !scrolledToBottom) setScrolledToBottom(true);
  }

  async function handleAgree() {
    if (!scrolledToBottom) return;
    setAgreeing(true);
    Animated.sequence([
      Animated.timing(btnScale, { toValue: 0.95, duration: 100, useNativeDriver: true }),
      Animated.timing(btnScale, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.replace('/(auth)');
      return;
    }
    await AsyncStorage.setItem(`${TERMS_KEY_PREFIX}:${session.user.id}`, new Date().toISOString());
    router.replace('/(tabs)');
  }

  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <SunPayLogo variant={isDark ? 'dark' : 'light'} width={36} height={36} />
        <View style={{ marginLeft: 10 }}>
          <Text style={s.brand}>SUN<Text style={s.brandAccent}>PAY</Text></Text>
          <Text style={s.brandSub}>Terms & Conditions</Text>
        </View>
      </View>

      <Text style={[s.intro, { color: colors.text2 }]}>
        Your account is ready. Please review and accept these terms before entering SunPay.
      </Text>

      <ScrollView
        style={s.scrollArea}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {TERMS_SECTIONS.map((section) => (
          <View key={section.title} style={s.section}>
            <Text style={[s.sectionTitle, { color: colors.text }]}>{section.title}</Text>
            <Text style={[s.sectionBody, { color: colors.text2 }]}>{section.body}</Text>
          </View>
        ))}
        <View style={[s.lastSection, { backgroundColor: Colors.goldDim, borderColor: Colors.gold + '40' }]}>
          <Text style={[s.sectionTitle, { color: Colors.gold }]}>By tapping "I Agree"</Text>
          <Text style={[s.sectionBody, { color: colors.text2 }]}>
            You confirm that you have read, understood, and agree to be bound by these Terms & Conditions. You also confirm that you are at least 18 years of age.
          </Text>
        </View>
      </ScrollView>

      <View style={[s.footer, { backgroundColor: colors.bg, borderTopColor: colors.border }]}>
        {!scrolledToBottom && (
          <Text style={[s.scrollHint, { color: colors.text3 }]}>
            Scroll to the bottom to enable "I Agree"
          </Text>
        )}
        <Animated.View style={{ transform: [{ scale: btnScale }] }}>
          <TouchableOpacity
            style={[s.agreeBtn, !scrolledToBottom && s.agreeBtnDisabled]}
            onPress={handleAgree}
            activeOpacity={0.85}
            disabled={!scrolledToBottom || agreeing}
          >
            <Text style={s.agreeBtnText}>I Agree</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16,
  },
  brand: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text, letterSpacing: 2 },
  brandAccent: { color: Colors.gold },
  brandSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3, letterSpacing: 0.5 },
  intro: {
    fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18,
    paddingHorizontal: 22, marginBottom: 12,
  },
  scrollArea: { flex: 1 },
  scrollContent: { paddingHorizontal: 22, paddingBottom: 24 },
  section: { marginBottom: 20 },
  lastSection: {
    marginBottom: 20, padding: 16, borderRadius: Radius.lg, borderWidth: 1,
  },
  sectionTitle: {
    fontFamily: Fonts.lexend.bold, fontSize: 13, letterSpacing: 0.2, marginBottom: 6,
  },
  sectionBody: {
    fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 19,
  },
  footer: {
    paddingHorizontal: 22, paddingTop: 12, paddingBottom: 40,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  scrollHint: {
    fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', marginBottom: 10,
  },
  agreeBtn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 17,
    alignItems: 'center', ...Shadow.gold,
  },
  agreeBtnDisabled: { opacity: 0.35 },
  agreeBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
});
