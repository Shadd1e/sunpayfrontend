import { useRef, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton, { SkeletonRow } from '../../components/Skeleton';
import SunPayLogo from '../../components/SunPayLogo';
import { nfc } from '../../lib/api';

type Card = {
  card_no: string;
  is_frozen: boolean;
  linked_at: string;
};

export default function CardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [card, setCard]           = useState<Card | null | undefined>(undefined);
  const [freezeLoading, setFreezeLoading] = useState(false);
  const cardAnim    = useRef(new Animated.Value(0)).current;
  const cardSlide   = useRef(new Animated.Value(30)).current;
  const ripple1     = useRef(new Animated.Value(0.5)).current;
  const ripple2     = useRef(new Animated.Value(0.3)).current;
  const ripple3     = useRef(new Animated.Value(0.1)).current;
  const contentAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(cardAnim,  { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(cardSlide, { toValue: 0, tension: 35, friction: 7, useNativeDriver: true }),
      ]),
      Animated.timing(contentAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();

    Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(ripple1, { toValue: 1,    duration: 1400, useNativeDriver: true }),
          Animated.timing(ripple2, { toValue: 0.75, duration: 1400, useNativeDriver: true }),
          Animated.timing(ripple3, { toValue: 0.5,  duration: 1400, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(ripple1, { toValue: 0.5, duration: 1400, useNativeDriver: true }),
          Animated.timing(ripple2, { toValue: 0.3, duration: 1400, useNativeDriver: true }),
          Animated.timing(ripple3, { toValue: 0.1, duration: 1400, useNativeDriver: true }),
        ]),
      ])
    ).start();

    nfc.getCard().then(({ data }) => {
      setCard(data ?? null);
    }).catch(() => setCard(null));
  }, []);

  const handleToggleFreeze = async () => {
    if (!card) return;
    setFreezeLoading(true);
    try {
      await nfc.setFrozen(!card.is_frozen);
      setCard(prev => prev ? { ...prev, is_frozen: !prev.is_frozen } : prev);
    } catch (_) {}
    setFreezeLoading(false);
  };

  const last4 = card?.card_no
    ? card.card_no.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()
    : '????';

  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>My SunPay Card</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        {card === undefined ? (
          <View style={{ gap: 12, marginTop: 8 }}>
            <Skeleton width="100%" height={190} radius={22} />
            <Skeleton width="60%" height={12} radius={5} style={{ alignSelf: 'center', marginTop: 8 }} />
            <SkeletonRow style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16 }} />
            <SkeletonRow style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16 }} />
          </View>
        ) : card === null ? (
          <Animated.View style={[s.noCardBox, { backgroundColor: colors.card, opacity: contentAnim }]}>
            <View style={s.noCardIcon}><Icon name="card" size={34} color="#000" /></View>
            <Text style={[s.noCardTitle, { color: colors.text }]}>Your SunPay Card</Text>
            <Text style={[s.noCardSub, { color: colors.text2 }]}>Get a free physical card and use it to pay for services at approved SunPay spots.</Text>
            <View style={s.benefits}>
              {['Free physical card', 'Secure payments', 'Convenient at approved SunPay spots'].map(item => (
                <View key={item} style={s.benefit}><Icon name="check" size={14} color={Colors.green} /><Text style={[s.benefitText,{color:colors.text2}]}>{item}</Text></View>
              ))}
            </View>
            <TouchableOpacity style={s.getCardBtn} onPress={() => router.push('/card/get-card')} activeOpacity={0.85}>
              <Text style={s.getCardText}>Get My Card</Text><Icon name="chevron-right" size={16} color="#000" />
            </TouchableOpacity>
          </Animated.View>
        ) : (
          <>
            {/* Physical Card */}
            <Animated.View style={[s.card, { opacity: cardAnim, transform: [{ translateY: cardSlide }] }]}>
              <View style={StyleSheet.absoluteFill}>
                <View style={s.cardBg} />
                <View style={s.cardAccent} />
              </View>
              <View style={s.cardContent}>
                <View style={s.cardTop}>
                  <SunPayLogo variant="dark" width={40} height={40} />
                  <Icon name="nfc" size={24} color={Colors.gold} strokeWidth={1.5} />
                </View>
                <Text style={s.cardNumber}>•••• •••• •••• {last4}</Text>
                <View style={s.cardBottom}>
                  <View>
                    <Text style={s.cardHolderLabel}>CARD UID</Text>
                    <Text style={s.cardHolderName}>••••{last4}</Text>
                  </View>
                  <View style={s.cardBadge}>
                    <Text style={s.cardBadgeText}>SunPay</Text>
                  </View>
                </View>
              </View>
            </Animated.View>

            {/* Tap to Pay */}
            <Animated.View style={[s.tapArea, { opacity: contentAnim }]}>
              <View style={s.rippleWrap}>
                <Animated.View style={[s.ripple,           { opacity: ripple3 }]} />
                <Animated.View style={[s.ripple, s.rippleMid,   { opacity: ripple2 }]} />
                <Animated.View style={[s.ripple, s.rippleInner, { opacity: ripple1 }]} />
                <View style={s.tapIconWrap}>
                  <Icon name="nfc" size={22} color={Colors.gold} strokeWidth={1.5} />
                </View>
              </View>
              <Text style={[s.tapLabel, { color: colors.text }]}>Tap to Pay</Text>
              <Text style={[s.tapSub, { color: colors.text2 }]}>Hold your card near the terminal</Text>
            </Animated.View>

            {/* Status */}
            <Animated.View style={[s.statusRow, { backgroundColor: colors.card, opacity: contentAnim }]}>
              <View style={s.statusLeft}>
                <View style={[s.statusDot, { backgroundColor: card.is_frozen ? Colors.red : Colors.green }]} />
                <Text style={[s.statusText, { color: colors.text }]}>
                  {card.is_frozen ? 'Card Frozen' : 'Card Active'}
                </Text>
              </View>
              <TouchableOpacity style={s.manageBtn} activeOpacity={0.7}>
                <Text style={s.manageBtnText}>Manage</Text>
              </TouchableOpacity>
            </Animated.View>

            {/* Info */}
            <Animated.View style={{ opacity: contentAnim, gap: 7 }}>
              {[
                { label: 'Card UID',  value: card.card_no },
                { label: 'Status',    value: card.is_frozen ? 'Frozen' : 'Active', gold: false },
                { label: 'Linked',    value: new Date(card.linked_at).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric' }) },
              ].map(r => (
                <View key={r.label} style={[s.infoRow, { backgroundColor: colors.card }]}>
                  <Text style={[s.infoLabel, { color: colors.text2 }]}>{r.label}</Text>
                  <Text style={[s.infoValue, { color: r.gold ? Colors.gold : colors.text }]}>{r.value}</Text>
                </View>
              ))}
            </Animated.View>

            {/* Actions */}
            <Animated.View style={[s.actionBtns, { opacity: contentAnim }]}>
              <TouchableOpacity
                style={[s.btnGhost, { borderColor: card.is_frozen ? Colors.green + '60' : colors.border, opacity: freezeLoading ? 0.6 : 1 }]}
                onPress={handleToggleFreeze}
                activeOpacity={0.7}
                disabled={freezeLoading}
              >
                {freezeLoading ? (
                  <ActivityIndicator size="small" color={card.is_frozen ? Colors.green : colors.text} />
                ) : (
                  <Icon name="freeze" size={16} color={card.is_frozen ? Colors.green : colors.text} />
                )}
                <Text style={[s.btnGhostText, { color: card.is_frozen ? Colors.green : colors.text }]}>
                  {card.is_frozen ? 'Unfreeze Card' : 'Freeze Card'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnGhost, { borderColor: Colors.red + '40' }]} activeOpacity={0.7}>
                <Icon name="alert" size={16} color={Colors.red} />
                <Text style={[s.btnGhostText, { color: Colors.red }]}>Report Lost Card</Text>
              </TouchableOpacity>
            </Animated.View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, letterSpacing: -0.5 },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  noCardBox: { borderRadius: 24, padding: 26, alignItems: 'center', marginTop: 18, gap: 10 },
  noCardIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  benefits: { alignSelf: 'stretch', marginTop: 8, gap: 9 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  benefitText: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  getCardBtn: { marginTop: 12, backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 14, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 8 },
  getCardText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  noCardTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18 },
  noCardSub: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  card: { height: 190, borderRadius: 22, overflow: 'hidden', marginBottom: 24, ...Shadow.gold },
  cardBg: { ...StyleSheet.absoluteFillObject, backgroundColor: '#100E00' },
  cardAccent: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: Colors.gold, opacity: 0.6 },
  cardContent: { flex: 1, padding: 20, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardNumber: { fontFamily: Fonts.lexend.semiBold, fontSize: 17, color: '#fff', letterSpacing: 3 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardHolderLabel: { fontFamily: Fonts.lexend.regular, fontSize: 10, color: 'rgba(255,255,255,0.45)', letterSpacing: 1.5, textTransform: 'uppercase' },
  cardHolderName: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: '#fff', letterSpacing: 1 },
  cardBadge: { backgroundColor: Colors.gold + '22', borderWidth: 1, borderColor: Colors.gold + '55', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  cardBadgeText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold },
  tapArea: { alignItems: 'center', marginBottom: 20, paddingVertical: 8 },
  rippleWrap: { width: 90, height: 90, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  ripple: { position: 'absolute', width: 90, height: 90, borderRadius: 45, borderWidth: 1.5, borderColor: Colors.gold },
  rippleMid: { width: 66, height: 66, borderRadius: 33 },
  rippleInner: { width: 46, height: 46, borderRadius: 23 },
  tapIconWrap: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.goldDim, alignItems: 'center', justifyContent: 'center' },
  tapLabel: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.3 },
  tapSub: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 4 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, marginBottom: 12 },
  statusLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  manageBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 9, backgroundColor: Colors.goldDim, borderWidth: 1, borderColor: Colors.gold + '40' },
  manageBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 15 },
  infoLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  infoValue: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  actionBtns: { gap: 9, marginTop: 11 },
  btnGhost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: Radius.lg, paddingVertical: 16 },
  btnGhostText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
});
