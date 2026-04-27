import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
  Modal, ActivityIndicator, Alert, Clipboard, ScrollView,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { useRole } from '../hooks/useRole';
import Icon from '../components/Icon';
import { profile, transfer, crypto as cryptoApi, getTodaySpend } from '../lib/api';
import TransactionPinModal, { TX_PIN_KEY } from '../components/TransactionPinModal';
import { logger } from '../lib/logger';

const TX_THRESHOLD = 5000;

const SUNPAY_DOMAIN = 'pay.sunpay.com.ng';

const CRYPTO_CURRENCIES = [
  { id: 'USDT_TRON',     label: 'USDT (Tron)',     icon: '₮' },
  { id: 'USDT_ETHEREUM', label: 'USDT (Ethereum)', icon: '₮' },
  { id: 'USDC',          label: 'USDC',            icon: '¢' },
  { id: 'BTC',           label: 'Bitcoin',          icon: '₿' },
  { id: 'ETH',           label: 'Ethereum',         icon: 'Ξ' },
];

interface ParsedQR {
  sunpayId: string;
  amount: number;
  title: string;
}

function parseQRValue(data: string): ParsedQR | null {
  // New URL format: https://pay.sunpay.com.ng/pay?merchant=...&amount=...&product=...
  if (data.includes(SUNPAY_DOMAIN)) {
    try {
      const url = new URL(data);
      const merchant = url.searchParams.get('merchant') ?? '';
      const amount   = parseFloat(url.searchParams.get('amount') ?? '0');
      const product  = decodeURIComponent(url.searchParams.get('product') ?? '');
      if (!merchant) return null;
      return { sunpayId: merchant, amount: isNaN(amount) ? 0 : amount, title: product };
    } catch { return null; }
  }

  // Legacy format: SUNPAY:{id}:{amount}:{title}
  if (data.startsWith('SUNPAY:')) {
    const parts    = data.split(':');
    const sunpayId = parts[1] ?? '';
    const amount   = parseFloat(parts[2] ?? '0');
    const title    = parts[3] ? decodeURIComponent(parts[3]) : '';
    if (!sunpayId) return null;
    return { sunpayId, amount: isNaN(amount) ? 0 : amount, title };
  }

  return null;
}

