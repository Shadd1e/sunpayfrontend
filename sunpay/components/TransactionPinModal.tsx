import { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, Animated, Vibration,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from './Icon';

export const TX_PIN_KEY    = 'sunpay_tx_pin';
const MAX_ATTEMPTS = 3;
const LOCKOUT_MS   = 30_000;

const NUMPAD = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

interface TransactionPinModalProps {
  visible: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function TransactionPinModal({
  visible, onSuccess, onCancel,
}: TransactionPinModalProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const [pin, setPin]         = useState('');
  const [error, setError]     = useState('');
  const [attempts, setAttempts] = useState(0);
  const [locked, setLocked]   = useState(false);
  const [lockSecs, setLockSecs] = useState(0);
  const [noPinSet, setNoPinSet] = useState(false);

  const shakeAnim  = useRef(new Animated.Value(0)).current;
  const lockTimer  = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!visible) {
      setPin('');
      setError('');
      setAttempts(0);
      setNoPinSet(false);
    } else {
      // Check whether a TX PIN exists when the modal opens
      SecureStore.getItemAsync(TX_PIN_KEY).then(stored => {
        setNoPinSet(!stored);
      }).catch(() => {
        setNoPinSet(true);
      });
    }
  }, [visible]);

  useEffect(() => {
    return () => { if (lockTimer.current) clearInterval(lockTimer.current); };
  }, []);

  function shake() {
    Vibration.vibrate(200);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10,  duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6,   duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0,   duration: 55, useNativeDriver: true }),
    ]).start();
  }

  function startLockout() {
    setLocked(true);
    setLockSecs(30);
    lockTimer.current = setInterval(() => {
      setLockSecs(s => {
        if (s <= 1) {
          clearInterval(lockTimer.current!);
          setLocked(false);
          setAttempts(0);
          setError('');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function handleKey(key: string) {
    if (locked) return;
    if (key === '⌫') { setPin(p => p.slice(0, -1)); setError(''); return; }
    if (key === '' || pin.length >= 4) return;
    const next = pin + key;
    setPin(next);
    if (next.length === 4) setTimeout(() => verify(next), 80);
  }

  async function verify(entered: string) {
    const stored = await SecureStore.getItemAsync(TX_PIN_KEY);
    if (!stored) {
      // No PIN set — show in-modal message instead of calling onSuccess
      setNoPinSet(true);
      return;
    }
    if (entered === stored) {
      setPin('');
      setError('');
      onSuccess();
    } else {
      shake();
      const newAttempts = attempts + 1;
      setAttempts(newAttempts);
      setPin('');
      if (newAttempts >= MAX_ATTEMPTS) {
        startLockout();
        setError('Too many attempts. Try again in 30 seconds.');
      } else {
        setError(`Wrong PIN. ${MAX_ATTEMPTS - newAttempts} attempt${MAX_ATTEMPTS - newAttempts !== 1 ? 's' : ''} remaining.`);
      }
    }
  }

  const s = styles(colors);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.card }]}>
          <View style={s.handle} />
          <View style={s.headerRow}>
            <Text style={[s.title, { color: colors.text }]}>Enter Transaction PIN</Text>
            <TouchableOpacity onPress={onCancel} activeOpacity={0.7}>
              <Icon name="x" size={16} color={colors.text3} />
            </TouchableOpacity>
          </View>

          {noPinSet ? (
            // ── No PIN set: block the transaction and prompt user to set one ──
            <View style={s.noPinWrap}>
              <View style={[s.noPinIcon, { backgroundColor: Colors.gold + '18' }]}>
                <Icon name="lock" size={28} color={Colors.gold} />
              </View>
              <Text style={[s.noPinTitle, { color: colors.text }]}>
                You haven't set a Transaction PIN yet.
              </Text>
              <Text style={[s.noPinSub, { color: colors.text3 }]}>
                A Transaction PIN is required to make payments. Set one in Settings.
              </Text>
              <TouchableOpacity
                style={s.goSettingsBtn}
                onPress={() => { onCancel(); router.push('/settings' as any); }}
                activeOpacity={0.85}
              >
                <Text style={s.goSettingsBtnText}>Go to Settings</Text>
              </TouchableOpacity>
            </View>
          ) : (
            // ── Normal PIN entry ──
            <>
              <Text style={[s.subtitle, { color: colors.text3 }]}>
                Verify with your 4-digit transaction PIN
              </Text>

              <Animated.View style={[s.dotsRow, { transform: [{ translateX: shakeAnim }] }]}>
                {[0,1,2,3].map(i => (
                  <View
                    key={i}
                    style={[
                      s.dot,
                      pin.length > i && s.dotFilled,
                      error && { borderColor: Colors.red },
                    ]}
                  />
                ))}
              </Animated.View>

              {locked ? (
                <Text style={[s.errorText, { color: Colors.red }]}>
                  Locked for {lockSecs}s
                </Text>
              ) : error ? (
                <Text style={[s.errorText, { color: Colors.red }]}>{error}</Text>
              ) : null}

              <View style={s.numpad}>
                {NUMPAD.map((key, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      s.numKey,
                      key === '' && { opacity: 0 },
                      { backgroundColor: key === '⌫' ? 'transparent' : colors.bg3 },
                    ]}
                    onPress={() => handleKey(key)}
                    activeOpacity={0.6}
                    disabled={key === '' || locked}
                  >
                    {key === '⌫' ? (
                      <Icon name="chevron-left" size={18} color={colors.text} />
                    ) : (
                      <Text style={[s.numText, { color: colors.text }]}>{key}</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={s.cancelBtn} onPress={onCancel} activeOpacity={0.7}>
                <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40, alignItems: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.gold + '40', marginBottom: 20 },
  headerRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3 },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginBottom: 28, alignSelf: 'flex-start' },
  dotsRow: { flexDirection: 'row', gap: 20, marginBottom: 12 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2.5, borderColor: Colors.gold },
  dotFilled: { backgroundColor: Colors.gold },
  errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, marginBottom: 12, textAlign: 'center' },
  numpad: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', gap: 12, justifyContent: 'center', marginTop: 8 },
  numKey: {
    width: 76, height: 62, borderRadius: Radius.lg,
    alignItems: 'center', justifyContent: 'center',
  },
  numText: { fontFamily: Fonts.lexend.bold, fontSize: 22 },
  cancelBtn: { paddingVertical: 14 },
  cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  // No-PIN state
  noPinWrap: { width: '100%', alignItems: 'center', paddingVertical: 16 },
  noPinIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  noPinTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, textAlign: 'center', marginBottom: 10, letterSpacing: -0.2 },
  noPinSub: { fontFamily: Fonts.lexend.regular, fontSize: 12.5, textAlign: 'center', lineHeight: 19, marginBottom: 24, paddingHorizontal: 8 },
  goSettingsBtn: { backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 14, paddingHorizontal: 40, alignItems: 'center' },
  goSettingsBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
});
