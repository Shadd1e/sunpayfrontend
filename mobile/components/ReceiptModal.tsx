import React from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Share } from 'react-native';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import Icon, { IconName } from './Icon';

const CREDIT_TYPES = new Set([
  'topup', 'transfer_in', 'admin_credit', 'referral_bonus', 'vtpass_refund', 'vtpass_direct_refund',
]);

export function isCredit(tx: any): boolean {
  if (tx?.direction === 'credit') return true;
  if (tx?.direction === 'debit') return false;
  return CREDIT_TYPES.has(tx?.type);
}

/** Bill service the transaction paid for, from VTPass service IDs like "mtn-data" / "ikeja-electric". */
function billKind(tx: any): 'airtime' | 'data' | 'electricity' | 'cable_tv' | null {
  const sid = String(tx?.metadata?.serviceID ?? tx?.metadata?.service_id ?? '').toLowerCase();
  if (!sid) return null;
  if (sid.endsWith('-airtime')) return 'airtime';
  if (sid.endsWith('-data')) return 'data';
  if (sid.includes('electric') || sid === 'phed') return 'electricity';
  if (['dstv', 'gotv', 'startimes', 'showmax'].includes(sid)) return 'cable_tv';
  return null;
}

/** Icon + tint. Credits are green; spending uses the brand gold (not red — red means "error"). */
export function txIcon(typeOrTx: string | any): { icon: IconName; color: string } {
  const tx = typeof typeOrTx === 'string' ? { type: typeOrTx } : typeOrTx;
  const kind = billKind(tx) ?? tx.type;
  const color = isCredit(tx) ? Colors.green : Colors.gold;
  switch (kind) {
    case 'nfc_tap':      return { icon: 'nfc', color };
    case 'card_load':    return { icon: 'card', color };
    case 'transfer_out': return { icon: 'arrow-up', color };
    case 'airtime':      return { icon: 'phone', color };
    case 'electricity':  return { icon: 'bulb', color };
    case 'cable_tv':     return { icon: 'tv', color };
    case 'data':         return { icon: 'sim', color };
    case 'bill_payment': return { icon: 'zap', color };
    case 'referral_bonus': return { icon: 'gift', color };
    default:             return { icon: isCredit(tx) ? 'arrow-down' : 'arrow-up', color };
  }
}

/** "+₦5,000.00" in green for money in; "−₦5,000.00" in the normal text colour for money out. */
export function txAmount(tx: any, neutralColor: string = Colors.dark.text): { text: string; color: string } {
  // A wash is paid with wash time already on the card, not naira: show the time used.
  const washSecs = Number(tx?.metadata?.seconds);
  if (tx?.type === 'nfc_tap' && Number.isFinite(washSecs) && washSecs > 0) {
    const m = Math.floor(washSecs / 60), r = washSecs % 60;
    const t = m === 0 ? `${r} sec` : m >= 10 || r === 0 ? `${m} min` : `${m} min ${r} sec`;
    return { text: `${tx.metadata?.estimated ? '≈ ' : ''}${t}`, color: neutralColor };
  }
  const amt = Math.abs(Number(tx.amount ?? 0)).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return isCredit(tx)
    ? { text: `+₦${amt}`, color: Colors.green }
    : { text: `−₦${amt}`, color: neutralColor };
}

/** Best human title for a transaction row. */
export function txTitle(tx: any): string {
  if (tx?.description) return tx.description;
  const sid = String(tx?.metadata?.serviceID ?? '');
  const kind = billKind(tx);
  if (kind) {
    const brand = sid.split('-')[0];
    const pretty = brand === 'etisalat' ? 'T2' : brand.length <= 4 ? brand.toUpperCase() : brand.charAt(0).toUpperCase() + brand.slice(1);
    return `${pretty} ${txLabel(kind)}`;
  }
  return txLabel(tx?.type);
}

export function fmtFull(tx: any): string {
  const d = new Date(tx.created_at);
  return d.toLocaleDateString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    + ' · ' + d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function txLabel(type: string): string {
  const map: Record<string, string> = {
    nfc_tap: 'NFC Car Wash', card_load: 'Card top-up', topup: 'Add Money', transfer_out: 'Transfer Sent',
    transfer_in: 'Transfer Received', airtime: 'Airtime', electricity: 'Electricity',
    cable_tv: 'Cable TV', data: 'Data',
    bill_payment: 'Bill payment', admin_credit: 'Wallet credit', referral_bonus: 'Referral bonus',
    vtpass_refund: 'Refund', vtpass_direct_refund: 'Refund',
    flw_bill_topup: 'Bill payment', crypto_bill_topup: 'Bill payment',
  };
  return map[type] ?? String(type ?? 'Transaction').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
}

type Props = { tx: any; visible: boolean; onClose: () => void; colors: any };

export default function ReceiptModal({ tx, visible, onClose, colors }: Props) {
  if (!tx) return null;
  const { icon, color } = txIcon(tx);
  const { text: amtText, color: amtColor } = txAmount(tx, colors.text);
  const s = receiptStyles(colors);

  async function handleShare() {
    try {
      await Share.share({
        message: `SunPay Receipt\n${txTitle(tx)}\n${amtText}\n${fmtFull(tx)}\nRef: ${tx.id?.slice(0, 8) ?? '—'}`,
      });
    } catch (_) {}
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <View style={[s.iconCircle, { backgroundColor: color + '20' }]}>
            <Icon name={icon} size={28} color={color} />
          </View>
          <Text style={[s.type, { color: colors.text }]}>{txTitle(tx)}</Text>
          <Text style={[s.amount, { color: amtColor }]}>{amtText}</Text>
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <View style={s.rows}>
            {[
              ['Description', txTitle(tx)],
              ['Date & Time', fmtFull(tx)],
              ['Reference', (tx.reference || tx.id?.slice(0, 16)) ?? '—'],
              ['Status', tx.status || 'Completed'],
            ].map(([label, val]) => (
              <View key={label} style={s.row}>
                <Text style={[s.rowLabel, { color: colors.text3 }]}>{label}</Text>
                <Text style={[s.rowVal, { color: colors.text }]}>{val}</Text>
              </View>
            ))}
          </View>
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <View style={s.actions}>
            <TouchableOpacity style={[s.actionBtn, { backgroundColor: Colors.gold, ...Shadow.gold }]} onPress={handleShare} activeOpacity={0.85}>
              <Icon name="share" size={16} color="#000" />
              <Text style={s.actionBtnText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.actionBtn, { backgroundColor: colors.bg3 }]} onPress={onClose} activeOpacity={0.8}>
              <Text style={[s.actionBtnText, { color: colors.text }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const receiptStyles = (colors: typeof Colors.light) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 44, alignItems: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 24 },
  iconCircle: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  type: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.2 },
  amount: { fontFamily: Fonts.lexend.extraBold, fontSize: 30, letterSpacing: -1, marginTop: 4, marginBottom: 20 },
  divider: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginVertical: 16 },
  rows: { alignSelf: 'stretch', gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLabel: { fontFamily: Fonts.lexend.regular, fontSize: 12 },
  rowVal: { fontFamily: Fonts.lexend.bold, fontSize: 12, maxWidth: '60%', textAlign: 'right' },
  actions: { flexDirection: 'row', gap: 12, alignSelf: 'stretch', marginTop: 8 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: Radius.full },
  actionBtnText: { fontFamily: Fonts.lexend.extraBold, fontSize: 13, color: '#000' },
});
