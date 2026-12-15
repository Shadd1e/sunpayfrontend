import { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
  ScrollView, TextInput, ActivityIndicator, Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from '../components/Icon';
import { transfer, wallet, getTodaySpend } from '../lib/api';
import { useRole } from '../hooks/useRole';
import TransactionPinModal, { TX_PIN_KEY } from '../components/TransactionPinModal';
import { logger } from '../lib/logger';

type Step = 'form' | 'confirm' | 'success';

const QUICK_AMOUNTS = ['500', '1,000', '2,000', '5,000'];
const FAVOURITES_KEY = 'sunpay_favourites';
const TX_THRESHOLD   = 5000;

interface Favourite { id: string; name: string }

function friendlyTransferError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('not found') || m.includes('no user') || m.includes('invalid id')) {
    return 'No SunPay account found for that ID.';
  }
  if (m.includes('insufficient') || m.includes('balance') || m.includes('not enough')) {
    return "You don't have enough SunCredits for this.";
  }
  if (m.includes('self') || m.includes('yourself') || m.includes('same user')) {
    return 'Cannot transfer to yourself.';
  }
  return 'Something went wrong. Please try again.';
}

export default function TransferScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { dailyLimit } = useRole();

  const [step, setStep]         = useState<Step>('form');
  const [userId, setUserId]     = useState('');
  const [amount, setAmount]     = useState('');
  const [note, setNote]         = useState('');
  const [recipient, setRecipient] = useState<{ name: string; id: string } | null>(null);
  const [error, setError]       = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [sending, setSending]   = useState(false);
  const [balance, setBalance]   = useState<number | null>(null);
  const [newBalance, setNewBalance] = useState<number | null>(null);

  const [favourites, setFavourites] = useState<Favourite[]>([]);
  const [showPinModal, setShowPinModal] = useState(false);
  const [hasTxPin, setHasTxPin] = useState(false);

  const slideAnim    = useRef(new Animated.Value(60)).current;
  const fadeAnim     = useRef(new Animated.Value(0)).current;
  const successScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]).start();

    wallet.get().then(({ data }) => {
      if (data) setBalance(data.balance);
    }).catch(() => {});

    loadFavourites();

    SecureStore.getItemAsync(TX_PIN_KEY).then(p => setHasTxPin(!!p));
  }, []);

  async function loadFavourites() {
    const raw = await AsyncStorage.getItem(FAVOURITES_KEY);
    setFavourites(raw ? JSON.parse(raw) : []);
  }

  async function saveFavourite(id: string, name: string) {
    const existing = favourites.find(f => f.id === id);
    if (existing) return;
    const next = [...favourites, { id, name }].slice(-10);
    setFavourites(next);
    await AsyncStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  }

  async function removeFavourite(id: string) {
    const next = favourites.filter(f => f.id !== id);
    setFavourites(next);
    await AsyncStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  }

  const handleLookup = async () => {
    setError('');
    const clean = userId.trim().toUpperCase().replace(/^SP-?/, '');
    if (!clean) { setError('Enter a SunPay User ID'); return; }
    setLookingUp(true);
    try {
      const result = await transfer.lookupUser(clean);
      if (result?.error || !result?.name) {
        setError('No SunPay account found for that ID.');
        setRecipient(null);
      } else {
        setRecipient({ name: result.name, id: `SP-${clean}` });
      }
    } catch (_) {
      setError('No SunPay account found for that ID.');
      setRecipient(null);
    }
    setLookingUp(false);
  };

  const handleConfirm = async () => {
    if (!recipient) return;
    const num = parseInt(amount.replace(/[^0-9]/g, ''), 10);
    if (!num || num < 1) { setError('Enter a valid amount'); return; }
    if (dailyLimit !== null) {
      const todaySpend = await getTodaySpend();
      if (todaySpend + num > dailyLimit) {
        setError(`This would exceed your daily spending limit of ₦${dailyLimit.toLocaleString()}.`);
        return;
      }
    }
    setError('');

    if (hasTxPin && num >= TX_THRESHOLD) {
      setShowPinModal(true);
    } else {
      setStep('confirm');
    }
  };

  const handleSend = async () => {
    if (!recipient) return;
    const num = parseInt(amount.replace(/[^0-9]/g, ''), 10);
    setSending(true);
    logger.transaction('Transfer initiated', { recipientId: recipient.id, amount: num });
    try {
      const clean = recipient.id.replace(/^SP-?/, '');
      const result = await transfer.send({ recipient_id: clean, amount: num, note: note || undefined });
      if (result?.error || result?.status === 'error') {
        setStep('form');
        setError(friendlyTransferError(result?.message ?? ''));
        setSending(false);
        return;
      }
      if (result?.new_balance !== undefined) setNewBalance(result.new_balance);
      logger.transaction('Transfer successful', { recipientId: recipient.id, amount: num });
      setStep('success');
      Animated.spring(successScale, { toValue: 1, tension: 40, friction: 6, useNativeDriver: true }).start();

      // Prompt to save favourite - removed setTimeout, now just router.back()
      Alert.alert(
        'Save Recipient?',
        `Save ${recipient.name} to favourites for quick transfers?`,
        [
          { text: 'Skip', style: 'cancel', onPress: () => router.back() },
          { text: 'Save', onPress: async () => { await saveFavourite(recipient!.id, recipient!.name); router.back(); } },
        ]
      );
    } catch (_) {
      setStep('form');
      setError('Something went wrong. Please try again.');
    }
    setSending(false);
  };

  const s = styles(colors);
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={s.handle} />
      <View style={s.header}>
        <Text style={s.title}>Transfer SunCredits</Text>
        <TouchableOpacity style={s.closeBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Icon name="x" size={16} color={colors.text2} />
        </TouchableOpacity>
      </View>

      {/* Balance pill */}
      <View style={[s.balPill, { backgroundColor: Colors.goldDim, borderColor: Colors.gold + '40' }]}>
        <Icon name="transfer" size={14} color={Colors.gold} />
        <Text style={s.balPillText}>
          Available: <Text style={{ color: Colors.gold }}>{balDisplay} SunCredits</Text>
        </Text>
      </View>

      {/* Favourite avatars */}
      {favourites.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.favsScroll}>
          <View style={s.favsRow}>
            {favourites.map(fav => (
              <TouchableOpacity
                key={fav.id}
                style={s.favItem}
                onPress={() => { setUserId(fav.id); setRecipient(null); }}
                onLongPress={() => {
                  Alert.alert('Remove', `Remove ${fav.name} from favourites?`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => removeFavourite(fav.id) },
                  ]);
                }}
                activeOpacity={0.7}
              >
                <View style={s.favAvatar}>
                  <Text style={s.favInitial}>{fav.name[0]?.toUpperCase()}</Text>
                </View>
                <Text style={[s.favName, { color: colors.text3 }]} numberOfLines={1}>
                  {fav.name.split(' ')[0]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
        {step === 'form' && (
          <>
            <Text style={[s.label, { color: colors.text3 }]}>RECIPIENT SUNPAY ID</Text>
            <View style={s.lookupRow}>
              <TextInput
                style={[s.input, { flex: 1, backgroundColor: colors.bg3, borderColor: recipient ? Colors.green : colors.border, color: colors.text }]}
                value={userId}
                onChangeText={v => { setUserId(v); setRecipient(null); setError(''); }}
                placeholder="SP-00000000"
                placeholderTextColor={colors.text3}
                autoCapitalize="characters"
              />
              <TouchableOpacity style={[s.lookupBtn, { opacity: lookingUp ? 0.6 : 1 }]} onPress={handleLookup} activeOpacity={0.85} disabled={lookingUp}>
                {lookingUp
                  ? <ActivityIndicator size="small" color="#000" />
                  : <Icon name="user" size={16} color="#000" />
                }
              </TouchableOpacity>
            </View>

            {recipient && (
              <View style={[s.recipientCard, { backgroundColor: Colors.goldDim, borderColor: Colors.green + '60' }]}>
                <View style={s.recipientAvatar}>
                  <Text style={s.recipientInitial}>{recipient.name[0]}</Text>
                </View>
                <View>
                  <Text style={[s.recipientName, { color: colors.text }]}>{recipient.name}</Text>
                  <Text style={[s.recipientId, { color: colors.text2 }]}>{recipient.id}</Text>
                </View>
                <Icon name="check" size={16} color={Colors.green} />
              </View>
            )}

            {error ? (
              <View style={s.errorRow}>
                <Icon name="alert" size={13} color={Colors.red} />
                <Text style={s.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={[s.label, { color: colors.text3, marginTop: 20 }]}>AMOUNT (SUNCREDITS)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text, marginBottom: 10 }]}
              value={amount}
              onChangeText={setAmount}
              placeholder="e.g. 1000"
              placeholderTextColor={colors.text3}
              keyboardType="numeric"
            />

            <View style={s.quickRow}>
              {QUICK_AMOUNTS.map(a => (
                <TouchableOpacity
                  key={a}
                  style={[s.quickChip, { backgroundColor: colors.bg3, borderColor: amount === a ? Colors.gold : colors.border }]}
                  onPress={() => setAmount(a)}
                  activeOpacity={0.7}
                >
                  <Text style={[s.quickChipText, { color: amount === a ? Colors.gold : colors.text2 }]}>{a}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[s.label, { color: colors.text3, marginTop: 20 }]}>NOTE (OPTIONAL)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text, height: 72, textAlignVertical: 'top' }]}
              value={note}
              onChangeText={setNote}
              placeholder="What's this for?"
              placeholderTextColor={colors.text3}
              multiline
            />

            <TouchableOpacity
              style={[s.btnPrimary, { opacity: recipient && amount ? 1 : 0.5 }]}
              onPress={handleConfirm}
              activeOpacity={0.85}
              disabled={!recipient || !amount}
            >
              <Text style={s.btnText}>Review Transfer</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'confirm' && recipient && (
          <>
            <View style={[s.confirmCard, { backgroundColor: colors.card }]}>
              <Text style={[s.confirmLabel, { color: colors.text3 }]}>SENDING TO</Text>
              <View style={s.confirmRecipient}>
                <View style={s.recipientAvatar}>
                  <Text style={s.recipientInitial}>{recipient.name[0]}</Text>
                </View>
                <View>
                  <Text style={[s.recipientName, { color: colors.text }]}>{recipient.name}</Text>
                  <Text style={[s.recipientId, { color: colors.text2 }]}>{recipient.id}</Text>
                </View>
              </View>
              <View style={s.confirmDivider} />
              <Text style={[s.confirmLabel, { color: colors.text3 }]}>AMOUNT</Text>
              <Text style={s.confirmAmount}>{amount} <Text style={{ fontSize: 16, color: colors.text2 }}>SunCredits</Text></Text>
              {note ? (
                <>
                  <View style={s.confirmDivider} />
                  <Text style={[s.confirmLabel, { color: colors.text3 }]}>NOTE</Text>
                  <Text style={[s.confirmNote, { color: colors.text }]}>{note}</Text>
                </>
              ) : null}
            </View>

            <View style={[s.warningBox, { backgroundColor: colors.bg3 }]}>
              <Icon name="alert" size={14} color={colors.text3} />
              <Text style={[s.warningText, { color: colors.text3 }]}>
                SunCredits are utility gift vouchers for vehicle washing and detailing services and cannot be converted to Naira or withdrawn to a bank account. Transfers are instant, free, and cannot be reversed — confirm the recipient before sending.
              </Text>
            </View>

            <TouchableOpacity style={[s.btnPrimary, { opacity: sending ? 0.7 : 1 }]} onPress={handleSend} activeOpacity={0.85} disabled={sending}>
              {sending
                ? <ActivityIndicator color="#000" />
                : <Text style={s.btnText}>Send {amount} SunCredits</Text>
              }
            </TouchableOpacity>

            <TouchableOpacity style={s.btnBack} onPress={() => setStep('form')} activeOpacity={0.7}>
              <Text style={[s.btnBackText, { color: colors.text2 }]}>Go back</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {step === 'success' && (
        <View style={s.successOverlay}>
          <Animated.View style={[s.successBox, { backgroundColor: colors.card, transform: [{ scale: successScale }] }]}>
            <View style={s.successIcon}>
              <Icon name="check" size={32} color={Colors.green} strokeWidth={2.5} />
            </View>
            <Text style={[s.successTitle, { color: colors.text }]}>Sent!</Text>
            <Text style={[s.successSub, { color: colors.text2 }]}>
              {amount} SunCredits sent to {recipient?.name}
            </Text>
            {newBalance !== null && (
              <Text style={[s.successBalance, { color: colors.text3 }]}>
                New balance: <Text style={{ color: Colors.gold }}>₦{newBalance.toLocaleString('en-NG')}</Text>
              </Text>
            )}
            <TouchableOpacity
              style={[s.btnPrimary, { marginTop: 24, paddingHorizontal: 32, width: '100%' }]}
              onPress={() => router.back()}
              activeOpacity={0.85}
            >
              <Text style={s.btnText}>Done</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      )}

      <TransactionPinModal
        visible={showPinModal}
        onSuccess={() => { setShowPinModal(false); setStep('confirm'); }}
        onCancel={() => setShowPinModal(false)}
      />
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 8 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text },
  closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  balPill: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', marginHorizontal: 22, marginBottom: 12, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full, borderWidth: 1 },
  balPillText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: colors.text2 },
  favsScroll: { maxHeight: 88, marginBottom: 4 },
  favsRow: { flexDirection: 'row', paddingHorizontal: 22, gap: 16, paddingVertical: 4 },
  favItem: { alignItems: 'center', gap: 5, width: 52 },
  favAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  favInitial: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: '#000' },
  favName: { fontFamily: Fonts.lexend.bold, fontSize: 11, textAlign: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  lookupRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  lookupBtn: { width: 52, backgroundColor: Colors.gold, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', ...Shadow.gold },
  recipientCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 4 },
  recipientAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  recipientInitial: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, color: '#000' },
  recipientName: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  recipientId: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 2 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  errorText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, color: Colors.red },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickChip: { flex: 1, paddingVertical: 10, borderRadius: 11, borderWidth: 1, alignItems: 'center' },
  quickChipText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  btnPrimary: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', marginTop: 24, ...Shadow.gold },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
  btnBack: { alignItems: 'center', paddingVertical: 14 },
  btnBackText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  confirmCard: { borderRadius: 18, padding: 20, marginBottom: 14 },
  confirmLabel: { fontFamily: Fonts.lexend.bold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8 },
  confirmRecipient: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  confirmDivider: { height: 1, backgroundColor: colors.border, marginVertical: 16 },
  confirmAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: Colors.gold, letterSpacing: -1 },
  confirmNote: { fontFamily: Fonts.lexend.regular, fontSize: 13 },
  warningBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 13, marginBottom: 4 },
  warningText: { fontFamily: Fonts.lexend.regular, fontSize: 12, flex: 1, lineHeight: 17 },
  successOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  successBox: { borderRadius: 24, padding: 40, alignItems: 'center', width: '75%' },
  successIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.green + '18', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  successTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, marginBottom: 8 },
  successSub: { fontFamily: Fonts.lexend.regular, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  successBalance: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 8 },
});