import { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';
import { bills, wallet } from '../../lib/api';
import { logger } from '../../lib/logger';

const SERVICES: { icon: IconName; name: string; sub: string }[] = [
  { icon: 'phone', name: 'Airtime',     sub: 'All networks'           },
  { icon: 'zap',   name: 'Electricity', sub: 'EKEDC, IKEDC & more'   },
  { icon: 'tv',    name: 'Cable TV',    sub: 'DSTV, GOtv, Startimes'  },
  { icon: 'globe', name: 'Mobile Data', sub: 'Data bundles'           },
];

const NETWORKS = ['MTN', 'Airtel', 'Glo', '9Mobile'];

const SERVICE_ID: Record<string, string> = {
  MTN:     'mtn-airtime',
  Airtel:  'airtel-airtime',
  Glo:     'glo-airtime',
  '9Mobile': 'etisalat-airtime',
};

const AIRTIME_FAVOURITES_KEY = 'sunpay_airtime_favourites';
const MAX_FAVOURITES = 5;

export default function ServicesScreen() {
  const { colors } = useTheme();
  const [network, setNetwork] = useState('MTN');
  const [phone, setPhone]     = useState('');
  const [amount, setAmount]   = useState('');
  const [loading, setLoading] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg]   = useState('');
  const [savedNumbers, setSavedNumbers] = useState<string[]>([]);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 7, useNativeDriver: true }),
    ]).start();

    wallet.get().then(({ data }) => {
      if (data) setBalance(data.balance);
    }).catch(() => {});

    loadSavedNumbers();
  }, []);

  async function loadSavedNumbers() {
    const raw = await AsyncStorage.getItem(AIRTIME_FAVOURITES_KEY);
    setSavedNumbers(raw ? JSON.parse(raw) : []);
  }

  async function saveNumber(num: string) {
    if (!num.trim() || savedNumbers.includes(num)) return;
    const next = [num, ...savedNumbers].slice(0, MAX_FAVOURITES);
    setSavedNumbers(next);
    await AsyncStorage.setItem(AIRTIME_FAVOURITES_KEY, JSON.stringify(next));
  }

  async function removeNumber(num: string) {
    const next = savedNumbers.filter(n => n !== num);
    setSavedNumbers(next);
    await AsyncStorage.setItem(AIRTIME_FAVOURITES_KEY, JSON.stringify(next));
  }

  const handleBuyAirtime = async () => {
    if (!phone.trim()) { setErrorMsg('Please enter a phone number.'); return; }
    const amt = parseInt(amount.replace(/[^0-9]/g, ''), 10);
    if (!amt || amt < 50) { setErrorMsg('Please enter a valid amount (minimum ₦50).'); return; }
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    logger.transaction('Airtime purchase initiated', { network, phone: phone.trim(), amount: amt });
    try {
      const result = await bills.buyAirtime(SERVICE_ID[network], phone.trim(), amt);
      if (result?.error || result?.status === 'error') {
        const msg = result?.message ?? '';
        if (msg.toLowerCase().includes('balance') || msg.toLowerCase().includes('insufficient')) {
          setErrorMsg("You don't have enough SunCoins for this.");
        } else {
          setErrorMsg('Something went wrong. Please try again.');
        }
        logger.error('Airtime purchase failed', msg);
      } else {
        const ref = result?.reference ?? result?.data?.reference ?? '';
        setSuccessMsg(`Airtime sent successfully!${ref ? ` Ref: ${ref}` : ''}`);
        logger.transaction('Airtime purchase successful', { ref });
        const pnum = phone.trim();
        setPhone('');
        setAmount('');
        const { data } = await wallet.get();
        if (data) setBalance(data.balance);

        // Prompt to save number
        if (!savedNumbers.includes(pnum) && savedNumbers.length < MAX_FAVOURITES) {
          Alert.alert(
            'Save Number?',
            `Save ${pnum} for quick access?`,
            [
              { text: 'Skip', style: 'cancel' },
              { text: 'Save', onPress: () => saveNumber(pnum) },
            ]
          );
        }
      }
    } catch (_) {
      setErrorMsg('Something went wrong. Please try again.');
    }
    setLoading(false);
  };

  const s = styles(colors);
  const balDisplay = balance !== null ? balance.toLocaleString('en-NG') : '—';

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>Services</Text>
      </View>

      <Animated.ScrollView
        style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
      >
        <View style={s.grid}>
          {SERVICES.map(sv => (
            <TouchableOpacity
              key={sv.name}
              style={[s.serviceCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              activeOpacity={0.8}
            >
              <View style={[s.serviceIconWrap, { backgroundColor: Colors.goldDim }]}>
                <Icon name={sv.icon} size={22} color={Colors.gold} />
              </View>
              <Text style={[s.serviceName, { color: colors.text }]}>{sv.name}</Text>
              <Text style={[s.serviceSub,  { color: colors.text3 }]}>{sv.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[s.sectionTitle, { color: colors.text }]}>Buy Airtime</Text>

        <View style={s.networkRow}>
          {NETWORKS.map(n => (
            <TouchableOpacity
              key={n}
              style={[
                s.networkChip,
                { backgroundColor: colors.bg3, borderColor: colors.border },
                network === n && { borderColor: Colors.gold, backgroundColor: Colors.goldDim },
              ]}
              onPress={() => setNetwork(n)}
              activeOpacity={0.7}
            >
              <Text style={[s.networkText, { color: network === n ? Colors.gold : colors.text2 }]}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Saved number chips */}
        {savedNumbers.length > 0 && (
          <View style={s.savedRow}>
            {savedNumbers.map(num => (
              <TouchableOpacity
                key={num}
                style={[s.savedChip, { backgroundColor: colors.bg3, borderColor: colors.border }]}
                onPress={() => setPhone(num)}
                onLongPress={() => {
                  Alert.alert('Remove', `Remove ${num}?`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => removeNumber(num) },
                  ]);
                }}
                activeOpacity={0.7}
              >
                <Text style={[s.savedChipText, { color: colors.text2 }]}>{num}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={s.fieldWrap}>
          <Text style={[s.label, { color: colors.text3 }]}>PHONE NUMBER</Text>
          <TextInput
            style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
            value={phone} onChangeText={setPhone}
            placeholder="080 0000 0000" placeholderTextColor={colors.text3}
            keyboardType="phone-pad"
          />
        </View>

        <View style={s.fieldWrap}>
          <Text style={[s.label, { color: colors.text3 }]}>AMOUNT</Text>
          <TextInput
            style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
            value={amount} onChangeText={setAmount}
            placeholder="₦500" placeholderTextColor={colors.text3}
            keyboardType="numeric"
          />
        </View>

        <Text style={[s.balNote, { color: colors.text3 }]}>
          Sun Balance: <Text style={{ color: Colors.gold, fontFamily: Fonts.lexend.bold }}>{balDisplay} SunCoins</Text>
        </Text>

        {errorMsg ? (
          <View style={s.msgRow}>
            <Icon name="alert" size={13} color={Colors.red} />
            <Text style={[s.msgText, { color: Colors.red }]}>{errorMsg}</Text>
          </View>
        ) : null}

        {successMsg ? (
          <View style={[s.msgRow, { backgroundColor: Colors.green + '14', borderColor: Colors.green + '40', borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10 }]}>
            <Icon name="check" size={13} color={Colors.green} />
            <Text style={[s.msgText, { color: Colors.green }]}>{successMsg}</Text>
          </View>
        ) : null}

        <TouchableOpacity style={[s.btnPrimary, { opacity: loading ? 0.7 : 1 }]} onPress={handleBuyAirtime} activeOpacity={0.85} disabled={loading}>
          {loading
            ? <ActivityIndicator color="#000" />
            : <Text style={s.btnText}>Buy Airtime</Text>
          }
        </TouchableOpacity>
      </Animated.ScrollView>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, letterSpacing: -0.5 },
  scroll: { paddingHorizontal: 20, paddingBottom: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 28 },
  serviceCard: { width: '47%', padding: 18, borderRadius: 20, borderWidth: 1 },
  serviceIconWrap: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  serviceName: { fontFamily: Fonts.lexend.extraBold, fontSize: 12.5 },
  serviceSub:  { fontFamily: Fonts.lexend.regular,   fontSize: 10.5, marginTop: 3 },
  sectionTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginBottom: 13 },
  networkRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  networkChip: { flex: 1, paddingVertical: 10, borderRadius: 11, borderWidth: 1, alignItems: 'center' },
  networkText: { fontFamily: Fonts.lexend.extraBold, fontSize: 11 },
  savedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  savedChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1 },
  savedChipText: { fontFamily: Fonts.lexend.bold, fontSize: 11 },
  fieldWrap: { marginBottom: 13 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 7 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  balNote: { fontFamily: Fonts.lexend.semiBold, fontSize: 11.5, marginBottom: 15 },
  msgRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  msgText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, flex: 1 },
  btnPrimary: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 8 },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
});
