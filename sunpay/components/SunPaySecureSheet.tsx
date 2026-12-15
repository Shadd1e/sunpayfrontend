import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Colors, Fonts, Radius, Shadow } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import Icon from './Icon';
import { security } from '../lib/api';

type SecureState = 'safe' | 'review' | 'blocked';

type Props = {
  visible: boolean;
  state?: SecureState;
  amount: number;
  recipient: { name: string; id: string; isVerified?: boolean; verificationLevel?: 'email' | 'identity' | 'strong' };
  onConfirm: () => void;
  onDecline: () => void;
  onClose: () => void;
};

export default function SunPaySecureSheet({ visible, state = 'safe', amount, recipient, onConfirm, onDecline, onClose }: Props) {
  const { colors } = useTheme();
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [protectedFuture, setProtectedFuture] = useState(false);

  const config = useMemo(() => ({
    safe: {
      icon: 'check' as const, iconColor: Colors.green, title: 'Everything looks good',
      sub: 'SunPay Secure checked the recipient, amount, device and payment context.',
      verdict: 'Low risk · ready to confirm', count: '4 security checks passed',
    },
    review: {
      icon: 'alert' as const, iconColor: Colors.amber, title: 'Take a closer look',
      sub: 'A couple of things are different from your usual payment pattern. You stay in control.',
      verdict: 'Review recommended', count: '2 signals need your attention',
    },
    blocked: {
      icon: 'x' as const, iconColor: Colors.red, title: 'Payment blocked',
      sub: 'SunPay Secure found risk signals that require the payment to stop before any money leaves your account.',
      verdict: 'Blocked for your protection', count: 'High-risk signals detected',
    },
  }[state]), [state]);

  async function suspend() {
    setBusy(true);
    try {
      await security.suspendLocal();
      Alert.alert('Transactions suspended', 'Transactions on your SunPay account are paused and your card is frozen. Contact SunPay support when you\'re ready to resume.', [{ text: 'Done', onPress: onClose }]);
    } catch (_) {
      Alert.alert('Could not suspend', 'Please try again or contact SunPay support.');
    } finally { setBusy(false); }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.bg }]}>
          <View style={s.handle} />
          <View style={s.top}><View style={s.brand}><View style={s.brandDot}><Icon name="sun" size={14} color="#000" /></View><Text style={[s.brandText, { color: colors.text }]}>SunPay Secure</Text></View><TouchableOpacity onPress={onClose}><Icon name="x" size={18} color={colors.text2} /></TouchableOpacity></View>

          <View style={s.hero}>
            <View style={[s.shield, { backgroundColor: state === 'blocked' ? Colors.redDim : state === 'review' ? Colors.amberDim : Colors.greenDim }]}>
              <Icon name={config.icon} size={28} color={config.iconColor} strokeWidth={2.4} />
            </View>
            <Text style={[s.title, { color: colors.text }]}>{config.title}</Text>
            <Text style={[s.sub, { color: colors.text2 }]}>{config.sub}</Text>
          </View>

          <View style={[s.verdict, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[s.verdictIcon, { backgroundColor: state === 'blocked' ? Colors.redDim : state === 'review' ? Colors.amberDim : Colors.greenDim }]}><Icon name={config.icon} size={15} color={config.iconColor} /></View>
            <View style={{ flex: 1 }}><Text style={[s.verdictTitle, { color: colors.text }]}>{config.verdict}</Text><Text style={[s.verdictSub, { color: colors.text3 }]}>{config.count}</Text></View>
          </View>

          <View style={[s.payment, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.amount, { color: colors.text }]}>₦{amount.toLocaleString('en-NG')} <Text style={s.amountSmall}>payment total</Text></Text>
            <View style={[s.payee, { borderTopColor: colors.border }]}>
              <View style={s.avatar}><Text style={s.avatarText}>{recipient.name.split(' ').map(x => x[0]).slice(0,2).join('').toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}><View style={s.nameRow}><Text style={[s.payeeName, { color: colors.text }]} numberOfLines={1}>{recipient.name}</Text>{recipient.isVerified ? <Icon name="check" size={13} color={Colors.green} /> : null}</View><Text style={[s.payeeId, { color: colors.text2 }]}>{recipient.id}</Text></View>
            </View>
          </View>

          <View style={[s.checks, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {[
              ['Recipient', state === 'blocked' ? 'Not verified' : state === 'review' ? 'New recipient' : 'Verified', state === 'blocked' ? Colors.red : state === 'review' ? Colors.amber : Colors.green],
              ['Amount', state === 'blocked' ? 'Unusual' : state === 'review' ? 'Higher than usual' : 'Within usual range', state === 'blocked' ? Colors.red : state === 'review' ? Colors.amber : Colors.green],
              ['Device', state === 'blocked' ? 'Unrecognized' : 'Recognized', state === 'blocked' ? Colors.red : Colors.green],
              ['Location', state === 'blocked' ? 'Needs review' : 'Familiar', state === 'blocked' ? Colors.amber : Colors.green],
            ].map(([label, value, color]) => <View key={label} style={s.checkRow}><Text style={[s.checkLabel, { color: colors.text2 }]}>{label}</Text><Text style={[s.checkValue, { color: color as string }]}>{value}</Text></View>)}
          </View>

          <TouchableOpacity style={s.details} onPress={() => setDetails(v => !v)}><Text style={s.detailsText}>{details ? 'Hide security details ↑' : 'View security details →'}</Text></TouchableOpacity>
          {details && <View style={[s.detailsPanel, { backgroundColor: colors.bg2 }]}><Text style={[s.detailsTextBody, { color: colors.text2 }]}>SunPay Secure uses account and payment signals to help you pause before money moves. Email verification alone does not create an identity trust badge; stronger identity verification is shown separately.</Text></View>}

          {state === 'blocked' ? (
            <>
              <View style={[s.explain, { backgroundColor: Colors.redDim }]}><Icon name="lock" size={16} color={Colors.red} /><Text style={[s.explainText, { color: colors.text }]}>No money has been sent. The payment must not proceed from this screen.</Text></View>
              <TouchableOpacity style={[s.primary, { backgroundColor: Colors.red }]} onPress={onDecline}><Text style={s.primaryText}>Cancel payment</Text></TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity style={[s.primary, { backgroundColor: Colors.gold }]} onPress={onConfirm}><Text style={s.primaryDark}>{state === 'review' ? 'Review & confirm securely' : 'Confirm payment securely'}</Text></TouchableOpacity>
              <TouchableOpacity style={[s.secondary, { borderColor: colors.border, backgroundColor: colors.card }]} onPress={onDecline}><Text style={[s.secondaryText, { color: colors.text }]}>Not now</Text></TouchableOpacity>
            </>
          )}

          <View style={[s.protect, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}><Text style={[s.protectTitle, { color: colors.text }]}>Not me?</Text><Text style={[s.protectSub, { color: colors.text2 }]}>Temporarily suspend transactions if you think someone accessed your account.</Text></View>
            <TouchableOpacity disabled={busy} style={s.suspendBtn} onPress={suspend}>{busy ? <ActivityIndicator size="small" color={Colors.red} /> : <Icon name="freeze" size={17} color={Colors.red} />}</TouchableOpacity>
          </View>
          <Text style={[s.footer, { color: colors.text3 }]}>SunPay Secure · You are always in control</Text>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(8,11,17,0.62)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 18, paddingTop: 9, paddingBottom: 24, maxHeight: '94%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.45, marginBottom: 14 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 }, brandDot: { width: 27, height: 27, borderRadius: 9, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' }, brandText: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  hero: { alignItems: 'center', paddingVertical: 10 }, shield: { width: 62, height: 62, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }, title: { fontFamily: Fonts.lexend.extraBold, fontSize: 21, letterSpacing: -0.4 }, sub: { fontFamily: Fonts.lexend.regular, fontSize: 11.5, lineHeight: 17, textAlign: 'center', maxWidth: 340, marginTop: 6 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderRadius: 18, padding: 12, marginBottom: 10 }, verdictIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, verdictTitle: { fontFamily: Fonts.lexend.bold, fontSize: 12.5 }, verdictSub: { fontFamily: Fonts.lexend.regular, fontSize: 10, marginTop: 2 },
  payment: { borderWidth: 1, borderRadius: 18, padding: 15, marginBottom: 10 }, amount: { fontFamily: Fonts.lexend.extraBold, fontSize: 27, letterSpacing: -0.7 }, amountSmall: { fontFamily: Fonts.lexend.regular, fontSize: 9, color: '#98A2B3', letterSpacing: 0 }, payee: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, paddingTop: 11, marginTop: 11 }, avatar: { width: 40, height: 40, borderRadius: 14, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' }, avatarText: { fontFamily: Fonts.lexend.extraBold, color: '#17100A', fontSize: 13 }, nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 }, payeeName: { fontFamily: Fonts.lexend.bold, fontSize: 12.5, flexShrink: 1 }, payeeId: { fontFamily: Fonts.lexend.regular, fontSize: 9.5, marginTop: 2 },
  checks: { borderWidth: 1, borderRadius: 17, overflow: 'hidden' }, checkRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 13, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(152,162,179,0.16)' }, checkLabel: { fontFamily: Fonts.lexend.regular, fontSize: 10.5 }, checkValue: { fontFamily: Fonts.lexend.semiBold, fontSize: 10.5 }, details: { paddingVertical: 8 }, detailsText: { fontFamily: Fonts.lexend.semiBold, fontSize: 10.5, color: Colors.gold }, detailsPanel: { padding: 11, borderRadius: 13, marginBottom: 8 }, detailsTextBody: { fontFamily: Fonts.lexend.regular, fontSize: 10, lineHeight: 15 },
  explain: { flexDirection: 'row', gap: 8, padding: 11, borderRadius: 14, marginBottom: 9, alignItems: 'center' }, explainText: { fontFamily: Fonts.lexend.medium, fontSize: 10, lineHeight: 14, flex: 1 }, primary: { borderRadius: 16, paddingVertical: 15, alignItems: 'center', ...Shadow.gold }, primaryText: { fontFamily: Fonts.lexend.bold, fontSize: 12.5, color: '#fff' }, primaryDark: { fontFamily: Fonts.lexend.bold, fontSize: 12.5, color: '#17100A' }, secondary: { borderWidth: 1, borderRadius: 16, paddingVertical: 14, alignItems: 'center', marginTop: 8 }, secondaryText: { fontFamily: Fonts.lexend.semiBold, fontSize: 12 },
  protect: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 17, padding: 12, marginTop: 12 }, protectTitle: { fontFamily: Fonts.lexend.bold, fontSize: 11.5 }, protectSub: { fontFamily: Fonts.lexend.regular, fontSize: 9.5, lineHeight: 13, marginTop: 2 }, suspendBtn: { width: 38, height: 38, borderRadius: 13, backgroundColor: Colors.redDim, alignItems: 'center', justifyContent: 'center' }, footer: { fontFamily: Fonts.lexend.regular, fontSize: 8.5, textAlign: 'center', marginTop: 10 },
});
