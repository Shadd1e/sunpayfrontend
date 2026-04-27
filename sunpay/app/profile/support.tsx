import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';

type SupportItem = { icon: IconName; title: string; desc: string; action: () => void };

export default function SupportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const s = styles(colors);

  const ITEMS: SupportItem[] = [
    { icon: 'phone',  title: 'Call Support',      desc: '+234 800 SUN JADE',   action: () => Linking.openURL('tel:+2348007865233') },
    { icon: 'edit',   title: 'Send a Message',    desc: 'support@sunpay.ng',   action: () => Linking.openURL('mailto:support@sunpay.ng') },
    { icon: 'globe',  title: 'Visit Help Centre', desc: 'sunpay.ng/help',      action: () => Linking.openURL('https://sunpay.ng/help') },
    { icon: 'share',  title: 'WhatsApp Support',  desc: 'Chat with our team',  action: () => Linking.openURL('https://wa.me/2348007865233') },
  ];

  const FAQS = [
    { q: 'How do I fund my SunCoins wallet?', a: 'Tap "Top Up" on the dashboard and choose a payment method — debit card, bank transfer, or crypto.' },
    { q: 'What happens when my card is tapped?', a: 'SunCoins are instantly deducted from your balance and a notification is sent to your device.' },
    { q: 'Can I use SunPay anywhere?', a: 'SunPay is currently only valid at Sun Jade Nigeria Limited locations with NFC-enabled terminals.' },
    { q: 'How do I freeze my card?', a: 'Go to My Card → Freeze Card. You can unfreeze it at any time from the same screen.' },
  ];

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)")} activeOpacity={0.7}>
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={s.title}>Support</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[s.sectionLabel, { color: colors.text }]}>Contact Us</Text>
        {ITEMS.map(item => (
          <TouchableOpacity
            key={item.title}
            style={[s.row, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={item.action}
            activeOpacity={0.8}
          >
            <View style={[s.iconWrap, { backgroundColor: colors.bg3 }]}>
              <Icon name={item.icon} size={16} color={Colors.gold} />
            </View>
            <View style={s.rowText}>
              <Text style={[s.rowTitle, { color: colors.text }]}>{item.title}</Text>
              <Text style={[s.rowDesc, { color: colors.text2 }]}>{item.desc}</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.text3} />
          </TouchableOpacity>
        ))}

        <Text style={[s.sectionLabel, { color: colors.text, marginTop: 28 }]}>FAQs</Text>
        {FAQS.map((faq, i) => (
          <View key={i} style={[s.faqItem, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.faqQ, { color: colors.text }]}>{faq.q}</Text>
            <Text style={[s.faqA, { color: colors.text2 }]}>{faq.a}</Text>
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
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  sectionLabel: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 15, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 8 },
  iconWrap: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  rowDesc: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 2 },
  faqItem: { padding: 16, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 8 },
  faqQ: { fontFamily: Fonts.lexend.bold, fontSize: 13, marginBottom: 8 },
  faqA: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18 },
});
