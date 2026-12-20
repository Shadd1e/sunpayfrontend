import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Animated, Vibration,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from '../components/Icon';

export const LOGIN_PIN_KEY = 'sunpay_pin';
export const TX_PIN_KEY    = 'sunpay_tx_pin';

const NUMPAD = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

export default function SetPinScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isLoginPin = mode !== 'tx';
  const KEY = isLoginPin ? LOGIN_PIN_KEY : TX_PIN_KEY;

  const [phase, setPhase] = useState<'enter' | 'confirm'>('enter');
  const [pin, setPin]   = useState('');
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');

  const shakeAnim = useRef(new Animated.Value(0)).current;

  function shake() {
    Vibration.vibrate(200);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10,  duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6,   duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0,   duration: 60, useNativeDriver: true }),
    ]).start();
  }

  function handleKey(key: string) {
    if (key === '⌫') {
      setPin(p => p.slice(0, -1));
      setError('');
      return;
    }
    if (key === '') return;
    if (pin.length >= 4) return;
    const next = pin + key;
    setPin(next);

    if (next.length === 4) {
      setTimeout(() => processPin(next), 80);
    }
  }

  async function processPin(entered: string) {
    if (phase === 'enter') {
      setFirst(entered);
      setPin('');
      setPhase('confirm');
    } else {
      if (entered !== first) {
        shake();
        setError("PINs don't match. Try again.");
        setPin('');
        setFirst('');
        setPhase('enter');
      } else {
        await SecureStore.setItemAsync(KEY, entered);
        router.back();
      }
    }
  }

  const s = styles(colors);
  const title = isLoginPin ? 'Set Login PIN' : 'Set Transaction PIN';
  const subtitle = phase === 'enter'
    ? 'Choose a 4-digit PIN'
    : 'Enter it again to confirm';

  return (
    <View style={s.root}>
      <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
        <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
      </TouchableOpacity>

      <View style={s.top}>
        <Text style={[s.title, { color: colors.text }]}>{title}</Text>
        <Text style={[s.subtitle, { color: colors.text3 }]}>{subtitle}</Text>

        <Animated.View style={[s.dotsRow, { transform: [{ translateX: shakeAnim }] }]}>
          {[0,1,2,3].map(i => (
            <View
              key={i}
              style={[
                s.dot,
                pin.length > i && s.dotFilled,
                { borderColor: error ? Colors.red : Colors.gold },
              ]}
            />
          ))}
        </Animated.View>

        {!!error && (
          <Text style={s.errorText}>{error}</Text>
        )}
      </View>

      <View style={s.numpad}>
        {NUMPAD.map((key, idx) => (
          <TouchableOpacity
            key={idx}
            style={[
              s.numKey,
              key === '' && { opacity: 0 },
              { backgroundColor: key === '⌫' ? 'transparent' : colors.card },
            ]}
            onPress={() => handleKey(key)}
            activeOpacity={0.6}
            disabled={key === ''}
          >
            {key === '⌫' ? (
              <Icon name="chevron-left" size={20} color={colors.text} />
            ) : (
              <Text style={[s.numText, { color: colors.text }]}>{key}</Text>
            )}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 56 },
  backBtn: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3,
    alignItems: 'center', justifyContent: 'center', marginLeft: 22, marginBottom: 32,
  },
  top: { flex: 1, alignItems: 'center', paddingTop: 24 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, letterSpacing: -0.4, marginBottom: 8 },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 13, marginBottom: 36 },
  dotsRow: { flexDirection: 'row', gap: 20, marginBottom: 16 },
  dot: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 2.5,
  },
  dotFilled: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  errorText: {
    fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red,
    marginTop: 8, textAlign: 'center',
  },
  numpad: {
    flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 30, paddingBottom: 48, gap: 16,
    justifyContent: 'center',
  },
  numKey: {
    width: 80, height: 72, borderRadius: Radius.lg,
    alignItems: 'center', justifyContent: 'center',
  },
  numText: { fontFamily: Fonts.lexend.bold, fontSize: 22 },
});
