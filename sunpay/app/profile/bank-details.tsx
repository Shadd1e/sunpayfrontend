// app/profile/bank-details.tsx
// Lets a user save their bank account details on file for administrative purposes.
// Flow:
//   1. Select bank from list
//   2. Enter 10-digit account number → auto-resolve name via Flutterwave
//   3. Enter password to confirm identity
//   4. Save to profiles table
//
// Bank list is the standard Nigerian bank list. No BVN required at this stage.

import { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Modal, FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import Skeleton from '../../components/Skeleton';
import { profile, bank, supabase } from '../../lib/api';

// ─── Nigerian banks (CBN-licensed) ───────────────────────────────────────────
const NIGERIAN_BANKS = [
  { code: '044', name: 'Access Bank' },
  { code: '063', name: 'Access Bank (Diamond)' },
  { code: '035A', name: 'ALAT by Wema' },
  { code: '401', name: 'ASO Savings & Loans' },
  { code: '023', name: 'CitiBank Nigeria' },
  { code: '050', name: 'Ecobank Nigeria' },
  { code: '562', name: 'Ekondo MFB' },
  { code: '084', name: 'Enterprise Bank' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '214', name: 'First City Monument Bank (FCMB)' },
  { code: '413', name: 'Guaranty Trust Bank (GTBank)' },
  { code: '030', name: 'Heritage Bank' },
  { code: '301', name: 'Jaiz Bank' },
  { code: '082', name: 'Keystone Bank' },
  { code: '50211', name: 'Kuda MFB' },
  { code: '323', name: 'Mint MFB (Mintyn)' },
  { code: '014', name: 'MainStreet Bank' },
  { code: '526', name: 'Moniepoint MFB' },
  { code: '076', name: 'Polaris Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '125', name: 'Rubies MFB' },
  { code: '8888', name: 'Sparkle MFB' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '068', name: 'Standard Chartered Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '100', name: 'Suntrust Bank' },
  { code: '302', name: 'TAJ Bank' },
  { code: '102', name: 'Titan Trust Bank' },
  { code: '032', name: 'Union Bank of Nigeria' },
  { code: '033', name: 'United Bank for Africa (UBA)' },
  { code: '215', name: 'Unity Bank' },
  { code: '566', name: 'VFD MFB' },
  { code: '035', name: 'Wema Bank' },
  { code: '057', name: 'Zenith Bank' },
].sort((a, b) => a.name.localeCompare(b.name));

export default function BankDetailsScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [selectedBank, setSelectedBank] = useState<{ code: string; name: string } | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName]     = useState('');
  const [resolving, setResolving]         = useState(false);
  const [resolveError, setResolveError]   = useState('');

  const [password, setPassword]     = useState('');
  const [showPass, setShowPass]     = useState(false);
  const [saving, setSaving]         = useState(false);
  const [saveError, setSaveError]   = useState('');
  const [success, setSuccess]       = useState(false);

  const [bankModal, setBankModal]   = useState(false);
  const [bankSearch, setBankSearch] = useState('');

  // Load existing saved details on mount
  const [loadingExisting, setLoadingExisting] = useState(true);
  useEffect(() => {
    profile.getBankDetails().then(({ data }) => {
      if (data?.account_number) {
        setAccountNumber(data.account_number);
        setAccountName(data.account_name ?? '');
        const found = NIGERIAN_BANKS.find(b => b.code === data.bank_code);
        if (found) setSelectedBank(found);
      }
      setLoadingExisting(false);
    }).catch(() => setLoadingExisting(false));
  }, []);

  // Auto-resolve when account number reaches 10 digits and a bank is selected
  const resolveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (accountNumber.length !== 10 || !selectedBank) {
      setAccountName('');
      setResolveError('');
      return;
    }
    setResolving(true);
    setAccountName('');
    setResolveError('');
    if (resolveTimer.current) clearTimeout(resolveTimer.current);
    resolveTimer.current = setTimeout(async () => {
      try {
        const res = await bank.resolveAccount(accountNumber, selectedBank.code);
        if (res?.data?.account_name) {
          setAccountName(res.data.account_name);
          setResolveError('');
        } else {
          setResolveError(res?.error ?? 'Account not found. Check the number and bank.');
        }
      } catch {
        setResolveError('Could not verify account. Please try again.');
      } finally {
        setResolving(false);
      }
    }, 600);
  }, [accountNumber, selectedBank]);

  const canSave = !!selectedBank && accountNumber.length === 10 && !!accountName && !!password;

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      // Verify password before saving
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) throw new Error('Could not identify your account.');

      const { error: authErr } = await supabase.auth.signInWithPassword({
        email:    user.email,
        password,
      });
      if (authErr) {
        setSaveError('Incorrect password. Please try again.');
        setSaving(false);
        return;
      }

      // Save bank details to profiles
      const { error: saveErr } = await profile.saveBankDetails({
        bank_code:      selectedBank!.code,
        account_number: accountNumber,
        account_name:   accountName,
        bank_name:      selectedBank!.name,
      });
      if (saveErr) throw saveErr;

      setSuccess(true);
      setTimeout(() => router.back(), 1400);
    } catch (e: any) {
      setSaveError(e?.message ?? 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const filteredBanks = NIGERIAN_BANKS.filter(b =>
    b.name.toLowerCase().includes(bankSearch.toLowerCase())
  );

  const s = styles(colors);

  if (loadingExisting) {
    return (
      <View style={s.root}>
        <View style={s.header}>
          <View style={s.backBtn} />
          <Text style={s.title}>Bank Details</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 14 }}>
          <Skeleton width="100%" height={56} radius={Radius.lg} />
          <Skeleton width="100%" height={56} radius={Radius.md} />
          <Skeleton width="100%" height={56} radius={Radius.md} />
        </View>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as any)}
          activeOpacity={0.7}
        >
          <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>
        <Text style={s.title}>Bank Details</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[s.infoBox, { backgroundColor: Colors.goldDim, borderColor: Colors.gold + '40' }]}>
          <Icon name="info" size={15} color={Colors.gold} />
          <Text style={s.infoText}>
            Your bank details are kept on file for service-related administrative purposes and are verified with your bank before saving.
          </Text>
        </View>

        {/* Bank selector */}
        <Text style={[s.label, { color: colors.text3 }]}>BANK</Text>
        <TouchableOpacity
          style={[s.selector, { backgroundColor: colors.bg3, borderColor: selectedBank ? Colors.gold : colors.border }]}
          onPress={() => setBankModal(true)}
          activeOpacity={0.8}
        >
          <Text style={[s.selectorText, { color: selectedBank ? colors.text : colors.text3 }]}>
            {selectedBank ? selectedBank.name : 'Select your bank'}
          </Text>
          <Icon name="chevron-down" size={16} color={colors.text3} />
        </TouchableOpacity>

        {/* Account number */}
        <Text style={[s.label, { color: colors.text3, marginTop: 16 }]}>ACCOUNT NUMBER</Text>
        <TextInput
          style={[s.input, {
            backgroundColor: colors.bg3,
            borderColor: accountNumber.length === 10 && !resolveError ? Colors.gold : colors.border,
            color: colors.text,
          }]}
          value={accountNumber}
          onChangeText={v => setAccountNumber(v.replace(/[^0-9]/g, '').slice(0, 10))}
          placeholder="10-digit account number"
          placeholderTextColor={colors.text3}
          keyboardType="number-pad"
          maxLength={10}
        />

        {/* Resolved account name */}
        {resolving && (
          <View style={s.resolveRow}>
            <ActivityIndicator size="small" color={Colors.gold} />
            <Text style={[s.resolveText, { color: colors.text3 }]}>Verifying account…</Text>
          </View>
        )}
        {!resolving && accountName ? (
          <View style={s.resolveRow}>
            <Icon name="check" size={14} color={Colors.green} />
            <Text style={[s.resolveText, { color: Colors.green }]}>{accountName}</Text>
          </View>
        ) : null}
        {!resolving && resolveError ? (
          <View style={s.resolveRow}>
            <Icon name="alert" size={14} color={Colors.red} />
            <Text style={[s.resolveText, { color: Colors.red }]}>{resolveError}</Text>
          </View>
        ) : null}

        {/* Password confirmation */}
        {accountName ? (
          <>
            <Text style={[s.label, { color: colors.text3, marginTop: 20 }]}>CONFIRM WITH PASSWORD</Text>
            <View style={[s.inputRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <TextInput
                style={[s.inputInner, { color: colors.text }]}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
                placeholder="Enter your password"
                placeholderTextColor={colors.text3}
              />
              <TouchableOpacity onPress={() => setShowPass(p => !p)} activeOpacity={0.7} style={s.eyeBtn}>
                <Icon name={showPass ? 'eye-off' : 'eye'} size={16} color={colors.text3} />
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        {saveError ? (
          <View style={[s.resolveRow, { marginTop: 10 }]}>
            <Icon name="alert" size={13} color={Colors.red} />
            <Text style={[s.resolveText, { color: Colors.red }]}>{saveError}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[s.btn, { opacity: canSave && !saving ? 1 : 0.45, marginTop: 28 }]}
          onPress={handleSave}
          activeOpacity={0.85}
          disabled={!canSave || saving}
        >
          {saving
            ? <ActivityIndicator color="#000" />
            : <Text style={s.btnText}>{success ? '✓ Saved' : 'Save Bank Details'}</Text>
          }
        </TouchableOpacity>
      </ScrollView>

      {/* Bank picker modal */}
      <Modal visible={bankModal} transparent animationType="slide" onRequestClose={() => setBankModal(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.bankSheet, { backgroundColor: colors.card }]}>
            <View style={s.bankSheetHeader}>
              <Text style={[s.bankSheetTitle, { color: colors.text }]}>Select Bank</Text>
              <TouchableOpacity onPress={() => setBankModal(false)} activeOpacity={0.7}>
                <Icon name="x" size={18} color={colors.text2} />
              </TouchableOpacity>
            </View>

            <View style={[s.searchRow, { backgroundColor: colors.bg3, borderColor: colors.border }]}>
              <Icon name="search" size={15} color={colors.text3} />
              <TextInput
                style={[s.searchInput, { color: colors.text }]}
                value={bankSearch}
                onChangeText={setBankSearch}
                placeholder="Search banks…"
                placeholderTextColor={colors.text3}
                autoFocus
              />
            </View>

            <FlatList
              data={filteredBanks}
              keyExtractor={item => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    s.bankRow,
                    { borderBottomColor: colors.border },
                    selectedBank?.code === item.code && { backgroundColor: Colors.goldDim },
                  ]}
                  onPress={() => {
                    setSelectedBank(item);
                    setAccountName('');
                    setResolveError('');
                    setBankModal(false);
                    setBankSearch('');
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[s.bankRowText, { color: colors.text }]}>{item.name}</Text>
                  {selectedBank?.code === item.code && (
                    <Icon name="check" size={15} color={Colors.gold} />
                  )}
                </TouchableOpacity>
              )}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 380 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.bg3, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 17, color: colors.text },
  scroll: { paddingHorizontal: 20, paddingBottom: 48 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 13, borderWidth: 1, marginBottom: 22 },
  infoText: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: Colors.gold, flex: 1, lineHeight: 18 },
  label: { fontFamily: Fonts.lexend.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 7 },
  selector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15 },
  selectorText: { fontFamily: Fonts.lexend.regular, fontSize: 14, flex: 1 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  resolveRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  resolveText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingRight: 12 },
  inputInner: { flex: 1, paddingHorizontal: 16, paddingVertical: 15, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  eyeBtn: { padding: 4 },
  btn: { backgroundColor: Colors.gold, borderRadius: Radius.lg, paddingVertical: 18, alignItems: 'center', shadowColor: Colors.gold, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
  btnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 15, color: '#000' },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  bankSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 40 },
  bankSheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  bankSheetTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 12 },
  searchInput: { flex: 1, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  bankRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  bankRowText: { fontFamily: Fonts.lexend.regular, fontSize: 14 },
});
