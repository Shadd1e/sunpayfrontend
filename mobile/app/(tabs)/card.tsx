import { useRef, useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton, { SkeletonRow } from '../../components/Skeleton';
import SunPayLogo from '../../components/SunPayLogo';
import TransactionPinModal from '../../components/TransactionPinModal';
import { nfc, fmtCardTime, type CardInfo } from '../../lib/api';

const REFRESH_MS = 60_000;   // while this tab is on screen

export default function CardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [card, setCard]             = useState<CardInfo | null | undefined>(undefined);   // undefined = loading
  const [loadError, setLoadError]   = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy]             = useState(false);      // freeze / unfreeze running
  const [showPin, setShowPin]       = useState(false);
  const alive = useRef(true);
  const busyRef = useRef(false);

  const cardAnim    = useRef(new Animated.Value(0)).current;
  const cardSlide   = useRef(new Animated.Value(30)).current;
  const ripple1     = useRef(new Animated.Value(0.5)).current;
  const ripple2     = useRef(new Animated.Value(0.3)).current;
  const ripple3     = useRef(new Animated.Value(0.1)).current;
  const contentAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    alive.current = true;
    Animated.sequence([
      Animated.parallel([
        Animated.timing(cardAnim,  { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(cardSlide, { toValue: 0, tension: 35, friction: 7, useNativeDriver: true }),
      ]),
      Animated.timing(contentAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();

    const loop = Animated.loop(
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
    );
    loop.start();
    return () => { alive.current = false; loop.stop(); };
  }, []);

  // Loads the card, then asks the card service for the live balance.
  const loadCard = useCallback(async () => {
    const res = await nfc.getCard();
    if (!alive.current) return;
    if (res.error) { setLoadError(true); return; }
    setLoadError(false);
    setCard(res.card);
    if (!res.card) return;
    const b = await nfc.refreshBalance();
    if (!alive.current || !b.ok) return;
    setCard(prev => prev ? {
      ...prev,
      balance_seconds: b.balance_seconds,
      held_seconds: b.held_seconds,
      is_frozen: b.is_frozen,
      balance_checked_at: b.checked_at ?? prev.balance_checked_at,
    } : prev);
  }, []);

  // Reload whenever the tab comes into view, then keep it fresh while it stays open.
  useFocusEffect(useCallback(() => {
    loadCard();
    const t = setInterval(loadCard, REFRESH_MS);
    return () => clearInterval(t);
  }, [loadCard]));

  const onRefresh = async () => {
    setRefreshing(true);
    await loadCard();
    if (alive.current) setRefreshing(false);
  };

  // Returns true when the card ended up in the requested state.
  const runFreeze = async (freeze: boolean): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    const r = await nfc.setFrozen(freeze);
    busyRef.current = false;
    if (!alive.current) return false;
    setBusy(false);
    if (!r.ok) {
      Alert.alert(freeze ? "Couldn't freeze your card" : "Couldn't unfreeze your card", r.message);
      return false;
    }
    setCard(prev => prev ? { ...prev, is_frozen: r.is_frozen, held_seconds: r.held_seconds, balance_seconds: r.balance_seconds } : prev);
    return true;
  };

  const handleToggleFreeze = () => {
    if (!card || busy) return;
    if (card.is_frozen) { setShowPin(true); return; }        // unfreezing needs your PIN
    Alert.alert(
      'Freeze your card?',
      "Your remaining wash time is held safely and the card won't work at the wash until you unfreeze it.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Freeze', style: 'destructive', onPress: () => { runFreeze(true); } },
      ],
    );
  };

  const handleReportLost = () => {
    if (!card || busy) return;
    Alert.alert(
      'Report lost card?',
      "We'll freeze your card now so nobody can use your wash time. Then contact support to get a replacement.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Freeze and continue',
          style: 'destructive',
          onPress: async () => {
            if (!card.is_frozen && !(await runFreeze(true))) return;
            router.push('/profile/support');
          },
        },
      ],
    );
  };

  const last4 = card?.card_no ? card.card_no.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() : '????';
  const checkedAt = card?.balance_checked_at
    ? new Date(card.balance_checked_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true })
    : '—';
  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>My SunPay Card</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />}
      >
        {card === undefined && loadError ? (
          <View style={[s.noCardBox, { backgroundColor: colors.card }]}>
            <View style={s.noCardIcon}><Icon name="alert" size={30} color="#000" /></View>
            <Text style={[s.noCardTitle, { color: colors.text }]}>Couldn't load your card</Text>
            <Text style={[s.noCardSub, { color: colors.text2 }]}>Check your connection and try again.</Text>
            <TouchableOpacity style={s.getCardBtn} onPress={loadCard} activeOpacity={0.85}>
              <Text style={s.getCardText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : card === undefined ? (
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
            <Text style={[s.noCardSub, { color: colors.text2 }]}>Get a free physical card, load wash time from your SunPay balance, and tap to pay at Sun Autowash.</Text>
            <View style={s.benefits}>
              {['Free physical card', 'Load it from your SunPay balance', 'Freeze it instantly if you lose it'].map(item => (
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
                <View style={[s.cardAccent, card.is_frozen && { backgroundColor: Colors.red }]} />
              </View>
              <View style={s.cardContent}>
                <View style={s.cardTop}>
                  <SunPayLogo variant="dark" width={40} height={40} />
                  <Icon name="nfc" size={24} color={Colors.gold} strokeWidth={1.5} />
                </View>
                <Text style={s.cardNumber}>•••• •••• •••• {last4}</Text>
                <View style={s.cardBottom}>
                  <View>
                    <Text style={s.cardHolderLabel}>WASH TIME LEFT</Text>
                    <Text style={s.cardHolderName}>{card.is_frozen ? 'Frozen' : fmtCardTime(card.balance_seconds)}</Text>
                  </View>
                  <View style={s.cardBadge}>
                    <Text style={s.cardBadgeText}>SunPay</Text>
                  </View>
                </View>
              </View>
            </Animated.View>

            {/* Load card */}
            <Animated.View style={{ opacity: contentAnim, marginBottom: 18 }}>
              <TouchableOpacity
                style={[s.getCardBtn, { alignSelf: 'stretch', justifyContent: 'center', marginTop: 0 }, card.is_frozen && { opacity: 0.45 }]}
                onPress={() => router.push('/card/load')}
                disabled={card.is_frozen}
                activeOpacity={0.85}
              >
                <Text style={s.getCardText}>Load card from my balance</Text><Icon name="chevron-right" size={16} color="#000" />
              </TouchableOpacity>
              {card.is_frozen && (
                <Text style={[s.tapSub, { color: colors.text2, textAlign: 'center', marginTop: 8 }]}>Unfreeze your card to load it.</Text>
              )}
            </Animated.View>

            {/* Tap to Pay */}
            <Animated.View style={[s.tapArea, { opacity: contentAnim }]}>
              {card.is_frozen ? (
                <>
                  <View style={[s.tapIconWrap, { backgroundColor: Colors.red + '22', marginBottom: 14 }]}>
                    <Icon name="freeze" size={22} color={Colors.red} strokeWidth={1.5} />
                  </View>
                  <Text style={[s.tapLabel, { color: colors.text }]}>Card frozen</Text>
                  <Text style={[s.tapSub, { color: colors.text2, textAlign: 'center' }]}>
                    {card.held_seconds > 0 ? `${fmtCardTime(card.held_seconds)} is held safely. ` : ''}Unfreeze to use it at the wash.
                  </Text>
                </>
              ) : (
                <>
                  <View style={s.rippleWrap}>
                    <Animated.View style={[s.ripple,           { opacity: ripple3 }]} />
                    <Animated.View style={[s.ripple, s.rippleMid,   { opacity: ripple2 }]} />
                    <Animated.View style={[s.ripple, s.rippleInner, { opacity: ripple1 }]} />
                    <View style={s.tapIconWrap}>
                      <Icon name="nfc" size={22} color={Colors.gold} strokeWidth={1.5} />
                    </View>
                  </View>
                  <Text style={[s.tapLabel, { color: colors.text }]}>Tap your card at the wash</Text>
                  <Text style={[s.tapSub, { color: colors.text2 }]}>Hold your card near the terminal</Text>
                </>
              )}
            </Animated.View>

            {/* Status */}
            <Animated.View style={[s.statusRow, { backgroundColor: colors.card, opacity: contentAnim }]}>
              <View style={s.statusLeft}>
                <View style={[s.statusDot, { backgroundColor: card.is_frozen ? Colors.red : Colors.green }]} />
                <Text style={[s.statusText, { color: colors.text }]}>
                  {card.is_frozen ? 'Card Frozen' : 'Card Active'}
                </Text>
              </View>
            </Animated.View>

            {/* Info */}
            <Animated.View style={{ opacity: contentAnim, gap: 7 }}>
              {[
                { label: 'Card',        value: `••••${last4}` },
                { label: 'Wash time',   value: fmtCardTime(card.is_frozen ? card.held_seconds : card.balance_seconds) + (card.is_frozen ? ' (held)' : '') },
                { label: 'Last checked', value: checkedAt },
                { label: 'Linked',      value: new Date(card.linked_at).toLocaleDateString('en-NG', { year: 'numeric', month: 'short', day: 'numeric' }) },
              ].map(r => (
                <View key={r.label} style={[s.infoRow, { backgroundColor: colors.card }]}>
                  <Text style={[s.infoLabel, { color: colors.text2 }]}>{r.label}</Text>
                  <Text style={[s.infoValue, { color: colors.text }]}>{r.value}</Text>
                </View>
              ))}
              <Text style={[s.tapSub, { color: colors.text3, textAlign: 'center', marginTop: 6 }]}>
                Wash time updates about once a minute. Washes appear in History as estimates.
              </Text>
            </Animated.View>

            {/* Actions */}
            <Animated.View style={[s.actionBtns, { opacity: contentAnim }]}>
              <TouchableOpacity
                style={[s.btnGhost, { borderColor: card.is_frozen ? Colors.green + '60' : colors.border, opacity: busy ? 0.6 : 1 }]}
                onPress={handleToggleFreeze}
                activeOpacity={0.7}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={card.is_frozen ? Colors.green : colors.text} />
                ) : (
                  <Icon name="freeze" size={16} color={card.is_frozen ? Colors.green : colors.text} />
                )}
                <Text style={[s.btnGhostText, { color: card.is_frozen ? Colors.green : colors.text }]}>
                  {card.is_frozen ? 'Unfreeze Card' : 'Freeze Card'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btnGhost, { borderColor: Colors.red + '40', opacity: busy ? 0.6 : 1 }]}
                onPress={handleReportLost}
                activeOpacity={0.7}
                disabled={busy}
              >
                <Icon name="alert" size={16} color={Colors.red} />
                <Text style={[s.btnGhostText, { color: Colors.red }]}>Report Lost Card</Text>
              </TouchableOpacity>
            </Animated.View>
          </>
        )}
      </ScrollView>

      <TransactionPinModal
        visible={showPin}
        onSuccess={() => { setShowPin(false); runFreeze(false); }}
        onCancel={() => setShowPin(false)}
      />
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
  card: { height: 190, borderRadius: 22, overflow: 'hidden', marginBottom: 18, ...Shadow.gold },
  cardBg: { ...StyleSheet.absoluteFill, backgroundColor: '#100E00' },
  cardAccent: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: Colors.gold, opacity: 0.6 },
  cardContent: { flex: 1, padding: 20, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardNumber: { fontFamily: Fonts.lexend.semiBold, fontSize: 17, color: '#fff', letterSpacing: 3 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardHolderLabel: { fontFamily: Fonts.lexend.regular, fontSize: 10, color: 'rgba(255,255,255,0.45)', letterSpacing: 1.5, textTransform: 'uppercase' },
  cardHolderName: { fontFamily: Fonts.lexend.bold, fontSize: 15, color: '#fff', letterSpacing: 0.5 },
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
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 15 },
  infoLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  infoValue: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  actionBtns: { gap: 9, marginTop: 11 },
  btnGhost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: Radius.lg, paddingVertical: 16 },
  btnGhostText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
});
