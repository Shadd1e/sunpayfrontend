import { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts } from '../../constants/theme';
import SunPayLogo from '../../components/SunPayLogo';
import GlowOrb from '../../components/GlowOrb';

const { width, height } = Dimensions.get('window');

// Glow: 320×320 circle, centered at left:50%, top:42%, shifted up 55% of height
const GLOW_SIZE = 320;
const GLOW_TOP = height * 0.42 - GLOW_SIZE * 0.55;

export default function SplashScreen() {
  const router = useRouter();

  const glowOpacity = useRef(new Animated.Value(0.4)).current;
  const glowScale   = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoSlide   = useRef(new Animated.Value(36)).current;
  const tagOpacity  = useRef(new Animated.Value(0)).current;
  const tagSlide    = useRef(new Animated.Value(18)).current;
  const btnOpacity  = useRef(new Animated.Value(0)).current;
  const btnSlide    = useRef(new Animated.Value(18)).current;
  const pulse       = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Glow breathes: opacity 0.4↔0.85, scale 1↔1.2, 3.5s loop
    Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(glowOpacity, { toValue: 0.85, duration: 1750, useNativeDriver: true }),
          Animated.timing(glowScale,   { toValue: 1.2,  duration: 1750, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(glowOpacity, { toValue: 0.4, duration: 1750, useNativeDriver: true }),
          Animated.timing(glowScale,   { toValue: 1,   duration: 1750, useNativeDriver: true }),
        ]),
      ])
    ).start();

    // Logo rises (logoRise: 1s)
    Animated.parallel([
      Animated.timing(logoOpacity, { toValue: 1, duration: 1000, useNativeDriver: true }),
      Animated.spring(logoSlide,   { toValue: 0, tension: 35, friction: 6, useNativeDriver: true }),
    ]).start();

    // Tagline fades up at 280ms (fadeUp: 0.8s 0.28s)
    Animated.sequence([
      Animated.delay(280),
      Animated.parallel([
        Animated.timing(tagOpacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(tagSlide,   { toValue: 0, duration: 800, useNativeDriver: true }),
      ]),
    ]).start();

    // Buttons at 640ms (fadeUp: 0.8s 0.64s)
    Animated.sequence([
      Animated.delay(640),
      Animated.parallel([
        Animated.timing(btnOpacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(btnSlide,   { toValue: 0, duration: 800, useNativeDriver: true }),
      ]),
    ]).start();

    // Button pulse
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.03, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1,    duration: 1200, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  return (
    <View style={styles.container}>

      {/* ── AMBIENT GLOW ORBS ── */}
      <GlowOrb size={500} style={{ position: 'absolute', top: -100, left: -150, zIndex: 0 }} />
      <GlowOrb size={500} style={{ position: 'absolute', bottom: -80, right: -120, zIndex: 0 }} />

      {/* ── GLOW — three concentric circles, soft fade, no hard edge ── */}
      <Animated.View
        style={[
          styles.glowOuter,
          { opacity: glowOpacity, transform: [{ scale: glowScale }] },
        ]}
      >
        <View style={styles.glowMid}>
          <View style={styles.glowInner} />
        </View>
      </Animated.View>

      {/* ── LOGO + WORDMARK — no border, no background ── */}
      <Animated.View
        style={[
          styles.logoWrap,
          { opacity: logoOpacity, transform: [{ translateY: logoSlide }] },
        ]}
      >
        {/* Logo image — no frame, transparent background */}
        <SunPayLogo variant="light" width={88} height={88} />

        {/* Wordmark */}
        <View style={styles.wordmark}>
          <Text style={styles.wordmarkName}>
            SUN<Text style={styles.wordmarkAccent}>PAY</Text>
          </Text>
          <Text style={styles.wordmarkSub}>by Sun Jade Nigeria</Text>
        </View>
      </Animated.View>

      {/* ── TAGLINE ── */}
      <Animated.Text
        style={[
          styles.tagline,
          { opacity: tagOpacity, transform: [{ translateY: tagSlide }] },
        ]}
      >
        Your world, Simplified.
      </Animated.Text>

      {/* ── BOTTOM ── */}
      <Animated.View
        style={[
          styles.bottom,
          { opacity: btnOpacity, transform: [{ translateY: btnSlide }] },
        ]}
      >
        <Animated.View style={{ transform: [{ scale: pulse }], width: '100%' }}>
          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={() => router.push('/(auth)/register')}
            activeOpacity={0.85}
          >
            <Text style={styles.btnPrimaryText}>Get Started</Text>
          </TouchableOpacity>
        </Animated.View>

        <TouchableOpacity
          style={styles.btnGhost}
          onPress={() => router.push('/(auth)/login')}
          activeOpacity={0.7}
        >
          <Text style={styles.btnGhostText}>I already have an account</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push({ pathname: '/(auth)/register', params: { role: 'merchant' } })}
          activeOpacity={0.7}
        >
          <Text style={styles.sellText}>
            Sell with <Text style={styles.sellAccent}>SunPay →</Text>
          </Text>
        </TouchableOpacity>

        <Text style={styles.brand}>Sun Jade Nigeria Limited</Text>
      </Animated.View>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.light.bg,   // #F0EFE9 — light mode default
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  // ── GLOW ──
  // Three concentric circles at decreasing opacity → natural radial fade
  glowOuter: {
    position: 'absolute',
    top: GLOW_TOP,
    alignSelf: 'center',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    borderRadius: GLOW_SIZE / 2,
    backgroundColor: 'rgba(245,166,35,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowMid: {
    width: GLOW_SIZE * 0.68,
    height: GLOW_SIZE * 0.68,
    borderRadius: (GLOW_SIZE * 0.68) / 2,
    backgroundColor: 'rgba(245,166,35,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowInner: {
    width: GLOW_SIZE * 0.38,
    height: GLOW_SIZE * 0.38,
    borderRadius: (GLOW_SIZE * 0.38) / 2,
    backgroundColor: 'rgba(245,166,35,0.13)',
  },

  // ── LOGO ──
  // No border, no background — matches HTML: background:transparent;border:none;padding:0
  logoWrap: {
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },

  // ── WORDMARK ──
  wordmark: {
    alignItems: 'center',
    gap: 3,
  },
  wordmarkName: {
    fontFamily: Fonts.lexend.extraBold,   // Lexend_800ExtraBold — closest to Black Ops One weight
    fontSize: 30,
    color: Colors.light.text,            // #0C0C0C
    letterSpacing: 3,                    // HTML has letter-spacing:2px + Black Ops One is naturally wide
    lineHeight: 32,
  },
  wordmarkAccent: {
    color: Colors.gold,                  // #F5A623
  },
  wordmarkSub: {
    fontFamily: Fonts.lexend.semiBold,
    fontSize: 9,
    color: Colors.light.text3,           // #ABABAB
    letterSpacing: 4,
    textTransform: 'uppercase',
  },

  // ── TAGLINE ──
  tagline: {
    fontFamily: Fonts.lexend.medium,
    fontSize: 11.5,
    color: Colors.light.text2,           // #666666
    marginBottom: 32,
  },

  // ── BOTTOM ──
  bottom: {
    position: 'absolute',
    bottom: 44,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 30,
  },
  btnPrimary: {
    width: '100%',
    padding: 18,
    backgroundColor: Colors.gold,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  btnPrimaryText: {
    fontFamily: Fonts.lexend.extraBold,
    fontSize: 15,
    color: '#000',
    letterSpacing: 0.3,
  },
  btnGhost: {
    width: '100%',
    padding: 17,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.light.border,    // rgba(0,0,0,0.07)
    alignItems: 'center',
  },
  btnGhostText: {
    fontFamily: Fonts.lexend.semiBold,
    fontSize: 14,
    color: Colors.light.text2,
  },
  brand: {
    fontFamily: Fonts.lexend.semiBold,
    fontSize: 9,
    color: Colors.light.text3,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  sellText: {
    fontFamily: Fonts.lexend.semiBold,
    fontSize: 12,
    color: Colors.light.text2,
  },
  sellAccent: {
    color: Colors.gold,
    fontFamily: Fonts.lexend.bold,
  },
});
