import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import SunPayLogo from '../../components/SunPayLogo';
import Icon, { IconName } from '../../components/Icon';

const ONBOARDING_KEY = 'sunpay_intro_seen_v2';
const { width, height } = Dimensions.get('window');

const slides: Array<{
  eyebrow: string;
  title: string;
  body: string;
  icon: IconName;
  accent: string;
  stat?: string;
  statLabel?: string;
}> = [
  {
    eyebrow: 'THE SUNPAY CARD',
    title: 'Spend at Sun outlets.\nEven without cash.',
    body: 'Use your custom SunPay Card to make purchases at participating Sun outlets straight from your SunPay balance.',
    icon: 'card',
    accent: Colors.gold,
    stat: 'SUNPAY CARD',
    statLabel: 'spend from your balance',
  },
  {
    eyebrow: 'CRYPTO FOR REAL LIFE',
    title: 'Turn crypto into\nuseful payments.',
    body: 'Use supported crypto to pay for everyday utilities when you need to — without first turning it into cash yourself.',
    icon: 'zap',
    accent: Colors.blue,
    stat: 'BREET',
    statLabel: 'official crypto partner',
  },
  {
    eyebrow: 'KNOW WHO YOU ARE PAYING',
    title: 'Trust should be\neasy to see.',
    body: 'Email gets you into SunPay. Stronger identity verification earns a visible trust level, so you can make better-informed payments.',
    icon: 'check',
    accent: Colors.green,
    stat: 'VERIFIED',
    statLabel: 'identity signals you can see',
  },
  {
    eyebrow: 'BUILT AROUND YOUR SAFETY',
    title: 'Your money.\nYour control.',
    body: 'SunPay Secure checks important payment signals before money moves, and gives you a way to pause transactions if something feels wrong.',
    icon: 'lock',
    accent: Colors.navy,
    stat: 'SECURE',
    statLabel: 'protection before approval',
  },
];

