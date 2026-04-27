import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';

export default function PasswordScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [current, setCurrent]   = useState('');
  const [newPass, setNewPass]   = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew]         = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const s = styles(colors);

  const fields = [
    { label: 'CURRENT PASSWORD', value: current, set: setCurrent, show: showCurrent, toggle: () => setShowCurrent(p => !p) },
    { label: 'NEW PASSWORD',     value: newPass, set: setNewPass, show: showNew,     toggle: () => setShowNew(p => !p)     },
    { label: 'CONFIRM PASSWORD', value: confirm, set: setConfirm, show: showConfirm, toggle: () => setShowConfirm(p => !p) },
  ];

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)")} activeOpacity={0.7}>
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={s.title}>Change Password</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={[s.infoBox, { backgroundColor: Colors.goldDim, borderColor: Colors.gold + '40' }]}>
          <Icon name="lock" size={16} color={Colors.gold} />
          <Text style={s.infoText}>Use at least 8 characters with a mix of letters, numbers, and symbols.</Text>
        </View>

        {fields.map(f => (
          <View key={f.label} style={s.fieldWrap}>
            <Text style={[s.label, { color: colors.text3 }]}>{f.label}</Text>
            <View style={[s.inputRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <TextInput
                style={[s.input, { color: colors.text }]}
                value={f.value}
                onChangeText={f.set}
                secureTextEntry={!f.show}
                placeholder="••••••••"
                placeholderTextColor={colors.text3}
              />
              <TouchableOpacity onPress={f.toggle} activeOpacity={0.7} style={s.eyeBtn}>
                <Icon name={f.show ? 'eye-off' : 'eye'} size={16} color={colors.text3} />
              </TouchableOpacity>
            </View>
          </View>
        ))}

        <TouchableOpacity style={s.btn} activeOpacity={0.85}>
          <Text style={s.btnText}>Update Password</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, color: colors.text },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 13, borderWidth: 1, marginBottom: 24 },
  infoText: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: Colors.gold, flex: 1, lineHeight: 18 },
  fieldWrap: { marginBottom: 16 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 7 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingRight: 12 },
  input: { flex: 1, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  eyeBtn: { padding: 4 },
  btn: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 8, shadowColor: Colors.gold, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
});
