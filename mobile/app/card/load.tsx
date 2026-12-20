import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import TransactionPinModal from '../../components/TransactionPinModal';
import { nfc, wallet, fmtCardTime, type CardInfo, type CardSettings } from '../../lib/api';
import { hapticError, hapticSuccess } from '../../lib/haptics';

type Phase = 'form' | 'loading' | 'success' | 'failed';
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;

export default function LoadCardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [settings, setSettings]   = useState<CardSettings | null>(null);
  const [card, setCard]           = useState<CardInfo | null | undefined>(undefined);
  const [ready, setReady]         = useState(false);
  const [amountText, setAmountText] = useState('');
  const [showPin, setShowPin]     = useState(false);
  const [phase, setPhase]         = useState<Phase>('form');
  const [added, setAdded]         = useState<{ seconds: number; balance: number } | null>(null);
  const [fail, setFail]           = useState<{ code: string; message: string } | null>(null);
  const submitting = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    Promise.all([
      wallet.get().then(({ data }) => data?.balance ?? null).catch(() => null),
      nfc.getSettings(),
      nfc.getCard(),
    ]).then(([bal, set, c]) => {
      if (!alive.current) return;
      setWalletBalance(bal);
      setSettings(set);
      setCard(c.error ? undefined : c.card);
      setReady(true);
    });
    return () => { alive.current = false; };
  }, []);

  const amount = parseInt(amountText.replace(/\D/g, ''), 10) || 0;
  const seconds = settings && amount > 0 ? Math.floor((amount / settings.price_per_minute_ngn) * 60) : 0;

  let problem: string | null = null;
  if (!settings) problem = 'Card pricing is unavailable right now.';
  else if (amount <= 0) problem = null;
  else if (amount < settings.min_load_ngn) problem = `The minimum is ${naira(settings.min_load_ngn)}.`;
  else if (amount > settings.max_load_ngn) problem = `The maximum is ${naira(settings.max_load_ngn)}.`;
  else if (walletBalance != null && amount > walletBalance) problem = 'Your SunPay balance is too low for this amount.';
  else if (seconds < 60) problem = 'That amount is too small to add any wash time.';
  const canSubmit = !!settings && amount > 0 && !problem && !!card && !card.is_frozen;

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPhase('loading');
    const r = await nfc.load(amount);
    submitting.current = false;
    if (!alive.current) return;
    if (r.ok) {
      hapticSuccess();
      setAdded({ seconds: r.seconds, balance: r.balance_seconds });
      setPhase('success');
    } else {
      hapticError();
      setFail({ code: r.code, message: r.message });
      setPhase('failed');
    }
  };

  const s = styles(colors);
  const header = (
    <View style={s.header}>
      <TouchableOpacity onPress={() => router.back()} style={[s.back, { backgroundColor: colors.card }]} activeOpacity={0.8}>
        <Icon name="chevron-left" size={20} color={colors.text} />
      </TouchableOpacity>
      <Text style={[s.head, { color: colors.text }]}>Load your card</Text>
      <View style={{ width: 42 }} />
    </View>
  );

  if (phase === 'loading') {
    return (
      <View style={[s.root, s.center]}>
        <ActivityIndicator size="large" color={Colors.gold} />
        <Text style={[s.resTitle, { color: colors.text, marginTop: 20 }]}>Loading your card…</Text>
        <Text style={[s.sub, { color: colors.text2, textAlign: 'center' }]}>Please don't close the app.</Text>
      </View>
    );
  }

  if (phase === 'success' && added) {
    return (
      <View style={[s.root, s.center]}>
        <View style={[s.bigIcon, { backgroundColor: Colors.green + '22' }]}><Icon name="check" size={34} color={Colors.green} /></View>
        <Text style={[s.resTitle, { color: colors.text }]}>Card loaded</Text>
        <Text style={[s.sub, { color: colors.text2, textAlign: 'center' }]}>
          {fmtCardTime(added.seconds)} added. Your card now has {fmtCardTime(added.balance)} of wash time.
        </Text>
        <TouchableOpacity style={s.btn} onPress={() => router.back()} activeOpacity={0.85}><Text style={s.btnText}>Done</Text></TouchableOpacity>
      </View>
    );
  }

  if (phase === 'failed' && fail) {
    const waiting = fail.code === 'review';
    return (
      <View style={[s.root, s.center]}>
        <View style={[s.bigIcon, { backgroundColor: (waiting ? Colors.amber : Colors.red) + '22' }]}>
          <Icon name={waiting ? 'info' : 'alert'} size={32} color={waiting ? Colors.amber : Colors.red} />
        </View>
        <Text style={[s.resTitle, { color: colors.text }]}>{waiting ? 'Still confirming' : "Couldn't load your card"}</Text>
        <Text style={[s.sub, { color: colors.text2, textAlign: 'center' }]}>{fail.message}</Text>
        {waiting ? (
          <TouchableOpacity style={s.btn} onPress={() => router.back()} activeOpacity={0.85}><Text style={s.btnText}>Done</Text></TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity style={s.btn} onPress={() => setPhase('form')} activeOpacity={0.85}><Text style={s.btnText}>Back</Text></TouchableOpacity>
            <TouchableOpacity style={s.ghost} onPress={() => router.back()} activeOpacity={0.7}><Text style={[s.ghostText, { color: colors.text2 }]}>Close</Text></TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!ready ? (
          <ActivityIndicator color={Colors.gold} style={{ marginTop: 40 }} />
        ) : card === undefined ? (
          <Text style={[s.sub, { color: colors.text2 }]}>We couldn't load your card. Go back and try again.</Text>
        ) : card === null ? (
          <Text style={[s.sub, { color: colors.text2 }]}>You don't have a SunPay Card yet. Get one first, then come back to load it.</Text>
        ) : card.is_frozen ? (
          <Text style={[s.sub, { color: colors.text2 }]}>Your card is frozen. Unfreeze it on the Card tab before loading.</Text>
        ) : (
          <>
            <View style={[s.panel, { backgroundColor: colors.card }]}>
              <View style={s.rowBetween}>
                <Text style={[s.label, { color: colors.text2 }]}>SunPay balance</Text>
                <Text style={[s.value, { color: colors.text }]}>{walletBalance == null ? '—' : naira(walletBalance)}</Text>
              </View>
              <View style={s.rowBetween}>
                <Text style={[s.label, { color: colors.text2 }]}>On your card now</Text>
                <Text style={[s.value, { color: colors.text }]}>{fmtCardTime(card.balance_seconds)}</Text>
              </View>
            </View>

            <Text style={[s.label, { color: colors.text2, marginTop: 22, marginBottom: 8 }]}>Amount to load</Text>
            <View style={[s.inputWrap, { backgroundColor: colors.card, borderColor: problem ? Colors.red + '80' : colors.border }]}>
              <Text style={[s.currency, { color: colors.text2 }]}>₦</Text>
              <TextInput
                style={[s.input, { color: colors.text }]}
                value={amountText}
                onChangeText={t => setAmountText(t.replace(/\D/g, ''))}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.text3}
                maxLength={7}
              />
            </View>
            {settings && (
              <View style={s.chips}>
                {[500, 1000, 2000, 5000].filter(v => v >= settings.min_load_ngn && v <= settings.max_load_ngn).map(v => (
                  <TouchableOpacity key={v} style={[s.chip, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => setAmountText(String(v))} activeOpacity={0.7}>
                    <Text style={[s.chipText, { color: colors.text }]}>{naira(v)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {problem ? (
              <Text style={[s.problem, { color: Colors.red }]}>{problem}</Text>
            ) : amount > 0 ? (
              <Text style={[s.preview, { color: colors.text }]}>That adds about {fmtCardTime(seconds)} of wash time.</Text>
            ) : null}

            <TouchableOpacity style={[s.btn, !canSubmit && { opacity: 0.4 }]} disabled={!canSubmit} onPress={() => setShowPin(true)} activeOpacity={0.85}>
              <Text style={s.btnText}>Load card</Text>
            </TouchableOpacity>
            <Text style={[s.note, { color: colors.text3 }]}>
              Money is taken from your SunPay balance and turned into wash time on your card. Wash time can't be converted back to naira.
            </Text>
          </>
        )}
      </ScrollView>

      <TransactionPinModal
        visible={showPin}
        onSuccess={() => { setShowPin(false); submit(); }}
        onCancel={() => setShowPin(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: 28 },
  header: { paddingTop: 58, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  head: { fontFamily: Fonts.lexend.extraBold, fontSize: 16 },
  content: { padding: 20, paddingBottom: 40 },
  panel: { borderRadius: 20, padding: 18, gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  value: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 18 },
  currency: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, marginRight: 6 },
  input: { flex: 1, fontFamily: Fonts.lexend.extraBold, fontSize: 28, paddingVertical: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 9 },
  chipText: { fontFamily: Fonts.lexend.bold, fontSize: 12 },
  preview: { fontFamily: Fonts.lexend.semiBold, fontSize: 13, marginTop: 16 },
  problem: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, marginTop: 16 },
  btn: { backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 16, paddingHorizontal: 32, alignItems: 'center', marginTop: 24, alignSelf: 'stretch' },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  ghost: { paddingVertical: 14, marginTop: 6 },
  ghostText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  note: { fontFamily: Fonts.lexend.regular, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 14 },
  sub: { fontFamily: Fonts.lexend.regular, fontSize: 14, lineHeight: 21, marginTop: 8 },
  resTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, marginTop: 14 },
  bigIcon: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