// ─── Merchant Rating Modal ─────────────────────────────
function RatingModal({
  visible,
  merchantId,
  onClose,
  colors,
}: {
  visible: boolean;
  merchantId: string;
  onClose: () => void;
  colors: any;
}) {
  const [stars, setStars]     = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!stars) { onClose(); return; }
    setSubmitting(true);
    try {
      const { merchant: merchantApi } = require('./lib/api');
      // Use global import instead
    } catch (_) {}
    // We call the api directly
    const { merchant: mApi } = require('../lib/api');
    try {
      await mApi.submitRating(merchantId, stars, comment || undefined);
    } catch (_) {}
    setSubmitting(false);
    onClose();
  }

  const r = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 44 },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.gold + '40', alignSelf: 'center', marginBottom: 20 },
    title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text, marginBottom: 6 },
    sub: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3, marginBottom: 20 },
    starsRow: { flexDirection: 'row', gap: 12, justifyContent: 'center', marginBottom: 20 },
    star: { fontSize: 36 },
    commentInput: {
      borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg,
      backgroundColor: colors.bg3, color: colors.text, fontFamily: Fonts.lexend.regular,
      fontSize: 13, paddingHorizontal: 14, paddingVertical: 12, height: 80,
      textAlignVertical: 'top', marginBottom: 20,
    },
    submitBtn: { backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 14, alignItems: 'center', ...Shadow.gold },
    submitText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
    skipBtn: { alignItems: 'center', paddingVertical: 12 },
    skipText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: colors.text3 },
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={r.overlay}>
        <View style={r.sheet}>
          <View style={r.handle} />
          <Text style={r.title}>Rate this merchant</Text>
          <Text style={r.sub}>How was your experience?</Text>
          <View style={r.starsRow}>
            {[1,2,3,4,5].map(s => (
              <TouchableOpacity key={s} onPress={() => setStars(s)} activeOpacity={0.7}>
                <Text style={r.star}>{stars >= s ? '⭐' : '☆'}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={r.submitBtn} onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}>
            {submitting
              ? <ActivityIndicator color="#000" />
              : <Text style={r.submitText}>{stars ? 'Submit Rating' : 'Skip'}</Text>
            }
          </TouchableOpacity>
          <TouchableOpacity style={r.skipBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={r.skipText}>Skip</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ─── Crypto Payment Sheet ──────────────────────────────
function CryptoPaySheet({
  visible,
  parsedQR,
  onClose,
  onSuccess,
  colors,
}: {
  visible: boolean;
  parsedQR: ParsedQR | null;
  onClose: () => void;
  onSuccess: () => void;
  colors: any;
}) {
  const [screen, setScreen] = useState<'select' | 'details'>('select');
  const [currency, setCurrency] = useState('');
  const [cryptoData, setCryptoData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(900);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!visible) {
      setScreen('select');
      setCurrency('');
      setCryptoData(null);
      setCountdown(900);
      if (countdownRef.current) clearInterval(countdownRef.current);
    }
  }, [visible]);

  async function selectCurrency(cur: string) {
    if (!parsedQR) return;
    setCurrency(cur);
    setLoading(true);
    try {
      const result = await cryptoApi.generateAddress(parsedQR.amount, parsedQR.sunpayId, cur);
      if (result?.address) {
        setCryptoData(result);
        setScreen('details');
        countdownRef.current = setInterval(() => {
          setCountdown(s => {
            if (s <= 1) {
              clearInterval(countdownRef.current!);
              onClose();
              return 0;
            }
            return s - 1;
          });
        }, 1000);

        // Subscribe for confirmation
        const sub = cryptoApi.subscribeToCryptoTx(result.reference, (tx) => {
          if (tx.status === 'confirmed') {
            sub.unsubscribe();
            onSuccess();
          }
        });
      } else {
        Alert.alert('Error', 'Failed to generate payment address. Please try again.');
      }
    } catch (_) {
      Alert.alert('Error', 'Something went wrong. Please try again.');
    }
    setLoading(false);
  }

  const mins = Math.floor(countdown / 60).toString().padStart(2, '0');
  const secs = (countdown % 60).toString().padStart(2, '0');

  const c = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40, maxHeight: '90%' },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.gold + '40', alignSelf: 'center', marginBottom: 20 },
    title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text, marginBottom: 6 },
    sub: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3, marginBottom: 20 },
    badge: { fontFamily: Fonts.lexend.bold, fontSize: 10, color: Colors.gold, textAlign: 'right', marginBottom: 16 },
    currencyBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      padding: 15, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border,
      backgroundColor: colors.bg3, marginBottom: 10,
    },
    currencyLabel: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: colors.text },
    currencyIcon: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: Colors.gold, width: 32, textAlign: 'center' },
    infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    infoLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3 },
    infoValue: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: colors.text },
    addressBox: {
      backgroundColor: colors.bg3, borderRadius: Radius.lg, padding: 14,
      borderWidth: 1, borderColor: colors.border, marginBottom: 16,
    },
    addressText: { fontFamily: Fonts.lexend.regular, fontSize: 11, color: colors.text, letterSpacing: 0.3 },
    copyBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10,
      paddingVertical: 8, paddingHorizontal: 12, borderRadius: Radius.full,
      backgroundColor: Colors.goldDim, alignSelf: 'flex-start',
    },
    copyText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold },
    countdown: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: Colors.gold, textAlign: 'center', marginBottom: 12 },
    waitingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20 },
    waitingText: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3 },
    cancelBtn: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.full, paddingVertical: 13, alignItems: 'center' },
    cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: colors.text2 },
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={c.overlay}>
        <View style={c.sheet}>
          <View style={c.handle} />
          {loading ? (
            <View style={{ alignItems: 'center', padding: 40 }}>
              <ActivityIndicator color={Colors.gold} size="large" />
              <Text style={[c.sub, { marginTop: 16, textAlign: 'center' }]}>Generating payment address…</Text>
            </View>
          ) : screen === 'select' ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={c.title}>Pay with Crypto</Text>
              <Text style={c.sub}>Select cryptocurrency to pay with</Text>
              <Text style={c.badge}>Powered by Bitnob</Text>
              {CRYPTO_CURRENCIES.map(cur => (
                <TouchableOpacity
                  key={cur.id}
                  style={c.currencyBtn}
                  onPress={() => selectCurrency(cur.id)}
                  activeOpacity={0.8}
                >
                  <Text style={c.currencyIcon}>{cur.icon}</Text>
                  <Text style={c.currencyLabel}>{cur.label}</Text>
                  <Icon name="chevron-right" size={16} color={colors.text3} />
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={c.cancelBtn} onPress={onClose} activeOpacity={0.7}>
                <Text style={c.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={c.title}>Send {CRYPTO_CURRENCIES.find(c => c.id === currency)?.label}</Text>
              <View style={c.infoRow}>
                <Text style={c.infoLabel}>Amount</Text>
                <Text style={c.infoValue}>{cryptoData?.crypto_amount} {currency}</Text>
              </View>
              <View style={c.addressBox}>
                <Text style={c.infoLabel}>Deposit Address</Text>
                <Text style={c.addressText}>{cryptoData?.address}</Text>
                <TouchableOpacity
                  style={c.copyBtn}
                  onPress={() => { Clipboard.setString(cryptoData?.address ?? ''); Alert.alert('Copied', 'Address copied to clipboard.'); }}
                  activeOpacity={0.8}
                >
                  <Icon name="copy" size={13} color={Colors.gold} />
                  <Text style={c.copyText}>Copy Address</Text>
                </TouchableOpacity>
              </View>
              <Text style={c.countdown}>{mins}:{secs}</Text>
              <View style={c.waitingRow}>
                <ActivityIndicator color={Colors.gold} size="small" />
                <Text style={c.waitingText}>Waiting for payment…</Text>
              </View>
              <TouchableOpacity style={c.cancelBtn} onPress={onClose} activeOpacity={0.7}>
                <Text style={c.cancelText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

// ─── Main QR Pay Screen ────────────────────────────────
export default function QRPayScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { sunpayId: mySunpayId, dailyLimit } = useRole();
  const [tab, setTab] = useState<'scan' | 'show'>('scan');
  const [permission, requestPermission] = useCameraPermissions();

  const [profileName, setProfileName] = useState('');
  const [myId, setMyId] = useState(mySunpayId || '');

  const [scanned, setScanned]           = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [parsedQR, setParsedQR]         = useState<ParsedQR | null>(null);
  const [paying, setPaying]             = useState(false);

  const [showPinModal, setShowPinModal] = useState(false);
  const [hasTxPin, setHasTxPin]         = useState(false);
  const [showCrypto, setShowCrypto]     = useState(false);
  const [showRating, setShowRating]     = useState(false);
  const ratingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const slideAnim = useRef(new Animated.Value(60)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const scanLine  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(scanLine, { toValue: 1, duration: 1800, useNativeDriver: true }),
        Animated.timing(scanLine, { toValue: 0, duration: 1800, useNativeDriver: true }),
      ])
    ).start();

    profile.get().then(({ data }) => {
      if (data) {
        setProfileName(data.full_name ?? '');
        setMyId(data.sunpay_id ?? mySunpayId ?? '');
      }
    }).catch(() => {});

    SecureStore.getItemAsync(TX_PIN_KEY).then(p => setHasTxPin(!!p));

    return () => { if (ratingTimeout.current) clearTimeout(ratingTimeout.current); };
  }, []);

  const userQrValue = myId
    ? `https://${SUNPAY_DOMAIN}/pay?merchant=${myId}`
    : `https://${SUNPAY_DOMAIN}/pay?merchant=unknown`;

  const scanLineY = scanLine.interpolate({ inputRange: [0, 1], outputRange: [0, 200] });

  function handleBarcode({ data }: { data: string }) {
    if (scanned) return;
    const parsed = parseQRValue(data);
    if (!parsed) return;
    setScanned(true);
    setParsedQR(parsed);
    setConfirmVisible(true);
  }

  async function handlePaySuncoins() {
    if (!parsedQR) return;
    if (!parsedQR.amount) {
      Alert.alert('No amount', 'This QR code has no fixed amount. Please contact the merchant.');
      return;
    }

    if (hasTxPin && parsedQR.amount >= TX_THRESHOLD) {
      setConfirmVisible(false);
      setShowPinModal(true);
      return;
    }

    await executePay();
  }

  async function executePay() {
    if (!parsedQR) return;
    if (dailyLimit !== null) {
      const todaySpend = await getTodaySpend();
      if (todaySpend + parsedQR.amount > dailyLimit) {
        Alert.alert('Limit Exceeded', `This would exceed your daily spending limit of ₦${dailyLimit.toLocaleString()}.`);
        setScanned(false);
        setConfirmVisible(false);
        return;
      }
    }

    setPaying(true);
    logger.transaction('QR payment initiated', { merchantId: parsedQR.sunpayId, amount: parsedQR.amount });
    try {
      const result = await transfer.send(parsedQR.sunpayId, parsedQR.amount);
      if (result?.error) throw new Error(result.error);
      logger.transaction('QR payment successful', { merchantId: parsedQR.sunpayId, amount: parsedQR.amount });
      setConfirmVisible(false);

      // Show rating after 1 second delay
      ratingTimeout.current = setTimeout(() => setShowRating(true), 1000);

      Alert.alert(
        'Payment Sent',
        `₦${parsedQR.amount.toLocaleString()} sent successfully.`,
        [{ text: 'Done', onPress: () => {} }]
      );
    } catch (e: any) {
      Alert.alert('Payment Failed', e.message ?? 'Try again.');
      setScanned(false);
    }
    setPaying(false);
  }

  const s = styles(colors);

  return (
    <Animated.View style={[s.root, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
      <View style={s.handle} />

      <View style={s.header}>
        <Text style={s.title}>QR Payment</Text>
        <TouchableOpacity style={s.closeBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Icon name="x" size={16} color={colors.text2} />
        </TouchableOpacity>
      </View>

      <View style={[s.tabRow, { backgroundColor: colors.bg3 }]}>
        {([['scan', 'Scan to Pay'], ['show', 'Show My QR']] as ['scan' | 'show', string][]).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[s.tabBtn, tab === key && s.tabBtnActive]}
            onPress={() => { setTab(key); setScanned(false); }}
            activeOpacity={0.7}
          >
            <Text style={[s.tabText, { color: tab === key ? '#000' : colors.text2 }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'scan' ? (
        <View style={s.scanPanel}>
          {!permission?.granted ? (
            <View style={s.permBox}>
              <Icon name="qr" size={40} color={colors.text3} />
              <Text style={[s.permText, { color: colors.text }]}>Camera permission required</Text>
              <TouchableOpacity style={s.permBtn} onPress={requestPermission} activeOpacity={0.8}>
                <Text style={s.permBtnText}>Allow Camera</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={s.cameraWrap}>
              <CameraView
                style={s.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcode}
              />
              <View style={s.viewfinderOverlay} pointerEvents="none">
                <View style={[s.corner, s.cornerTL]} />
                <View style={[s.corner, s.cornerTR]} />
                <View style={[s.corner, s.cornerBL]} />
                <View style={[s.corner, s.cornerBR]} />
                <Animated.View style={[s.scanLine, { transform: [{ translateY: scanLineY }] }]} />
              </View>
              {scanned && (
                <TouchableOpacity style={s.rescanBtn} onPress={() => setScanned(false)} activeOpacity={0.8}>
                  <Text style={s.rescanText}>Tap to scan again</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          <Text style={[s.scanHint, { color: colors.text2 }]}>
            Point your camera at a SunPay merchant QR code to pay instantly
          </Text>
        </View>
      ) : (
        <View style={s.showPanel}>
          <View style={s.qrCard}>
            {myId ? (
              <QRCode value={userQrValue} size={160} color="#100E00" backgroundColor="#FFFFFF" />
            ) : (
              <ActivityIndicator color={Colors.gold} />
            )}
          </View>
          <Text style={[s.qrName, { color: colors.text }]}>{profileName}</Text>
          <Text style={[s.qrId, { color: colors.text2 }]}>SUNPAY · {myId}</Text>
          <Text style={[s.qrHint, { color: colors.text2 }]}>
            Show this to a merchant or friend to receive SunCoins instantly
          </Text>
        </View>
      )}

      {/* Payment confirmation sheet */}
      <Modal
        visible={confirmVisible}
        transparent
        animationType="slide"
        onRequestClose={() => { setConfirmVisible(false); setScanned(false); }}
      >
        <View style={s.sheetOverlay}>
          <View style={[s.sheet, { backgroundColor: colors.card }]}>
            <View style={s.sheetHandle} />
            <Text style={[s.sheetTitle, { color: colors.text }]}>Confirm Payment</Text>
            {parsedQR && (
              <>
                {parsedQR.title ? (
                  <Text style={[s.sheetDesc, { color: colors.text2 }]}>{parsedQR.title}</Text>
                ) : null}
                <Text style={[s.sheetId, { color: colors.text3 }]}>To: {parsedQR.sunpayId}</Text>
                <View style={[s.sheetAmountBox, { backgroundColor: colors.bg3 }]}>
                  <Text style={s.sheetAmountLabel}>Amount</Text>
                  <Text style={s.sheetAmount}>
                    {parsedQR.amount > 0 ? `₦${parsedQR.amount.toLocaleString()}` : 'Not specified'}
                  </Text>
                </View>
              </>
            )}

            {/* Payment method buttons */}
            <View style={s.payMethodRow}>
              <TouchableOpacity
                style={[s.payBtn, paying && { opacity: 0.6 }]}
                onPress={handlePaySuncoins}
                disabled={paying || !parsedQR?.amount}
                activeOpacity={0.85}
              >
                {paying
                  ? <ActivityIndicator color="#000" />
                  : <Text style={s.payBtnText}>Pay with SunCoins</Text>
                }
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.cryptoBtn, { borderColor: colors.border }]}
                onPress={() => { setConfirmVisible(false); setShowCrypto(true); }}
                activeOpacity={0.85}
              >
                <Icon name="bitcoin" size={14} color={Colors.gold} />
                <Text style={[s.cryptoBtnText, { color: colors.text }]}>Pay with Crypto</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={s.cancelBtn}
              onPress={() => { setConfirmVisible(false); setScanned(false); }}
              activeOpacity={0.7}
            >
              <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <TransactionPinModal
        visible={showPinModal}
        onSuccess={() => { setShowPinModal(false); executePay(); }}
        onCancel={() => { setShowPinModal(false); setScanned(false); }}
      />

      <CryptoPaySheet
        visible={showCrypto}
        parsedQR={parsedQR}
        colors={colors}
        onClose={() => { setShowCrypto(false); setScanned(false); }}
        onSuccess={() => {
          setShowCrypto(false);
          ratingTimeout.current = setTimeout(() => setShowRating(true), 1000);
          Alert.alert('Payment Confirmed', 'Crypto payment received and SunCoins credited.');
        }}
      />

      <RatingModal
        visible={showRating}
        merchantId={parsedQR?.sunpayId ?? ''}
        onClose={() => { setShowRating(false); router.back(); }}
        colors={colors}
      />
    </Animated.View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text },
  closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  tabRow: { flexDirection: 'row', marginHorizontal: 20, borderRadius: Radius.full, padding: 3, marginBottom: 24 },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: Radius.full, alignItems: 'center' },
  tabBtnActive: { backgroundColor: Colors.gold },
  tabText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  scanPanel: { flex: 1, alignItems: 'center', paddingHorizontal: 20 },
  cameraWrap: { width: 260, height: 260, borderRadius: 16, overflow: 'hidden', marginBottom: 20, position: 'relative' },
  camera: { width: '100%', height: '100%' },
  viewfinderOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: Colors.gold },
  cornerTL: { top: 12, left: 12, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 },
  cornerTR: { top: 12, right: 12, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 },
  cornerBL: { bottom: 12, left: 12, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 12, right: 12, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 },
  scanLine: { position: 'absolute', left: 12, right: 12, height: 2, backgroundColor: Colors.gold, shadowColor: Colors.gold, shadowOpacity: 0.8, shadowRadius: 6, elevation: 4 },
  rescanBtn: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)', paddingVertical: 10, alignItems: 'center' },
  rescanText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: '#fff' },
  permBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  permText: { fontFamily: Fonts.lexend.bold, fontSize: 14, textAlign: 'center' },
  permBtn: { backgroundColor: Colors.gold, paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.full },
  permBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  scanHint: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 4 },
  showPanel: { flex: 1, alignItems: 'center', paddingHorizontal: 20 },
  qrCard: { width: 200, height: 200, backgroundColor: '#fff', borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 16, ...Shadow.card },
  qrName: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.3 },
  qrId: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 4, marginBottom: 10 },
  qrHint: { fontFamily: Fonts.lexend.regular, fontSize: 11, textAlign: 'center', lineHeight: 16, marginBottom: 20 },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.gold + '50', alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 20, letterSpacing: -0.3, marginBottom: 8 },
  sheetDesc: { fontFamily: Fonts.lexend.semiBold, fontSize: 14, marginBottom: 4 },
  sheetId: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginBottom: 20 },
  sheetAmountBox: { borderRadius: Radius.lg, padding: 16, alignItems: 'center', marginBottom: 24 },
  sheetAmountLabel: { fontFamily: Fonts.lexend.regular, fontSize: 11, color: Colors.gold, letterSpacing: 0.5, marginBottom: 4 },
  sheetAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 28, color: Colors.gold, letterSpacing: -0.5 },
  payMethodRow: { gap: 10, marginBottom: 4 },
  payBtn: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center', ...Shadow.gold },
  payBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  cryptoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, paddingVertical: 14, borderRadius: Radius.full },
  cryptoBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  cancelBtn: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
});
