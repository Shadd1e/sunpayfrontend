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
    body: 'SunPay is a closed-loop prepaid payment system operated by Sun Jade Nigeria Limited. SunPay is NOT a bank and does not offer banking services. SunPay accounts are prepaid wallets for use exclusively within the Sun Jade Nigeria Limited ecosystem.',
  },
  {
    title: '2. SunCoins',
    body: 'SunCoins are digital units of value used within the SunPay platform. SunCoins are NOT legal tender, currency, cryptocurrency, or any form of investment. SunCoins cannot be exchanged for cash except through authorised withdrawal channels within the platform.',
  },
  {
    title: '3. Payment Processing — Flutterwave',
    body: 'SunPay uses Flutterwave as its third-party payment processor. In the event of a payment dispute, SunPay will facilitate resolution with Flutterwave within 24 hours. Flutterwave bears legal responsibility for payment processing errors on their platform. Sun Jade Nigeria Limited is not liable for delays or failures caused by Flutterwave\'s infrastructure.',
  },
  {
    title: '4. User Responsibilities',
    body: 'You are responsible for safeguarding your account credentials, PIN, and biometric access. SunPay will never ask for your password or PIN. Any unauthorised access resulting from disclosure of your credentials is your responsibility. Report suspicious activity immediately via the support channel.',
  },
  {
    title: '5. Merchant Services',
    body: 'Merchants using SunPay are subject to additional verification. Merchant applications are reviewed within 3–5 business days. Sun Jade Nigeria Limited reserves the right to approve or decline any merchant application without obligation to provide reasons.',
  },
  {
    title: '6. Fees & Charges',
    body: 'SunPay may charge transaction fees on certain operations. All fees are disclosed before a transaction is confirmed. Top-up and withdrawal fees, if any, will be shown at the point of transaction.',
  },
  {
    title: '7. Account Termination',
    body: 'Sun Jade Nigeria Limited reserves the right to suspend or terminate any account that violates these terms, is found to be engaged in fraudulent activity, or whose owner requests closure. Remaining SunCoins in a terminated account may be forfeited.',
  },
  {
    title: '8. Limitation of Liability',
    body: 'Sun Jade Nigeria Limited\'s liability to any user is limited to the value of SunCoins in their wallet at the time of a dispute. We are not liable for indirect, incidental, or consequential damages arising from use of the SunPay platform.',
  },
  {
    title: '9. Privacy',
    body: 'We collect and process your personal data in accordance with applicable Nigerian data protection laws. Your data is used solely to provide SunPay services and will not be sold to third parties without your consent.',
  },
  {
    title: '10. Governing Law',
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
