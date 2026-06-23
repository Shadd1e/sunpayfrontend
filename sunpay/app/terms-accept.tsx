import { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import SunPayLogo from '../components/SunPayLogo';

export const TERMS_KEY = 'sunpay_terms_accepted';

const TERMS_SECTIONS = [
  {
    title: '1. About SunPay',
    body: 'SunPay is a proprietary utility-management and automated service technology platform operated by Sun Jade Nigeria Limited, a registered technology company under the laws of the Federal Republic of Nigeria. SunPay is NOT a bank, financial institution, or mobile money operator. All underlying financial settlements, payment processing, and fiat currency storage are handled exclusively by our CBN-licensed payment gateway partners.',
  },
  {
    title: '2. SunCoins',
    body: 'SunCoins are exclusive, closed-loop loyalty service vouchers with zero cash-out value. SunCoins are NOT legal tender, currency, cryptocurrency, or any form of investment. They are redeemable solely for automated vehicle grooming services at authorised Sun Jade Auto Spa locations and participating closed-network partner bays, and cannot be converted back into Naira, withdrawn to a bank account, or used as a cash substitute under any circumstance.',
  },
  {
    title: '3. Peer-to-Peer Transfers',
    body: 'You may gift SunCoin balances to friends and family instantly and at zero cost. SunCoins sent this way remain strictly utility gift vouchers for vehicle washing and detailing services within the authorised Sun Jade network — they cannot be converted back into Naira, withdrawn to a bank account, or used as a cash substitute. Peer-to-peer transfers are subject to strict daily volume limits to ensure network compliance.',
  },
  {
    title: '4. Utility Bill Payments & Digital Asset Top-Ups',
    body: 'SunPay enables users to settle essential utility bills (electricity, cable, airtime) and top up their automated carwash balance using Naira or supported digital assets. SunPay does not hold, trade, or exchange digital currencies — all cryptographic transactions are instantly converted into fiat Naira by our SEC-compliant virtual asset gateway partners before they reach our network. Access to utility bill payments or cryptocurrency top-up channels requires mandatory Tier-2 identity verification, including binding a verified National Identification Number (NIN), in compliance with Nigerian financial guidelines.',
  },
  {
    title: '5. Payment Processing & Settlement Partners',
    body: 'SunPay routes all fiat processing, card collections, and utility liquidations through licensed financial institution APIs, including Paystack, Flutterwave, and Bitnob. In the event of a payment dispute, SunPay will facilitate resolution with the relevant gateway partner within 24 hours. Sun Jade Nigeria Limited is not liable for delays or failures caused by a payment partner\'s infrastructure.',
  },
  {
    title: '6. User Responsibilities',
    body: 'You are responsible for safeguarding your account credentials, PIN, and biometric access. SunPay will never ask for your password or PIN. Any unauthorised access resulting from disclosure of your credentials is your responsibility. Report suspicious activity immediately via the support channel.',
  },
  {
    title: '7. Fees & Charges',
    body: 'SunPay may charge transaction fees on certain operations. All fees are disclosed before a transaction is confirmed, and shown at the point of transaction for top-ups and other chargeable operations.',
  },
  {
    title: '8. Account Termination',
    body: 'Sun Jade Nigeria Limited reserves the right to suspend or terminate any account that violates these terms, is found to be engaged in fraudulent activity, or whose owner requests closure. Remaining SunCoins in a terminated account may be forfeited, consistent with their status as zero-cash-value service vouchers.',
  },
  {
    title: '9. Limitation of Liability',
    body: 'Sun Jade Nigeria Limited\'s liability to any user is limited to the service value of SunCoins in their wallet at the time of a dispute. We are not liable for indirect, incidental, or consequential damages arising from use of the SunPay platform.',
  },
  {
    title: '10. Privacy',
    body: 'We collect and process your personal data, including NIN where applicable, in accordance with applicable Nigerian data protection laws. Your data is used solely to provide SunPay services and will not be sold to third parties without your consent.',
  },
  {
    title: '11. Governing Law',
    body: 'These terms are governed by the laws of the Federal Republic of Nigeria. Any disputes shall be resolved in the appropriate courts of Lagos State, Nigeria.',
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
    await AsyncStorage.setItem(TERMS_KEY, new Date().toISOString());
    router.replace('/(auth)');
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
        Please read the following terms carefully. Scroll to the bottom to accept.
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
            You confirm that you have read, understood, and agree to be bound by these Terms & Conditions. You also confirm that you are at least 18 years of age or have parental/guardian consent.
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
  brandSub: { fontFamily: Fonts.lexend.regular, fontSize: 10, color: colors.text3, letterSpacing: 0.5 },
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
    fontFamily: Fonts.lexend.bold, fontSize: 12.5, letterSpacing: 0.2, marginBottom: 6,
  },
  sectionBody: {
    fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 19,
  },
  footer: {
    paddingHorizontal: 22, paddingTop: 12, paddingBottom: 40,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  scrollHint: {
    fontFamily: Fonts.lexend.regular, fontSize: 11, textAlign: 'center', marginBottom: 10,
  },
  agreeBtn: {
    backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 17,
    alignItems: 'center', ...Shadow.gold,
  },
  agreeBtnDisabled: { opacity: 0.35 },
  agreeBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
});
