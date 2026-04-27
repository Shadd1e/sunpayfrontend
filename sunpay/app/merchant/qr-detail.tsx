import React, { useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert, ActivityIndicator, TextInput, Modal,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import ViewShot from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library';
import { Share } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon from '../../components/Icon';
import { merchantQR } from '../../lib/api';

export default function QRDetailScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const { id, title: initTitle, amount: initAmount, sunpay_id } = useLocalSearchParams<{
    id: string; title: string; amount: string; sunpay_id: string;
  }>();

  const qrValue = initAmount && Number(initAmount) > 0
    ? `https://pay.sunpay.com.ng/pay?merchant=${sunpay_id}&amount=${initAmount}&product=${encodeURIComponent(initTitle ?? '')}`
    : `https://pay.sunpay.com.ng/pay?merchant=${sunpay_id}`;

  const viewShotRef = useRef<any>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [editTitle, setEditTitle] = useState(initTitle ?? '');
  const [editAmount, setEditAmount] = useState(initAmount ?? '');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const s = styles(colors);

  async function handleSave() {
    setSaving(true);
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Permission required', 'Allow access to save to camera roll.'); setSaving(false); return; }
      const uri = await viewShotRef.current.capture();
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('Saved', 'QR card saved to your camera roll.');
    } catch (_) {
      Alert.alert('Error', 'Failed to save image.');
    }
    setSaving(false);
  }

  async function handleShare() {
    setSharing(true);
    try {
      const uri = await viewShotRef.current.capture();
      await Share.share({ url: uri, message: `Pay ${initTitle} — ₦${Number(initAmount).toLocaleString()} via SunPay` });
    } catch (_) {}
    setSharing(false);
  }

  async function handleDelete() {
    Alert.alert('Delete QR Code', `Delete "${initTitle}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          await merchantQR.remove(id!);
          router.back();
        },
      },
    ]);
  }

  async function handleEditSave() {
    const num = parseFloat(editAmount);
    if (!editTitle.trim()) { setEditError('Title is required.'); return; }
    if (isNaN(num) || num < 1) { setEditError('Enter a valid amount.'); return; }
    setEditError('');
    setEditSaving(true);
    try {
      const { error } = await merchantQR.update(id!, editTitle.trim(), num);
      if (error) throw error;
      setEditVisible(false);
      Alert.alert('Updated', 'QR code updated. Regenerate to apply changes.');
    } catch (e: any) {
      setEditError(e.message ?? 'Failed to update.');
    }
    setEditSaving(false);
  }

  return (
    <View style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} activeOpacity={0.7}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>QR Code</Text>
        <TouchableOpacity onPress={() => setEditVisible(true)} style={s.backBtn} activeOpacity={0.7}>
          <Icon name="edit" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {/* Branded print card */}
        <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1 }} style={s.cardShot}>
          <View style={s.printCard}>
            <View style={s.printTop}>
              <Text style={s.printBrand}>SunPay</Text>
              <Text style={s.printTagline}>Scan to Pay</Text>
            </View>
            <View style={s.qrWrap}>
              <QRCode
                value={qrValue}
                size={180}
                color="#100E00"
                backgroundColor="#FFFFFF"
              />
            </View>
            <View style={s.printBottom}>
              <Text style={s.printTitle}>{initTitle}</Text>
              <Text style={s.printAmount}>₦{Number(initAmount).toLocaleString()}</Text>
              <Text style={s.printId}>ID: {sunpay_id}</Text>
            </View>
          </View>
        </ViewShot>

        {/* QR value hint */}
        <Text style={[s.qrHint, { color: colors.text3 }]}>{qrValue}</Text>

        {/* Actions */}
        <View style={s.actions}>
          <TouchableOpacity style={[s.actionBtn, s.actionPrimary]} onPress={handleShare} disabled={sharing} activeOpacity={0.85}>
            {sharing ? <ActivityIndicator color="#000" /> : (
              <>
                <Icon name="share" size={18} color="#000" />
                <Text style={s.actionPrimaryText}>Share</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={[s.actionBtn, s.actionSecondary, { borderColor: colors.border }]} onPress={handleSave} disabled={saving} activeOpacity={0.8}>
            {saving ? <ActivityIndicator color={colors.text} /> : (
              <>
                <Icon name="download" size={18} color={colors.text} />
                <Text style={[s.actionSecondaryText, { color: colors.text }]}>Save</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={s.deleteBtn} onPress={handleDelete} activeOpacity={0.7}>
          <Icon name="trash" size={16} color={Colors.red} />
          <Text style={s.deleteBtnText}>Delete QR Code</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit modal */}
      <Modal visible={editVisible} transparent animationType="slide" onRequestClose={() => setEditVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalSheet, { backgroundColor: colors.card }]}>
            <Text style={[s.modalTitle, { color: colors.text }]}>Edit QR Code</Text>
            <Text style={[s.fieldLabel, { color: colors.text2 }]}>Title</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={editTitle}
              onChangeText={setEditTitle}
              maxLength={60}
            />
            <Text style={[s.fieldLabel, { color: colors.text2, marginTop: 14 }]}>Amount (₦)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.bg3, borderColor: colors.border, color: colors.text }]}
              value={editAmount}
              onChangeText={setEditAmount}
              keyboardType="decimal-pad"
            />
            {!!editError && <Text style={s.errorText}>{editError}</Text>}
            <TouchableOpacity style={[s.actionBtn, s.actionPrimary, { marginTop: 24 }]} onPress={handleEditSave} disabled={editSaving} activeOpacity={0.85}>
              {editSaving ? <ActivityIndicator color="#000" /> : <Text style={s.actionPrimaryText}>Save Changes</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={{ alignItems: 'center', paddingVertical: 14 }} onPress={() => setEditVisible(false)} activeOpacity={0.7}>
              <Text style={{ fontFamily: Fonts.lexend.bold, fontSize: 13, color: colors.text3 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
  backBtn: { padding: 8, backgroundColor: colors.bg3, borderRadius: Radius.sm },
  headerTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, color: colors.text, letterSpacing: -0.3 },
  scroll: { alignItems: 'center', paddingBottom: 40, paddingHorizontal: 20 },
  cardShot: { borderRadius: Radius.xl, overflow: 'hidden', marginBottom: 12 },
  printCard: { backgroundColor: '#100E00', borderRadius: Radius.xl, overflow: 'hidden', width: 280 },
  printTop: { alignItems: 'center', paddingTop: 28, paddingBottom: 16 },
  printBrand: { fontFamily: Fonts.lexend.extraBold, fontSize: 22, color: Colors.gold, letterSpacing: 0.5 },
  printTagline: { fontFamily: Fonts.lexend.regular, fontSize: 11, color: Colors.gold + '80', marginTop: 2, letterSpacing: 1 },
  qrWrap: { backgroundColor: '#FFFFFF', margin: 20, borderRadius: 16, padding: 16, alignSelf: 'center' },
  printBottom: { alignItems: 'center', paddingBottom: 28, paddingHorizontal: 20 },
  printTitle: { fontFamily: Fonts.lexend.bold, fontSize: 15, color: '#FFFFFF', textAlign: 'center' },
  printAmount: { fontFamily: Fonts.lexend.extraBold, fontSize: 26, color: Colors.gold, letterSpacing: -0.5, marginTop: 4 },
  printId: { fontFamily: Fonts.lexend.regular, fontSize: 10, color: Colors.gold + '60', marginTop: 8, letterSpacing: 1 },
  qrHint: { fontFamily: Fonts.lexend.regular, fontSize: 10, textAlign: 'center', marginBottom: 24, letterSpacing: 0.3 },
  actions: { flexDirection: 'row', gap: 12, width: '100%', marginBottom: 16 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: Radius.full },
  actionPrimary: { backgroundColor: Colors.gold, ...Shadow.gold },
  actionPrimaryText: { fontFamily: Fonts.lexend.extraBold, fontSize: 14, color: '#000' },
  actionSecondary: { borderWidth: 1 },
  actionSecondaryText: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, marginTop: 8 },
  deleteBtnText: { fontFamily: Fonts.lexend.bold, fontSize: 13, color: Colors.red },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 18, letterSpacing: -0.3, marginBottom: 20 },
  fieldLabel: { fontFamily: Fonts.lexend.semiBold, fontSize: 12, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: 16, paddingVertical: 14, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  errorText: { fontFamily: Fonts.lexend.regular, fontSize: 12, color: Colors.red, marginTop: 6 },
});
