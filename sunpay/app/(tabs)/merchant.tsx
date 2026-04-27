import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, Switch, Alert, KeyboardAvoidingView, Platform,
  Animated, Modal,
} from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { useRole } from '../../hooks/useRole';
import Icon from '../../components/Icon';
import TransactionPinModal from '../../components/TransactionPinModal';
import { merchantQR, merchant, wallet, profile, supabase } from '../../lib/api';
import { logger } from '../../lib/logger';

type SubTab = 'qrcodes' | 'create' | 'payments' | 'finance';

const NIGERIAN_BANKS: { code: string; name: string }[] = [
  { code: '044', name: 'Access Bank' },
  { code: '023', name: 'Citibank Nigeria' },
  { code: '050', name: 'EcoBank Nigeria' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '214', name: 'FCMB' },
  { code: '058', name: 'GTBank' },
  { code: '030', name: 'Heritage Bank' },
  { code: '301', name: 'Jaiz Bank' },
  { code: '082', name: 'Keystone Bank' },
  { code: '076', name: 'Polaris Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '068', name: 'Standard Chartered' },
  { code: '232', name: 'Sterling Bank' },
  { code: '032', name: 'Union Bank' },
  { code: '033', name: 'UBA' },
  { code: '215', name: 'Unity Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '120001', name: 'Kuda Bank' },
  { code: '100004', name: 'OPay' },
  { code: '999992', name: 'PalmPay' },
  { code: '50515', name: 'Moniepoint MFB' },
  { code: '565', name: 'Carbon MFB' },
];

function BarChart({ data, colors }: { data: { label: string; value: number }[]; colors: any }) {
  const maxVal = Math.max(...data.map(d => d.value), 1);
  const barW = 28, gap = 10, chartH = 80;
  const totalW = data.length * (barW + gap) - gap;
  return (
    <Svg width={totalW} height={chartH + 20}>
      {data.map((d, i) => {
        const barH = Math.max(4, (d.value / maxVal) * chartH);
        const x = i * (barW + gap);
        const y = chartH - barH;
        return (
          <React.Fragment key={d.label}>
            <Rect x={x} y={y} width={barW} height={barH} rx={6} fill={d.value > 0 ? Colors.gold : colors.border} />
            <SvgText x={x + barW / 2} y={chartH + 14} textAnchor="middle" fontSize={9} fontFamily={Fonts.lexend.bold} fill={colors.text3}>
              {d.label}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function last7DaysBuckets(payments: any[]): { label: string; value: number }[] {
  const buckets: { label: string; value: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const label = d.toLocaleDateString('en-NG', { weekday: 'short' }).slice(0, 2);
    const dateStr = d.toDateString();
    const total = payments
      .filter(tx => new Date(tx.created_at).toDateString() === dateStr)
      .reduce((sum, tx) => sum + Math.abs(tx.amount ?? 0), 0);
    buckets.push({ label, value: total });
  }
  return buckets;
}

function StarRow({ rating }: { rating: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[1, 2, 3, 4, 5].map(i => (
        <Icon key={i} name="star" size={12} color={i <= Math.round(rating) ? Colors.gold : Colors.gold + '30'} />
      ))}
      <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 11, color: Colors.gold, marginLeft: 4 }}>
        {rating.toFixed(1)}
      </Text>
    </View>
  );
}

export default function MerchantScreen() {
  const { colors } = useTheme();
  const { sunpayId, businessName } = useRole();
  const router = useRouter();

  const [tab, setTab]           = useState<SubTab>('qrcodes');
  const [qrCodes, setQrCodes]   = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);

  const [title, setTitle]           = useState('');
  const [amount, setAmount]         = useState('');
  const [creating, setCreating]     = useState(false);
  const [createError, setCreateError] = useState('');

  const [avgRating, setAvgRating]   = useState<number | null>(null);
  const [scBalance, setScBalance]   = useState(0);

  // Bank details state
  const [bankDetails, setBankDetails] = useState<{
    bank_name: string; bank_code: string; account_number: string; account_name: string;
  } | null>(null);
  const [showBankSheet, setShowBankSheet]   = useState(false);
  const [bankSheetStep, setBankSheetStep]   = useState<'list' | 'account'>('list');
  const [bankSearch, setBankSearch]         = useState('');
  const [selectedBank, setSelectedBank]     = useState<{ code: string; name: string } | null>(null);
  const [accountNum, setAccountNum]         = useState('');
  const [resolvedName, setResolvedName]     = useState('');
  const [resolving, setResolving]           = useState(false);
  const [savingBank, setSavingBank]         = useState(false);
  const [bankChangeStep, setBankChangeStep] = useState<0 | 1 | 2>(0);
  const [bankOtp, setBankOtp]               = useState('');
  const [verifyingOtp, setVerifyingOtp]     = useState(false);
  const [showBankPinModal, setShowBankPinModal] = useState(false);

  // Withdrawal state
  const [withdrawAmt, setWithdrawAmt]             = useState('');
  const [withdrawing, setWithdrawing]             = useState(false);
  const [withdrawals, setWithdrawals]             = useState<any[]>([]);
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);
  const [showWithdrawPin, setShowWithdrawPin]     = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [qrRes, payRes, bankRes, walletRes, withdrawRes] = await Promise.all([
        merchantQR.list(),
        merchantQR.payments(),
        merchant.getBankDetails(),
        wallet.get(),
        merchant.withdrawals(),
      ]);
      setQrCodes(qrRes.data ?? []);
      setPayments(payRes.data ?? []);
      setWithdrawals(withdrawRes.data ?? []);
      if (bankRes.data?.account_number) setBankDetails(bankRes.data as any);
      setScBalance(walletRes.data?.balance ?? 0);

      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: prof } = await supabase.from('profiles').select('avg_rating').eq('id', user.id).single();
        if (prof?.avg_rating) setAvgRating(prof.avg_rating);
      }
    } catch (_) {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  const totalRevenue = payments.reduce((s, tx) => s + Math.abs(tx.amount ?? 0), 0);
  const chartData = last7DaysBuckets(payments);
  const s = styles(colors);

  // ─── Create QR ────────────────────────────────────────
  async function handleCreate() {
    const num = parseFloat(amount);
    if (!title.trim()) { setCreateError('Title is required.'); return; }
    if (isNaN(num) || num < 1) { setCreateError('Enter a valid amount (min ₦1).'); return; }
    setCreateError('');
    setCreating(true);
    try {
      const { error } = await merchantQR.create(title.trim(), num);
      if (error) throw error;
      setTitle(''); setAmount('');
      await loadAll();
      setTab('qrcodes');
    } catch (e: any) {
      setCreateError(e.message ?? 'Failed to create QR code.');
    }
    setCreating(false);
  }

  async function handleToggle(id: string, current: boolean) {
    await merchantQR.toggle(id, !current);
    setQrCodes(prev => prev.map(q => q.id === id ? { ...q, is_active: !current } : q));
  }

  // ─── Bank Details ──────────────────────────────────────
  function openAddBank() {
    setBankSheetStep('list');
    setBankSearch('');
    setSelectedBank(null);
    setAccountNum('');
    setResolvedName('');
    setShowBankSheet(true);
  }

  function openChangeBank() {
    // Step 1: verify with TX PIN
    setBankChangeStep(1);
    setShowBankPinModal(true);
  }

  function onBankPinSuccess() {
    setShowBankPinModal(false);
    // Step 2: OTP verification
    setBankChangeStep(2);
    merchant.requestBankChangeOTP().catch(() => {});
  }

  async function verifyBankOtp() {
    if (bankOtp.length !== 6) return;
    setVerifyingOtp(true);
    try {
      const { data: stored } = await supabase
        .from('otp_codes')
        .select('code, expires_at')
        .eq('type', 'bank_change')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      if (!stored || stored.code !== bankOtp || new Date(stored.expires_at) < new Date()) {
        Alert.alert('Invalid OTP', 'The code you entered is incorrect or expired.');
        setVerifyingOtp(false);
        return;
      }
      setBankChangeStep(0);
      setBankOtp('');
      openAddBank();
    } catch (_) {
      Alert.alert('Invalid OTP', 'Code mismatch. Please try again.');
    }
    setVerifyingOtp(false);
  }

  async function resolveAccount() {
    if (!selectedBank || accountNum.length !== 10) return;
    setResolving(true);
    setResolvedName('');
    try {
      const result = await merchant.resolveAccount(selectedBank.code, accountNum);
      if (result?.data?.account_name) {
        setResolvedName(result.data.account_name);
      } else {
        Alert.alert('Not Found', 'Could not resolve account. Check the number and bank.');
      }
    } catch (_) {
      Alert.alert('Error', 'Failed to resolve account.');
    }
    setResolving(false);
  }

  async function saveBankDetails() {
    if (!selectedBank || !accountNum || !resolvedName) return;
    setSavingBank(true);
    try {
      const { error } = await merchant.saveBankDetails({
        bank_code: selectedBank.code,
        bank_name: selectedBank.name,
        account_number: accountNum,
        account_name: resolvedName,
      });
      if (error) throw error;
      setBankDetails({ bank_code: selectedBank.code, bank_name: selectedBank.name, account_number: accountNum, account_name: resolvedName });
      setShowBankSheet(false);
      logger.info('Bank details saved');
      Alert.alert('Saved', 'Bank details updated successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'Failed to save bank details.');
    }
    setSavingBank(false);
  }

  // ─── Withdrawal ────────────────────────────────────────
  async function handleWithdraw() {
    const amt = parseFloat(withdrawAmt);
    if (isNaN(amt) || amt < 5000) { Alert.alert('Minimum ₦5,000', 'Withdrawal minimum is 5,000 SunCoins.'); return; }
    if (amt > scBalance) { Alert.alert('Insufficient Balance', 'You do not have enough SunCoins.'); return; }
    if (!bankDetails?.account_number) {
      Alert.alert('No Bank Details', 'Please add your bank details before withdrawing.');
      setTab('finance');
      return;
    }
    // Check for pending withdrawal
    const pending = withdrawals.find(w => w.status === 'pending');
    if (pending) { Alert.alert('Pending Withdrawal', 'You already have a withdrawal in progress.'); return; }
    setShowWithdrawConfirm(true);
  }

  async function executeWithdraw() {
    setShowWithdrawConfirm(false);
    setShowWithdrawPin(true);
  }

  async function onWithdrawPinSuccess() {
    setShowWithdrawPin(false);
    const amt = parseFloat(withdrawAmt);
    setWithdrawing(true);
    logger.transaction('Merchant withdrawal initiated', { amount: amt });
    try {
      const result = await merchant.withdraw(amt);
      if (result?.error || result?.status === 'error') {
        Alert.alert('Failed', result?.message ?? 'Withdrawal failed. Please try again.');
        logger.error('Withdrawal failed', result?.message);
      } else {
        setWithdrawAmt('');
        await loadAll();
        Alert.alert('Withdrawal Initiated', 'Your withdrawal has been submitted and will be processed within 24 hours.');
        logger.transaction('Withdrawal successful', { reference: result?.reference });
      }
    } catch (_) {
      Alert.alert('Error', 'Something went wrong. Please try again.');
    }
    setWithdrawing(false);
  }

  const maskedAccount = bankDetails
    ? `${bankDetails.bank_name} •••• ${bankDetails.account_number.slice(-4)}`
    : '';

  const filteredBanks = NIGERIAN_BANKS.filter(b =>
    b.name.toLowerCase().includes(bankSearch.toLowerCase())
  );

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.title}>Merchant</Text>
          <Text style={s.subtitle}>{businessName || 'Your Business'}</Text>
          {avgRating !== null && <StarRow rating={avgRating} />}
        </View>
        <View style={[s.idBadge, { backgroundColor: colors.bg3 }]}>
          <Text style={s.idText}>{sunpayId}</Text>
        </View>
      </View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        style={{ opacity: fadeAnim }}
      >
        {/* Analytics card */}
        <View style={[s.analyticsCard, { backgroundColor: colors.card }]}>
          <View style={s.analyticsRow}>
            <View>
              <Text style={s.analyticsLabel}>Total Revenue</Text>
              <Text style={[s.analyticsValue, { color: colors.text }]}>₦{totalRevenue.toLocaleString()}</Text>
            </View>
            <View style={s.analyticsMeta}>
              <Text style={[s.analyticsSmall, { color: colors.text3 }]}>{payments.length} payments</Text>
              <Text style={[s.analyticsSmall, { color: colors.text3 }]}>{qrCodes.length} QR codes</Text>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 16 }}>
            <BarChart data={chartData} colors={colors} />
          </ScrollView>
          <Text style={[s.chartCaption, { color: colors.text3 }]}>Last 7 days</Text>
        </View>

        {/* Sub tabs */}
        <View style={[s.tabRow, { backgroundColor: colors.bg3 }]}>
          {([['qrcodes', 'QR Codes'], ['create', 'Create'], ['payments', 'Payments'], ['finance', 'Finance']] as [SubTab, string][]).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[s.tabBtn, tab === key && s.tabBtnActive]}
              onPress={() => setTab(key)}
              activeOpacity={0.8}
            >
              <Text style={[s.tabBtnText, tab === key && s.tabBtnTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* QR Codes */}
        {tab === 'qrcodes' && (
          <View style={s.section}>
            {loading ? (
              <ActivityIndicator color={Colors.gold} style={{ marginTop: 32 }} />
            ) : qrCodes.length === 0 ? (
              <View style={s.emptyState}>
                <Icon name="qr" size={40} color={colors.text3} />
                <Text style={[s.emptyTitle, { color: colors.text }]}>No QR Codes Yet</Text>
                <Text style={[s.emptyBody, { color: colors.text3 }]}>Create your first QR code to start accepting payments.</Text>
                <TouchableOpacity style={s.emptyBtn} onPress={() => setTab('create')} activeOpacity={0.8}>
                  <Text style={s.emptyBtnText}>Create QR Code</Text>
                </TouchableOpacity>
              </View>
            ) : (
              qrCodes.map(qr => (
                <TouchableOpacity
                  key={qr.id}
                  style={[s.qrItem, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => router.push({ pathname: '/merchant/qr-detail', params: { id: qr.id, title: qr.title, amount: String(qr.amount), sunpay_id: sunpayId } })}
                  activeOpacity={0.8}
                >
                  <View style={[s.qrIconWrap, { backgroundColor: Colors.goldDim }]}>
                    <Icon name="qr" size={20} color={Colors.gold} />
                  </View>
                  <View style={s.qrInfo}>
                    <Text style={[s.qrTitle, { color: colors.text }]}>{qr.title}</Text>
                    <Text style={[s.qrAmount, { color: colors.text3 }]}>₦{Number(qr.amount).toLocaleString()}</Text>
                  </View>
                  <Switch
                    value={qr.is_active}
                    onValueChange={() => handleToggle(qr.id, qr.is_active)}
                    trackColor={{ false: colors.border, true: Colors.gold + '80' }}
                    thumbColor={qr.is_active ? Colors.gold : colors.text3}
                  />
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* Create QR */}
        {tab === 'create' && (
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={s.section}>
              <Text style={[s.fieldLabel, { color: colors.text2 }]}>QR Code Title</Text>
              <TextInput
                style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={title} onChangeText={setTitle}
                placeholder="e.g. Car Wash — Standard" placeholderTextColor={colors.text3} maxLength={60}
              />
              <Text style={[s.fieldLabel, { color: colors.text2, marginTop: 16 }]}>Amount (₦)</Text>
              <TextInput
                style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                value={amount} onChangeText={setAmount}
                placeholder="0.00" placeholderTextColor={colors.text3} keyboardType="decimal-pad"
              />
              {!!createError && <Text style={s.errorText}>{createError}</Text>}
              <TouchableOpacity
                style={[s.createBtn, creating && { opacity: 0.6 }]}
                onPress={handleCreate} disabled={creating} activeOpacity={0.85}
              >
                {creating ? <ActivityIndicator color="#000" /> : <Text style={s.createBtnText}>Generate QR Code</Text>}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        )}

        {/* Payments */}
        {tab === 'payments' && (
          <View style={s.section}>
            {loading ? (
              <ActivityIndicator color={Colors.gold} style={{ marginTop: 32 }} />
            ) : payments.length === 0 ? (
              <View style={s.emptyState}>
                <Icon name="transfer" size={40} color={colors.text3} />
                <Text style={[s.emptyTitle, { color: colors.text }]}>No Payments Yet</Text>
                <Text style={[s.emptyBody, { color: colors.text3 }]}>Payments received via your QR codes will appear here.</Text>
              </View>
            ) : (
              payments.map(tx => (
                <View key={tx.id} style={[s.payItem, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={[s.payIcon, { backgroundColor: Colors.green + '18' }]}>
                    <Icon name="arrow-down" size={18} color={Colors.green} />
                  </View>
                  <View style={s.payInfo}>
                    <Text style={[s.payDesc, { color: colors.text }]}>{tx.description || 'QR Payment'}</Text>
                    <Text style={[s.payDate, { color: colors.text3 }]}>
                      {new Date(tx.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric' })}
                      {' · '}
                      {new Date(tx.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true })}
                    </Text>
                  </View>
                  <Text style={[s.payAmount, { color: Colors.green }]}>+{Math.abs(tx.amount ?? 0).toLocaleString()} SC</Text>
                </View>
              ))
            )}
          </View>
        )}

        {/* Finance: Bank Details + Withdrawals */}
        {tab === 'finance' && (
          <View style={s.section}>
            {/* Balance Card */}
            <View style={[s.balanceCard, { backgroundColor: colors.card, borderColor: Colors.gold + '30' }]}>
              <Text style={[s.balanceLabel, { color: colors.text3 }]}>AVAILABLE BALANCE</Text>
              <Text style={s.balanceValue}>{scBalance.toLocaleString()} SC</Text>
              <Text style={[s.balanceNote, { color: colors.text3 }]}>Min withdrawal: 5,000 SC</Text>
            </View>

            {/* Bank Details */}
            <Text style={[s.sectionHeader, { color: colors.text }]}>Bank Details</Text>
            {bankDetails ? (
              <View style={[s.bankCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[s.bankIconWrap, { backgroundColor: Colors.goldDim }]}>
                  <Icon name="wallet" size={18} color={Colors.gold} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.bankName, { color: colors.text }]}>{bankDetails.bank_name}</Text>
                  <Text style={[s.bankAcct, { color: colors.text3 }]}>{bankDetails.account_number}</Text>
                  <Text style={[s.bankOwner, { color: colors.text2 }]}>{bankDetails.account_name}</Text>
                </View>
                <TouchableOpacity onPress={openChangeBank} activeOpacity={0.7}>
                  <Text style={s.changeText}>Change</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={[s.addBankBtn, { borderColor: Colors.gold + '50', backgroundColor: Colors.goldDim }]} onPress={openAddBank} activeOpacity={0.85}>
                <Icon name="plus" size={18} color={Colors.gold} />
                <Text style={s.addBankText}>Add Bank Details</Text>
              </TouchableOpacity>
            )}

            {/* Withdraw Section */}
            {bankDetails && (
              <>
                <Text style={[s.sectionHeader, { color: colors.text, marginTop: 24 }]}>Withdraw Funds</Text>
                <TextInput
                  style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={withdrawAmt} onChangeText={setWithdrawAmt}
                  placeholder="Amount in SunCoins" placeholderTextColor={colors.text3} keyboardType="numeric"
                />
                <TouchableOpacity
                  style={[s.withdrawBtn, (withdrawing || !withdrawAmt) && { opacity: 0.6 }]}
                  onPress={handleWithdraw} disabled={withdrawing || !withdrawAmt} activeOpacity={0.85}
                >
                  {withdrawing ? <ActivityIndicator color="#000" /> : <Text style={s.withdrawBtnText}>Withdraw</Text>}
                </TouchableOpacity>
              </>
            )}

            {/* Withdrawal History */}
            {withdrawals.length > 0 && (
              <>
                <Text style={[s.sectionHeader, { color: colors.text, marginTop: 28 }]}>Withdrawal History</Text>
                {withdrawals.map(w => (
                  <View key={w.id} style={[s.withdrawItem, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={[s.payIcon, { backgroundColor: w.status === 'completed' ? Colors.green + '18' : Colors.gold + '18' }]}>
                      <Icon name="arrow-up" size={18} color={w.status === 'completed' ? Colors.green : Colors.gold} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.payDesc, { color: colors.text }]}>{Number(w.amount).toLocaleString()} SC</Text>
                      <Text style={[s.payDate, { color: colors.text3 }]}>
                        {new Date(w.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                    <View style={[s.statusBadge, {
                      backgroundColor: w.status === 'completed' ? Colors.green + '18'
                        : w.status === 'failed' ? Colors.red + '18' : Colors.gold + '18',
                    }]}>
                      <Text style={[s.statusText, {
                        color: w.status === 'completed' ? Colors.green
                          : w.status === 'failed' ? Colors.red : Colors.gold,
                      }]}>
                        {w.status}
                      </Text>
                    </View>
                  </View>
                ))}
              </>
            )}
          </View>
        )}
      </Animated.ScrollView>

      {/* Bank Selection Sheet */}
      <Modal visible={showBankSheet} transparent animationType="slide" onRequestClose={() => setShowBankSheet(false)}>
        <View style={s.overlay}>
          <View style={[s.sheet, { backgroundColor: colors.card }]}>
            <View style={s.sheetHandle} />

            {bankSheetStep === 'list' && (
              <>
                <Text style={[s.sheetTitle, { color: colors.text }]}>Select Bank</Text>
                <TextInput
                  style={[s.searchInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={bankSearch} onChangeText={setBankSearch}
                  placeholder="Search banks…" placeholderTextColor={colors.text3}
                  autoFocus
                />
                <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
                  {filteredBanks.map(b => (
                    <TouchableOpacity
                      key={b.code}
                      style={[s.bankOption, { borderBottomColor: colors.border }]}
                      onPress={() => { setSelectedBank(b); setBankSheetStep('account'); }}
                      activeOpacity={0.7}
                    >
                      <Text style={[s.bankOptionText, { color: colors.text }]}>{b.name}</Text>
                      <Text style={[s.bankOptionCode, { color: colors.text3 }]}>{b.code}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}

            {bankSheetStep === 'account' && selectedBank && (
              <>
                <TouchableOpacity onPress={() => setBankSheetStep('list')} style={{ marginBottom: 12 }} activeOpacity={0.7}>
                  <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold }}>← {selectedBank.name}</Text>
                </TouchableOpacity>
                <Text style={[s.sheetTitle, { color: colors.text }]}>Account Number</Text>
                <TextInput
                  style={[s.searchInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
                  value={accountNum} onChangeText={v => { setAccountNum(v); setResolvedName(''); }}
                  placeholder="10-digit account number" placeholderTextColor={colors.text3}
                  keyboardType="numeric" maxLength={10}
                />
                {resolvedName ? (
                  <View style={[s.resolvedBox, { backgroundColor: Colors.green + '14', borderColor: Colors.green + '40' }]}>
                    <Icon name="check" size={14} color={Colors.green} />
                    <Text style={[s.resolvedText, { color: Colors.green }]}>{resolvedName}</Text>
                  </View>
                ) : null}
                {!resolvedName ? (
                  <TouchableOpacity
                    style={[s.resolveBtn, { opacity: accountNum.length === 10 && !resolving ? 1 : 0.5 }]}
                    onPress={resolveAccount} disabled={accountNum.length !== 10 || resolving} activeOpacity={0.85}
                  >
                    {resolving ? <ActivityIndicator color="#000" size="small" /> : <Text style={s.resolveBtnText}>Verify Account</Text>}
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[s.resolveBtn, savingBank && { opacity: 0.6 }]}
                    onPress={saveBankDetails} disabled={savingBank} activeOpacity={0.85}
                  >
                    {savingBank ? <ActivityIndicator color="#000" size="small" /> : <Text style={s.resolveBtnText}>Save Bank Details</Text>}
                  </TouchableOpacity>
                )}
              </>
            )}

            <TouchableOpacity style={s.cancelRow} onPress={() => setShowBankSheet(false)} activeOpacity={0.7}>
              <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* OTP Verification Modal (step 2 of bank change) */}
      <Modal visible={bankChangeStep === 2} transparent animationType="slide" onRequestClose={() => setBankChangeStep(0)}>
        <View style={s.overlay}>
          <View style={[s.sheet, { backgroundColor: colors.card }]}>
            <View style={s.sheetHandle} />
            <Text style={[s.sheetTitle, { color: colors.text }]}>Verify Email OTP</Text>
            <Text style={[s.sheetBody, { color: colors.text3 }]}>
              We sent a 6-digit code to your registered email. Enter it below to confirm the bank change.
            </Text>
            <TextInput
              style={[s.searchInput, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text, letterSpacing: 8, textAlign: 'center', fontSize: 22 }]}
              value={bankOtp} onChangeText={setBankOtp}
              placeholder="- - - - - -" placeholderTextColor={colors.text3}
              keyboardType="numeric" maxLength={6}
            />
            <TouchableOpacity
              style={[s.resolveBtn, (bankOtp.length !== 6 || verifyingOtp) && { opacity: 0.5 }]}
              onPress={verifyBankOtp} disabled={bankOtp.length !== 6 || verifyingOtp} activeOpacity={0.85}
            >
              {verifyingOtp ? <ActivityIndicator color="#000" size="small" /> : <Text style={s.resolveBtnText}>Verify & Continue</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={s.cancelRow} onPress={() => setBankChangeStep(0)} activeOpacity={0.7}>
              <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Withdraw Confirmation Modal */}
      <Modal visible={showWithdrawConfirm} transparent animationType="slide" onRequestClose={() => setShowWithdrawConfirm(false)}>
        <View style={s.overlay}>
          <View style={[s.sheet, { backgroundColor: colors.card }]}>
            <View style={s.sheetHandle} />
            <Text style={[s.sheetTitle, { color: colors.text }]}>Confirm Withdrawal</Text>
            <View style={[s.confirmRow, { backgroundColor: colors.bg3, borderRadius: Radius.md }]}>
              <Text style={[s.confirmLabel, { color: colors.text3 }]}>Amount</Text>
              <Text style={[s.confirmValue, { color: colors.text }]}>{parseFloat(withdrawAmt || '0').toLocaleString()} SC</Text>
            </View>
            <View style={[s.confirmRow, { backgroundColor: colors.bg3, borderRadius: Radius.md, marginTop: 8 }]}>
              <Text style={[s.confirmLabel, { color: colors.text3 }]}>To</Text>
              <Text style={[s.confirmValue, { color: colors.text }]}>{maskedAccount}</Text>
            </View>
            <Text style={[s.sheetBody, { color: colors.text3, marginTop: 16 }]}>
              Processing time: up to 24 hours. A 1% fee applies.
            </Text>
            <TouchableOpacity style={s.resolveBtn} onPress={executeWithdraw} activeOpacity={0.85}>
              <Text style={s.resolveBtnText}>Continue to PIN</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.cancelRow} onPress={() => setShowWithdrawConfirm(false)} activeOpacity={0.7}>
              <Text style={[s.cancelText, { color: colors.text3 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* TX PIN Modals */}
      <TransactionPinModal visible={showBankPinModal} onSuccess={onBankPinSuccess} onCancel={() => setShowBankPinModal(false)} />
      <TransactionPinModal visible={showWithdrawPin} onSuccess={onWithdrawPinSuccess} onCancel={() => setShowWithdrawPin(false)} />
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, letterSpacing: -0.5 },
  subtitle: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: colors.text3, marginTop: 2, marginBottom: 4 },
  idBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full },
  idText: { fontFamily: Fonts.lexend.bold, fontSize: 11, color: Colors.gold },
  scroll: { paddingBottom: 32 },
  analyticsCard: { marginHorizontal: 20, borderRadius: Radius.xl, padding: 20, marginBottom: 20, ...Shadow.gold },
  analyticsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  analyticsLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 11, color: Colors.gold, letterSpacing: 0.4 },
  analyticsValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 26, letterSpacing: -1, marginTop: 4 },
  analyticsMeta: { alignItems: 'flex-end', gap: 4 },
  analyticsSmall: { fontFamily: Fonts.lexend.regular, fontSize: 11 },
  chartCaption: { fontFamily: Fonts.lexend.regular, fontSize: 10, marginTop: 8, letterSpacing: 0.3 },
  tabRow: { flexDirection: 'row', marginHorizontal: 20, borderRadius: Radius.lg, padding: 4, marginBottom: 20 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: Radius.md },
  tabBtnActive: { backgroundColor: Colors.gold },
  tabBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 10, color: colors.text3 },
  tabBtnTextActive: { color: '#000' },
  section: { paddingHorizontal: 20 },
  qrItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 10 },
  qrIconWrap: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  qrInfo: { flex: 1 },
  qrTitle: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  qrAmount: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 2 },
  fieldLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: 16, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 4 },
  errorText: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: Colors.red, marginBottom: 8, marginTop: 4 },
  createBtn: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center', marginTop: 24, ...Shadow.gold },
  createBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  payItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 10 },
  payIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  payInfo: { flex: 1 },
  payDesc: { fontFamily: Fonts.lexend.bold, fontSize: 12.5 },
  payDate: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 2 },
  payAmount: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  emptyState: { alignItems: 'center', paddingTop: 48, paddingBottom: 24, gap: 10 },
  emptyTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.3, marginTop: 8 },
  emptyBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', maxWidth: 240, lineHeight: 18 },
  emptyBtn: { backgroundColor: Colors.gold, paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.full, marginTop: 8 },
  emptyBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
  // Finance tab
  balanceCard: { borderRadius: Radius.xl, borderWidth: 1.5, padding: 20, marginBottom: 20, alignItems: 'center' },
  balanceLabel: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2 },
  balanceValue: { fontFamily: Fonts.lexend.extraBold, fontSize: 32, color: Colors.gold, letterSpacing: -1, marginVertical: 4 },
  balanceNote: { fontFamily: Fonts.lexend.regular, fontSize: 11 },
  sectionHeader: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, marginBottom: 12 },
  bankCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 8 },
  bankIconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bankName: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  bankAcct: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 1 },
  bankOwner: { fontFamily: Fonts.lexend.semiBold, fontSize: 11, marginTop: 1 },
  changeText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: Colors.gold },
  addBankBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16, borderRadius: Radius.lg, borderWidth: 1.5, borderStyle: 'dashed', marginBottom: 8 },
  addBankText: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: Colors.gold },
  withdrawBtn: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center', marginTop: 12 },
  withdrawBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  withdrawItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 10 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  statusText: { fontFamily: Fonts.lexend.bold, fontSize: 10, textTransform: 'capitalize' },
  // Modals
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 44 },
  sheetHandle: { width: 36, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3, marginBottom: 16 },
  sheetBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, lineHeight: 18, marginBottom: 16 },
  searchInput: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 13, fontFamily: Fonts.lexend.regular, fontSize: 14, marginBottom: 12 },
  bankOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1 },
  bankOptionText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  bankOptionCode: { fontFamily: Fonts.lexend.regular, fontSize: 11 },
  resolvedBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: Radius.md, borderWidth: 1, marginBottom: 12 },
  resolvedText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  resolveBtn: { backgroundColor: Colors.gold, paddingVertical: 15, borderRadius: Radius.full, alignItems: 'center', marginBottom: 8 },
  resolveBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  cancelRow: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  confirmRow: { padding: 14 },
  confirmLabel: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginBottom: 4 },
  confirmValue: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
});
