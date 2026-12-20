import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { profile } from '../../lib/api';

const STEPS: [string, string][] = [
  ['01', 'Collect your free card at a Sun Autowash location'],
  ['02', 'Get it linked to your SunPay account'],
  ['03', 'Load wash time from your SunPay balance'],
  ['04', 'Tap your card at the wash to pay'],
];

export default function GetCardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [name, setName] = useState('');

  useEffect(() => {
    profile.get().then(({ data }) => setName(String(data?.full_name ?? '').trim().toUpperCase())).catch(() => {});
  }, []);

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={[s.back, { backgroundColor: colors.card }]} activeOpacity={0.8}>
          <Icon name="chevron-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[s.head, { color: colors.text }]}>Get your free SunPay Card</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.card}>
          <Text style={s.brand}>SUNPAY</Text>
          <Text style={s.dots}>••••  ••••  ••••  ••••</Text>
          <Text style={s.cardName} numberOfLines={1}>{name || 'YOUR NAME'}</Text>
        </View>
        <Text style={[s.title, { color: colors.text }]}>Pay for your wash with a tap.</Text>
        <Text style={[s.body, { color: colors.text2 }]}>
          Collect your card at a Sun Autowash location and use it to pay for your wash. We'll show locations here as they open.
        </Text>
        <View style={[s.info, { backgroundColor: colors.card }]}>
          <Text style={[s.infoTitle, { color: colors.text }]}>How it works</Text>
          {STEPS.map(([n, t]) => (
            <View style={s.step} key={n}><Text style={s.num}>{n}</Text><Text style={[s.stepText, { color: colors.text }]}>{t}</Text></View>
          ))}
        </View>
        <View style={[s.note, { backgroundColor: Colors.goldDim }]}>
          <Icon name="info" size={17} color={Colors.gold} />
          <Text style={[s.noteText, { color: colors.text2 }]}>No Sun Autowash location is open yet. Check back soon, or contact us if you have a question about your card.</Text>
        </View>
        <TouchableOpacity style={s.primary} onPress={() => router.push('/profile/support')} activeOpacity={0.85}>
          <Text style={s.primaryText}>Contact support</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingTop: 58, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  head: { fontFamily: Fonts.lexend.extraBold, fontSize: 16 },
  content: { padding: 20, paddingBottom: 40 },
  card: { height: 190, borderRadius: 26, backgroundColor: '#16110B', padding: 25, justifyContent: 'space-between', marginBottom: 24 },
  brand: { fontFamily: Fonts.lexend.extraBold, color: Colors.gold, fontSize: 17, letterSpacing: 2 },
  dots: { fontFamily: Fonts.lexend.bold, color: '#fff', fontSize: 18, letterSpacing: 1 },
  cardName: { fontFamily: Fonts.lexend.bold, color: '#fff', fontSize: 12, letterSpacing: 1 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 25, lineHeight: 32, letterSpacing: -0.5 },
  body: { fontFamily: Fonts.lexend.regular, fontSize: 14, lineHeight: 21, marginTop: 10 },
  info: { borderRadius: 24, padding: 20, marginTop: 22 },
  infoTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, marginBottom: 8 },
  step: { flexDirection: 'row', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(127,127,127,.15)' },
  num: { fontFamily: Fonts.lexend.extraBold, color: Colors.gold, fontSize: 12, width: 38 },
  stepText: { fontFamily: Fonts.lexend.bold, fontSize: 13, flex: 1, lineHeight: 20 },
  note: { borderRadius: 18, padding: 15, marginTop: 14, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  noteText: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18, flex: 1 },
  primary: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center', marginTop: 18, ...Shadow.gold },
  primaryText: { fontFamily: Fonts.lexend.extraBold, color: '#000', fontSize: 14 },
});