function SlideArtwork({ index, accent, isDark }: { index: number; accent: string; isDark: boolean }) {
  const { colors } = useTheme();
  const card = isDark ? Colors.dark.card : Colors.light.card;
  const soft = index === 3 ? (isDark ? '#1C2A42' : '#E9EEF7') : `${accent}16`;
  const line = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(16,24,40,0.08)';

  return (
    <View style={styles.artwork}>
      <View style={[styles.artGlow, { backgroundColor: soft }]} />

      {index === 0 && (
        <>
          <View style={[styles.walletCard, { backgroundColor: card, borderColor: line }]}>
            <View style={[styles.walletTop, { backgroundColor: Colors.gold }]}>
              <Icon name="sun" size={16} color="#17100A" strokeWidth={2} />
              <Text style={styles.walletBrand}>SUNPAY CARD</Text>
            </View>
            <Text style={[styles.walletLabel, { color: isDark ? '#98A2B3' : '#667085' }]}>AVAILABLE TO SPEND</Text>
            <Text style={[styles.walletAmount, { color: isDark ? '#F5F7FA' : '#101828' }]}>₦128,450</Text>
            <View style={styles.walletLine}>
              <View style={[styles.miniPill, { backgroundColor: `${Colors.gold}18` }]}>
                <Icon name="card" size={10} color={Colors.gold} />
                <Text style={[styles.miniPillText, { color: Colors.gold }]}>Sun outlet</Text>
              </View>
              <View style={[styles.miniPill, { backgroundColor: `${Colors.green}18` }]}>
                <Icon name="check" size={10} color={Colors.green} />
                <Text style={[styles.miniPillText, { color: Colors.green }]}>Approved</Text>
              </View>
            </View>
          </View>
          <View style={[styles.floatingChip, styles.floatingOne, { backgroundColor: Colors.gold }]}>
            <Icon name="card" size={15} color="#17100A" />
          </View>
        </>
      )}

      {index === 1 && (
        <>
          <View style={[styles.phoneMock, { backgroundColor: card, borderColor: line }]}>
            <View style={[styles.phoneNotch, { backgroundColor: isDark ? '#252B36' : '#E1E5EA' }]} />
            <View style={styles.breetHeader}>
              <View>
                <Text style={[styles.mockHeading, { color: isDark ? '#F5F7FA' : '#101828' }]}>Crypto → Utilities</Text>
                <Text style={[styles.breetSub, { color: isDark ? '#697386' : '#98A2B3' }]}>Powered by Breet</Text>
              </View>
              <View style={[styles.breetBadge, { backgroundColor: `${Colors.blue}12`, borderColor: `${Colors.blue}25` }]}>
                <Text style={[styles.breetBadgeText, { color: Colors.blue }]}>OFFICIAL PARTNER</Text>
              </View>
            </View>
            <View style={[styles.cryptoSwap, { borderColor: line, backgroundColor: isDark ? '#171C24' : '#F8FAFC' }]}>
              <View style={styles.cryptoRow}><View style={[styles.cryptoCoin, { backgroundColor: `${Colors.gold}18` }]}><Text style={[styles.cryptoCoinText, { color: Colors.gold }]}>₮</Text></View><View style={{ flex: 1 }}><Text style={[styles.cryptoLabel, { color: colors.text3 }]}>USDT</Text><Text style={[styles.cryptoValue, { color: colors.text }]}>10.00</Text></View></View>
              <View style={[styles.swapArrow, { backgroundColor: `${Colors.blue}12` }]}><Icon name="arrow-down" size={13} color={Colors.blue} /></View>
              <View style={styles.cryptoRow}><View style={[styles.cryptoCoin, { backgroundColor: `${Colors.green}18` }]}><Icon name="bulb" size={14} color={Colors.green} /></View><View style={{ flex: 1 }}><Text style={[styles.cryptoLabel, { color: colors.text3 }]}>Electricity</Text><Text style={[styles.cryptoValue, { color: colors.text }]}>₦15,800</Text></View><Icon name="check" size={15} color={Colors.green} /></View>
            </View>
            <Text style={[styles.breetFoot, { color: colors.text3 }]}>Pay a utility bill without first cashing out.</Text>
          </View>
          <View style={[styles.floatingChip, styles.floatingTwo, { backgroundColor: Colors.blue }]}>
            <Text style={{ color: '#fff', fontFamily: Fonts.lexend.bold, fontSize: 10 }}>B</Text>
          </View>
        </>
      )}

      {index === 2 && (
        <>
          <View style={[styles.identityCard, { backgroundColor: card, borderColor: line }]}>
            <View style={[styles.avatarLarge, { backgroundColor: `${Colors.green}18` }]}>
              <Icon name="user" size={28} color={Colors.green} strokeWidth={1.7} />
            </View>
            <Text style={[styles.identityName, { color: isDark ? '#F5F7FA' : '#101828' }]}>John Doe</Text>
            <View style={styles.verifiedRow}>
              <View style={[styles.verifyBadge, { backgroundColor: Colors.green }]}>
                <Icon name="check" size={10} color="#fff" strokeWidth={2.5} />
              </View>
              <Text style={[styles.verifiedText, { color: Colors.green }]}>Identity verified</Text>
            </View>
            <View style={styles.identitySignals}>
              <View style={[styles.signal, { backgroundColor: `${Colors.green}10` }]}><Text style={[styles.signalText, { color: Colors.green }]}>BVN</Text><Icon name="check" size={10} color={Colors.green} /></View>
              <View style={[styles.signal, { backgroundColor: `${Colors.green}10` }]}><Text style={[styles.signalText, { color: Colors.green }]}>NIN</Text><Icon name="check" size={10} color={Colors.green} /></View>
            </View>
          </View>
          <View style={[styles.floatingChip, styles.floatingThree, { backgroundColor: Colors.green }]}>
            <Icon name="check" size={15} color="#fff" strokeWidth={2.3} />
          </View>
        </>
      )}

      {index === 3 && (
        <>
          <View style={[styles.secureCard, { backgroundColor: card, borderColor: line }]}>
            <View style={[styles.secureIcon, { backgroundColor: `${Colors.gold}18` }]}>
              <Icon name="lock" size={28} color={Colors.gold} strokeWidth={1.8} />
            </View>
            <Text style={[styles.secureAmount, { color: isDark ? '#F5F7FA' : '#101828' }]}>₦25,000</Text>
            <Text style={[styles.secureSub, { color: isDark ? '#697386' : '#98A2B3' }]}>Payment check</Text>
            <View style={styles.checkStack}>
              {['Recipient', 'Amount', 'Device'].map(label => (
                <View key={label} style={styles.checkLine}>
                  <Text style={[styles.checkLabel, { color: isDark ? '#A5ADBB' : '#667085' }]}>{label}</Text>
                  <View style={styles.checkPass}><Icon name="check" size={10} color={Colors.green} /><Text style={styles.checkPassText}>Passed</Text></View>
                </View>
              ))}
            </View>
          </View>
          <View style={[styles.suspendPill, { backgroundColor: `${Colors.red}12`, borderColor: `${Colors.red}22` }]}>
            <Icon name="freeze" size={14} color={Colors.red} />
            <Text style={styles.suspendText}>Not me? Pause payments</Text>
          </View>
        </>
      )}
    </View>
  );
}

