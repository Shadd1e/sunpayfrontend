import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch, ActivityIndicator,
  Modal, TextInput, Alert,
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { useRole } from '../hooks/useRole';
import Icon, { IconName } from '../components/Icon';
import { auth, supabase } from '../lib/api';
import { BIOMETRIC_KEY } from './(auth)/login';
import { TX_PIN_KEY } from '../components/TransactionPinModal';

const MENU: { icon: IconName; label: string; route: string }[] = [
  { icon: 'lock', label: 'Change Password',  route: '/profile/password'      },
  { icon: 'bell', label: 'Notifications',    route: '/profile/notifications' },
  { icon: 'help', label: 'Support',          route: '/profile/support'       },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const { dailyLimit, refreshRole } = useRole();
  const [signingOut, setSigningOut] = useState(false);
  const [limitModal, setLimitModal] = useState(false);
  const [limitInput, setLimitInput] = useState('');
  const [limitSaving, setLimitSaving] = useState(false);

  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [hasTxPin, setHasTxPin] = useState(false);

  useEffect(() => {
    (async () => {
      const [creds, txPin] = await Promise.all([
        SecureStore.getItemAsync(BIOMETRIC_KEY),
        SecureStore.getItemAsync(TX_PIN_KEY),
      ]);
      setBiometricEnabled(!!creds);
      setHasTxPin(!!txPin);
    })();
  }, []);

  async function toggleBiometric(enabled: boolean) {
    if (!enabled) {
      await SecureStore.deleteItemAsync(BIOMETRIC_KEY);
      setBiometricEnabled(false);
    } else {
      const supported = await LocalAuthentication.hasHardwareAsync();
      const enrolled  = supported ? await LocalAuthentication.isEnrolledAsync() : false;
      if (!supported || !enrolled) {
        Alert.alert('Not Available', 'Biometric authentication is not available on this device.');
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Confirm to enable biometric login',
      });
      if (result.success) {
        setBiometricEnabled(true);
        Alert.alert('Enabled', 'Next time you sign in with your password, biometric login will be saved automatically.');
      }
    }
  }

  async function saveLimit() {
    const num = parseFloat(limitInput);
    if (isNaN(num) || num < 0) { Alert.alert('Invalid', 'Enter a positive number or 0 to remove the limit.'); return; }
    setLimitSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');
      await supabase.from('profiles').update({ daily_limit: num > 0 ? num : null }).eq('id', user.id);
      await refreshRole();
      setLimitModal(false);
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'Failed to update limit.');
    }
    setLimitSaving(false);
  }

  const handleSignOut = async () => {
    setSigningOut(true);
    await auth.signOut();
  };

  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity
          style={[s.backBtn, { backgroundColor: colors.bg3 }]}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as any)}
          activeOpacity={0.7}
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.text }]}>Settings</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
      >
        {/* Theme Toggle */}
        <View style={[s.themeRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
            <Icon name={isDark ? 'moon' : 'sun'} size={16} color={Colors.gold} />
          </View>
          <Text style={[s.menuLabel, { flex: 1, color: colors.text }]}>
            {isDark ? 'Dark Mode' : 'Light Mode'}
          </Text>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: colors.bg4, true: Colors.gold }}
            thumbColor={isDark ? '#fff' : colors.bg3}
          />
        </View>

        {/* Menu Items */}
        <View style={s.menuList}>
          {MENU.map(m => (
            <TouchableOpacity
              key={m.label}
              style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => router.push(m.route as any)}
              activeOpacity={0.8}
            >
              <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
                <Icon name={m.icon} size={16} color={Colors.gold} />
              </View>
              <Text style={[s.menuLabel, { color: colors.text }]}>{m.label}</Text>
              <Icon name="chevron-right" size={16} color={colors.text3} />
            </TouchableOpacity>
          ))}

          {/* Daily Spending Limit */}
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => { setLimitInput(dailyLimit ? String(dailyLimit) : ''); setLimitModal(true); }}
            activeOpacity={0.8}
          >
            <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
              <Icon name="alert" size={16} color={Colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.menuLabel, { color: colors.text }]}>Daily Spending Limit</Text>
              <Text style={[s.menuSub, { color: colors.text3 }]}>
                {dailyLimit ? `₦${dailyLimit.toLocaleString()} / day` : 'No limit set'}
              </Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>

          {/* Biometric */}
          <View style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
              <Icon name="lock" size={16} color={Colors.gold} />
            </View>
            <Text style={[s.menuLabel, { flex: 1, color: colors.text }]}>Fingerprint Login</Text>
            <Switch
              value={biometricEnabled}
              onValueChange={toggleBiometric}
              trackColor={{ false: colors.bg4, true: Colors.gold }}
              thumbColor={biometricEnabled ? '#fff' : colors.bg3}
            />
          </View>

          {/* Login PIN */}
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push({ pathname: '/set-pin', params: { mode: 'login' } } as any)}
            activeOpacity={0.8}
          >
            <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
              <Icon name="lock" size={16} color={Colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.menuLabel, { color: colors.text }]}>Login PIN</Text>
              <Text style={[s.menuSub, { color: colors.text3 }]}>
                {hasTxPin ? 'PIN set' : 'Not configured'}
              </Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>

          {/* Transaction PIN */}
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push({ pathname: '/set-pin', params: { mode: 'tx' } } as any)}
            activeOpacity={0.8}
          >
            <View style={[s.menuIcon, { backgroundColor: colors.bg3 }]}>
              <Icon name="lock" size={16} color={Colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.menuLabel, { color: colors.text }]}>Transaction PIN</Text>
              <Text style={[s.menuSub, { color: colors.text3 }]}>
                {hasTxPin ? 'PIN set' : 'Not configured'}
              </Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>
        </View>

        {/* Limit Modal */}
        <Modal visible={limitModal} transparent animationType="slide" onRequestClose={() => setLimitModal(false)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: colors.card }]}>
              <Text style={[s.sheetTitle, { color: colors.text }]}>Daily Spending Limit</Text>
              <Text style={[s.sheetBody, { color: colors.text3 }]}>Set the maximum you can spend per day. Enter 0 to remove the limit.</Text>
              <TextInput
                style={[s.limitInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={limitInput}
                onChangeText={setLimitInput}
                placeholder="e.g. 10000"
                placeholderTextColor={colors.text3}
                keyboardType="decimal-pad"
              />
              <TouchableOpacity
                style={[s.saveBtn, limitSaving && { opacity: 0.6 }]}
                onPress={saveLimit}
                disabled={limitSaving}
                activeOpacity={0.85}
              >
                {limitSaving ? <ActivityIndicator color="#000" /> : <Text style={s.saveBtnText}>Save Limit</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setLimitModal(false)} activeOpacity={0.7}>
                <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Sign Out — at bottom */}
        <View style={s.signOutWrap}>
          <TouchableOpacity
            style={[s.menuItem, { backgroundColor: colors.card, borderColor: Colors.red + '30', opacity: signingOut ? 0.6 : 1 }]}
            onPress={handleSignOut}
            activeOpacity={0.8}
            disabled={signingOut}
          >
            <View style={[s.menuIcon, { backgroundColor: Colors.red + '14' }]}>
              {signingOut
                ? <ActivityIndicator size="small" color={Colors.red} />
                : <Icon name="logout" size={16} color={Colors.red} />
              }
            </View>
            <Text style={[s.menuLabel, { color: Colors.red }]}>Sign Out</Text>
            <Icon name="chevron-right" size={16} color={Colors.red} />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 17 },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  themeRow: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 7 },
  menuList: { gap: 7, marginBottom: 0 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg, borderWidth: 1 },
  menuIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { fontFamily: Fonts.lexend.bold, fontSize: 12.5 },
  menuSub: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 1 },
  signOutWrap: { marginTop: 32 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 44 },
  sheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3, marginBottom: 8 },
  sheetBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18, marginBottom: 20 },
  limitInput: { borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: 16, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 16, marginBottom: 20 },
  saveBtn: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center' },
  saveBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  cancelBtn: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
});
