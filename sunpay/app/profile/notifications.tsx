import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';

type NotifItem = { icon: IconName; title: string; desc: string; key: string };

const NOTIFS: NotifItem[] = [
  { icon: 'nfc',          title: 'Card Tap Alerts',     desc: 'Get notified every time your card is tapped',         key: 'tap'      },
  { icon: 'arrow-down',   title: 'Top Up Success',      desc: 'Confirm when SunCoins are added to your account',     key: 'topup'    },
  { icon: 'zap',          title: 'Bill Payments',       desc: 'Receive receipts for all bill transactions',          key: 'bills'    },
  { icon: 'bell',         title: 'Promotional Offers',  desc: 'Get updates on discounts at Sun Jade locations',      key: 'promo'    },
  { icon: 'alert',        title: 'Security Alerts',     desc: 'Important alerts about your account security',        key: 'security' },
];

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    tap: true, topup: true, bills: true, promo: false, security: true,
  });
  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)")} activeOpacity={0.7}>
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={s.title}>Notifications</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {NOTIFS.map(n => (
          <View key={n.key} style={[s.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.iconWrap, { backgroundColor: colors.bg3 }]}>
              <Icon name={n.icon} size={16} color={Colors.gold} />
            </View>
            <View style={s.rowText}>
              <Text style={[s.rowTitle, { color: colors.text }]}>{n.title}</Text>
              <Text style={[s.rowDesc, { color: colors.text2 }]}>{n.desc}</Text>
            </View>
            <Switch
              value={prefs[n.key]}
              onValueChange={v => setPrefs(p => ({ ...p, [n.key]: v }))}
              trackColor={{ false: colors.bg4, true: Colors.gold }}
              thumbColor={prefs[n.key] ? '#fff' : colors.bg3}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, color: colors.text },
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg, borderWidth: 1 },
  iconWrap: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  rowDesc: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 2, lineHeight: 16 },
});
