import { useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Clipboard } from 'react-native';
import Svg, { Circle, Path, Line } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { auth } from '../lib/api';

function ClockIcon({ size = 72, color = Colors.gold }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
      <Line x1="12" y1="6" x2="12" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="12" y1="12" x2="16" y2="14" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export default function PendingMerchantScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,    duration: 1000, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  async function handleSignOut() {
    await auth.signOut();
  }

  const s = styles(colors);

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim }]}>
      <View style={s.center}>
        <Animated.View
          style={[
            s.iconCircle,
            { transform: [{ scale: pulseAnim }] },
          ]}
        >
          <ClockIcon size={48} color={Colors.gold} />
        </Animated.View>

        <Text style={[s.title, { color: colors.text }]}>Application Under Review</Text>
        <Text style={[s.subtitle, { color: colors.text2 }]}>
          Thank you for applying to sell with SunPay! Our team is reviewing your merchant application.
        </Text>

        <View style={[s.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.infoLabel, { color: colors.text3 }]}>TYPICAL REVIEW TIME</Text>
          <Text style={[s.infoValue, { color: colors.text }]}>3 – 5 business days</Text>

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <Text style={[s.infoLabel, { color: colors.text3 }]}>WHAT HAPPENS NEXT</Text>
          <Text style={[s.infoBody, { color: colors.text2 }]}>
            Once your application is approved, your account will be upgraded to a Merchant account automatically. You'll be able to create QR codes and accept payments.
          </Text>
        </View>

        <View style={[s.contactCard, { backgroundColor: Colors.goldDim, borderColor: Colors.gold + '40' }]}>
          <Text style={[s.contactLabel, { color: Colors.gold }]}>Questions? Contact us</Text>
          <Text style={[s.contactEmail, { color: colors.text }]}>merchant@sunpay.com.ng</Text>
        </View>
      </View>

      <TouchableOpacity
        style={[s.signOutBtn, { borderColor: colors.border }]}
        onPress={handleSignOut}
        activeOpacity={0.7}
      >
        <Text style={[s.signOutText, { color: colors.text2 }]}>Sign Out</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: {
    flex: 1, backgroundColor: colors.bg,
    paddingHorizontal: 24, paddingTop: 80, paddingBottom: 48,
  },
  center: { flex: 1, alignItems: 'center' },
  iconCircle: {
    width: 96, height: 96, borderRadius: 30,
    backgroundColor: Colors.goldDim,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 28,
  },
  title: {
    fontFamily: Fonts.lexend.extraBold, fontSize: 22,
    textAlign: 'center', letterSpacing: -0.4, marginBottom: 12,
  },
  subtitle: {
    fontFamily: Fonts.lexend.regular, fontSize: 13.5,
    textAlign: 'center', lineHeight: 21, marginBottom: 32, maxWidth: 300,
  },
  infoCard: {
    width: '100%', borderRadius: Radius.xl, borderWidth: 1, padding: 20, marginBottom: 16,
  },
  infoLabel: {
    fontFamily: Fonts.lexend.bold, fontSize: 9.5,
    letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4,
  },
  infoValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, marginBottom: 16 },
  divider: { height: 1, marginBottom: 16 },
  infoBody: { fontFamily: Fonts.lexend.regular, fontSize: 12.5, lineHeight: 19 },
  contactCard: {
    width: '100%', borderRadius: Radius.xl, borderWidth: 1, padding: 16,
    alignItems: 'center', marginBottom: 24,
  },
  contactLabel: { fontFamily: Fonts.lexend.bold, fontSize: 11, marginBottom: 4 },
  contactEmail: { fontFamily: Fonts.lexend.extraBold, fontSize: 14 },
  signOutBtn: {
    borderWidth: 1, borderRadius: Radius.full, paddingVertical: 15, alignItems: 'center',
  },
  signOutText: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
});