export default function IntroScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const translate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY).then(value => {
      if (value === '1') router.replace('/(auth)/login');
      else setReady(true);
    });
  }, [router]);

  const finishIntro = async (destination: '/(auth)/login' | '/(auth)/register') => {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
    router.replace(destination);
  };

  const goNext = () => {
    if (index === slides.length - 1) {
      finishIntro('/(auth)/register');
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 120, useNativeDriver: true }),
      Animated.timing(translate, { toValue: -10, duration: 120, useNativeDriver: true }),
    ]).start(() => {
      setIndex(i => i + 1);
      translate.setValue(10);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(translate, { toValue: 0, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();
    });
  };

  const slide = slides[index];
  if (!ready) return <View style={[styles.root, { backgroundColor: colors.bg }]} />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.container}>
        <View style={styles.topBar}>
          <View style={styles.brand}>
            <SunPayLogo variant={isDark ? 'dark' : 'light'} width={34} height={34} />
            <Text style={[styles.wordmark, { color: colors.text }]}>SUN<Text style={{ color: Colors.gold }}>PAY</Text></Text>
          </View>
          <Pressable onPress={() => finishIntro('/(auth)/login')} hitSlop={12} style={styles.skipButton}>
            <Text style={[styles.skipText, { color: colors.text2 }]}>Skip</Text>
          </Pressable>
        </View>

        <Animated.View style={[styles.content, { opacity, transform: [{ translateY: translate }] }]}>
          <View style={styles.eyebrowRow}>
            <View style={[styles.eyebrowDot, { backgroundColor: slide.accent }]} />
            <Text style={[styles.eyebrow, { color: colors.text2 }]}>{slide.eyebrow}</Text>
          </View>

          <Text style={[styles.title, { color: colors.text }]}>{slide.title}</Text>
          <Text style={[styles.body, { color: colors.text2 }]}>{slide.body}</Text>

          <SlideArtwork index={index} accent={slide.accent} isDark={isDark} />

          <View style={[styles.valuePill, { backgroundColor: isDark ? colors.bg2 : '#fff', borderColor: colors.border }]}>
            <View style={[styles.valueIcon, { backgroundColor: `${slide.accent}18` }]}>
              <Icon name={slide.icon} size={15} color={slide.accent} strokeWidth={2.1} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.valueStat, { color: colors.text }]}>{slide.stat}</Text>
              <Text style={[styles.valueLabel, { color: colors.text2 }]}>{slide.statLabel}</Text>
            </View>
          </View>
        </Animated.View>

        <View style={styles.footer}>
          <View style={styles.dots}>
            {slides.map((_, i) => (
              <View key={i} style={[styles.dot, { backgroundColor: i === index ? Colors.gold : colors.bg4, width: i === index ? 22 : 7 }]} />
            ))}
          </View>

          <Pressable style={[styles.nextButton, { backgroundColor: Colors.gold }]} onPress={goNext}>
            <Text style={styles.nextText}>{index === slides.length - 1 ? 'Create your account' : 'Next'}</Text>
            <Icon name="chevron-right" size={19} color="#17100A" strokeWidth={2.2} />
          </Pressable>

          {index === slides.length - 1 ? (
            <Pressable onPress={() => finishIntro('/(auth)/login')} style={styles.loginLink} hitSlop={10}>
              <Text style={[styles.loginText, { color: colors.text2 }]}>Already have an account? <Text style={{ color: colors.text, fontFamily: Fonts.lexend.semiBold }}>Log in</Text></Text>
            </Pressable>
          ) : (
            <Text style={[styles.microcopy, { color: colors.text3 }]}>A quick look before you get started</Text>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 22, paddingTop: 8, paddingBottom: 14 },
  topBar: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  wordmark: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, letterSpacing: -0.6 },
  skipButton: { paddingVertical: 8, paddingHorizontal: 4 },
  skipText: { fontFamily: Fonts.lexend.medium, fontSize: 12 },
  content: { flex: 1, paddingTop: height < 750 ? 22 : 34 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4 },
  eyebrow: { fontFamily: Fonts.lexend.bold, fontSize: 9.5, letterSpacing: 1.05 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: width < 360 ? 29 : 33, lineHeight: width < 360 ? 36 : 40, letterSpacing: -1.2 },
  body: { fontFamily: Fonts.lexend.regular, fontSize: 12.5, lineHeight: 19, maxWidth: 355, marginTop: 12 },
  artwork: { height: height < 750 ? 245 : 285, marginTop: 12, position: 'relative', alignItems: 'center', justifyContent: 'center' },
  artGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, opacity: 0.72 },
  walletCard: { width: 270, borderRadius: 24, borderWidth: 1, padding: 17, ...Shadow.card },
  walletTop: { height: 30, borderRadius: 10, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, gap: 6, alignSelf: 'flex-start' },
  walletBrand: { fontFamily: Fonts.lexend.extraBold, fontSize: 8, color: '#17100A' },
  walletLabel: { fontFamily: Fonts.lexend.medium, fontSize: 8, marginTop: 17, letterSpacing: 0.5 },
  walletAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 29, letterSpacing: -1.2, marginTop: 3 },
  walletLine: { flexDirection: 'row', gap: 7, marginTop: 17 },
  miniPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 9, paddingVertical: 6, paddingHorizontal: 7 },
  miniPillText: { fontFamily: Fonts.lexend.semiBold, fontSize: 8 },
  floatingChip: { position: 'absolute', width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center', ...Shadow.gold },
  floatingOne: { right: width * 0.12, bottom: 28 },
  floatingTwo: { right: width * 0.10, bottom: 30 },
  floatingThree: { right: width * 0.11, bottom: 35 },
  breetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 13 },
  breetSub: { fontFamily: Fonts.lexend.regular, fontSize: 8.5, marginTop: 2 },
  breetBadge: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 5 },
  breetBadgeText: { fontFamily: Fonts.lexend.bold, fontSize: 6.5, letterSpacing: 0.35 },
  cryptoSwap: { borderWidth: 1, borderRadius: 16, padding: 11, gap: 7 },
  cryptoRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cryptoCoin: { width: 29, height: 29, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cryptoCoinText: { fontFamily: Fonts.lexend.bold, fontSize: 15 },
  cryptoLabel: { fontFamily: Fonts.lexend.regular, fontSize: 8 },
  cryptoValue: { fontFamily: Fonts.lexend.bold, fontSize: 12, marginTop: 1 },
  swapArrow: { alignSelf: 'center', width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  breetFoot: { fontFamily: Fonts.lexend.regular, fontSize: 8.5, lineHeight: 12, marginTop: 10 },
  phoneMock: { width: 230, borderRadius: 28, borderWidth: 1, padding: 17, paddingTop: 24, ...Shadow.card },
  phoneNotch: { position: 'absolute', top: 8, alignSelf: 'center', width: 55, height: 5, borderRadius: 5 },
  mockHeading: { fontFamily: Fonts.lexend.bold, fontSize: 15, marginBottom: 15 },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  serviceItem: { width: '46%', padding: 9, borderRadius: 13, backgroundColor: 'rgba(152,162,179,0.06)' },
  serviceIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  serviceLabel: { fontFamily: Fonts.lexend.medium, fontSize: 8.5 },
  mockReceipt: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, marginTop: 12, paddingTop: 11 },
  receiptDot: { width: 8, height: 8, borderRadius: 4 },
  receiptTitle: { fontFamily: Fonts.lexend.semiBold, fontSize: 9.5 },
  receiptSub: { fontFamily: Fonts.lexend.regular, fontSize: 7.5, marginTop: 2 },
  receiptAmount: { fontFamily: Fonts.lexend.bold, fontSize: 9 },
  identityCard: { width: 238, borderRadius: 25, borderWidth: 1, alignItems: 'center', padding: 20, ...Shadow.card },
  avatarLarge: { width: 60, height: 60, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  identityName: { fontFamily: Fonts.lexend.bold, fontSize: 15, marginTop: 10 },
  verifiedRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  verifyBadge: { width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  verifiedText: { fontFamily: Fonts.lexend.semiBold, fontSize: 9 },
  identitySignals: { flexDirection: 'row', gap: 7, marginTop: 15 },
  signal: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 9 },
  signalText: { fontFamily: Fonts.lexend.bold, fontSize: 8 },
  secureCard: { width: 245, borderRadius: 25, borderWidth: 1, padding: 17, ...Shadow.card },
  secureIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  secureAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 25, marginTop: 13, letterSpacing: -0.7 },
  secureSub: { fontFamily: Fonts.lexend.regular, fontSize: 8.5, marginTop: 2 },
  checkStack: { marginTop: 13, gap: 7 },
  checkLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  checkLabel: { fontFamily: Fonts.lexend.regular, fontSize: 8.5 },
  checkPass: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  checkPassText: { fontFamily: Fonts.lexend.semiBold, color: Colors.green, fontSize: 8 },
  suspendPill: { position: 'absolute', right: width * 0.07, bottom: 22, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 9 },
  suspendText: { fontFamily: Fonts.lexend.semiBold, fontSize: 8, color: Colors.red },
  valuePill: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 17, padding: 10, alignSelf: 'stretch', ...Shadow.card },
  valueIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  valueStat: { fontFamily: Fonts.lexend.bold, fontSize: 10.5 },
  valueLabel: { fontFamily: Fonts.lexend.regular, fontSize: 8.5, marginTop: 2 },
  footer: { paddingTop: 12 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, height: 16, marginBottom: 11 },
  dot: { height: 7, borderRadius: 5 },
  nextButton: { height: 54, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, ...Shadow.gold },
  nextText: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: '#17100A' },
  loginLink: { alignItems: 'center', paddingTop: 12 },
  loginText: { fontFamily: Fonts.lexend.regular, fontSize: 10.5 },
  microcopy: { textAlign: 'center', fontFamily: Fonts.lexend.regular, fontSize: 9.5, paddingTop: 12 },
});
