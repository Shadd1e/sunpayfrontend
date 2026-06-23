import React, { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
  Modal, Share,
} from 'react-native';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';
import { SkeletonRow } from '../../components/Skeleton';
import { transactions, supabase } from '../../lib/api';

const FILTERS = ['All', 'Car Wash', 'Airtime', 'Bills', 'Top Up'];

function txIcon(type: string): { icon: IconName; color: string } {
  switch (type) {
    case 'nfc_tap':      return { icon: 'nfc',        color: Colors.red   };
    case 'topup':        return { icon: 'arrow-down',  color: Colors.green };
    case 'transfer_out': return { icon: 'arrow-up',    color: Colors.red   };
    case 'transfer_in':  return { icon: 'arrow-down',  color: Colors.green };
    case 'airtime':      return { icon: 'phone',        color: Colors.red   };
    case 'electricity':  return { icon: 'bulb',         color: Colors.red   };
    case 'cable_tv':     return { icon: 'tv',           color: Colors.red   };
    case 'data':         return { icon: 'sim',          color: Colors.red   };
    default:             return { icon: 'transfer',      color: Colors.gold  };
  }
}

function txAmount(tx: any): { text: string; color: string } {
  const amt = Math.abs(tx.amount ?? 0);
  const isCredit = tx.type === 'topup' || tx.type === 'transfer_in';
  return isCredit
    ? { text: `+${amt.toLocaleString()} SC`, color: Colors.green }
    : { text: `-₦${amt.toLocaleString()}`,   color: Colors.red   };
}

function groupByDate(txs: any[]): { group: string; items: any[] }[] {
  const now = new Date();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  const map: Record<string, any[]> = {};
  txs.forEach(tx => {
    const d = new Date(tx.created_at);
    let label: string;
    if (d.toDateString() === now.toDateString()) label = 'Today';
    else if (d.toDateString() === yest.toDateString()) label = 'Yesterday';
    else label = d.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
    if (!map[label]) map[label] = [];
    map[label].push(tx);
  });
  return Object.entries(map).map(([group, items]) => ({ group, items }));
}

function fmtTime(tx: any): string {
  const d = new Date(tx.created_at);
  return d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function fmtFull(tx: any): string {
  const d = new Date(tx.created_at);
  return d.toLocaleDateString('en-NG', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    + ' · ' + d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function txLabel(type: string): string {
  const map: Record<string, string> = {
    nfc_tap: 'NFC Car Wash', topup: 'Top Up', transfer_out: 'Transfer Sent',
    transfer_in: 'Transfer Received', airtime: 'Airtime', electricity: 'Electricity',
    cable_tv: 'Cable TV', data: 'Data Bundle',
  };
  return map[type] ?? type;
}

function ReceiptModal({ tx, visible, onClose, colors }: { tx: any; visible: boolean; onClose: () => void; colors: any }) {
  if (!tx) return null;
  const { icon, color } = txIcon(tx.type);
  const { text: amtText, color: amtColor } = txAmount(tx);
  const s = receiptStyles(colors);

  async function handleShare() {
    try {
      await Share.share({
        message: `SunPay Receipt\n${txLabel(tx.type)}\n${amtText}\n${fmtFull(tx)}\nRef: ${tx.id?.slice(0, 8) ?? '—'}`,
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
          <Text style={[s.type, { color: colors.text }]}>{txLabel(tx.type)}</Text>
          <Text style={[s.amount, { color: amtColor }]}>{amtText}</Text>
          <View style={[s.divider, { backgroundColor: colors.border }]} />
          <View style={s.rows}>
            {[
              ['Description', tx.description || tx.type],
              ['Date & Time', fmtFull(tx)],
              ['Reference', tx.id?.slice(0, 16) ?? '—'],
              ['Status', 'Completed'],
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

export default function HistoryScreen() {
  const { colors } = useTheme();
  const [filter, setFilter]   = useState('All');
  const [txList, setTxList]   = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTx, setSelectedTx] = useState<any>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  useEffect(() => {
    let sub: any;

    const load = async () => {
      setLoading(true);
      try {
        const { data } = await transactions.list(0, 50);
        setTxList(data ?? []);
      } catch (_) {}
      setLoading(false);
    };

    load();

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      sub = transactions.subscribe(user.id, (newTx: any) => {
        setTxList(prev => [newTx, ...prev]);
      });
    });

    return () => { sub?.unsubscribe(); };
  }, []);

  const grouped = groupByDate(txList);
  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>History</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterScroll}>
        <View style={s.filterRow}>
          {FILTERS.map(f => (
            <TouchableOpacity
              key={f}
              style={[s.chip, filter === f && s.chipActive]}
              onPress={() => setFilter(f)}
              activeOpacity={0.7}
            >
              <Text style={[s.chipText, filter === f && s.chipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Animated.ScrollView
        style={{ opacity: fadeAnim }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
      >
        {loading ? (
          <View style={{ paddingHorizontal: 20, gap: 10 }}>
            <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
            <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
            <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
            <View style={[s.txItem, { backgroundColor: colors.card }]}><SkeletonRow /></View>
          </View>
        ) : grouped.length === 0 ? (
          <View style={s.emptyState}>
            <Icon name="history" size={40} color={colors.text3} />
            <Text style={[s.emptyTitle, { color: colors.text }]}>No Transactions Yet</Text>
            <Text style={[s.emptyBody, { color: colors.text3 }]}>Your transaction history will appear here once you start using SunPay.</Text>
          </View>
        ) : (
          grouped.map(group => (
            <View key={group.group}>
              <Text style={s.groupLabel}>{group.group}</Text>
              <View style={s.txList}>
                {group.items.map((tx: any) => {
                  const { icon, color } = txIcon(tx.type);
                  const { text: amtText, color: amtColor } = txAmount(tx);
                  return (
                    <TouchableOpacity
                      key={tx.id}
                      style={[s.txItem, { backgroundColor: colors.card }]}
                      onPress={() => setSelectedTx(tx)}
                      activeOpacity={0.8}
                    >
                      <View style={[s.txIcon, { backgroundColor: color + '18' }]}>
                        <Icon name={icon} size={18} color={color} />
                      </View>
                      <View style={s.txInfo}>
                        <Text style={[s.txName, { color: colors.text }]}>{tx.description || tx.type}</Text>
                        <Text style={[s.txDate, { color: colors.text3 }]}>{fmtTime(tx)}</Text>
                      </View>
                      <Text style={[s.txAmount, { color: amtColor }]}>{amtText}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </Animated.ScrollView>

      <ReceiptModal
        tx={selectedTx}
        visible={!!selectedTx}
        onClose={() => setSelectedTx(null)}
        colors={colors}
      />
    </View>
  );
}

const styles = (colors: typeof Colors.light) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { paddingHorizontal: 22, paddingTop: 56, paddingBottom: 16 },
    title: { fontFamily: Fonts.lexend.extraBold, fontSize: 24, color: colors.text, letterSpacing: -0.5 },
    filterScroll: { maxHeight: 48, marginBottom: 8 },
    filterRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 20 },
    chip: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: Radius.full, backgroundColor: colors.bg3 },
    chipActive: { backgroundColor: Colors.gold },
    chipText: { fontFamily: Fonts.lexend.bold, fontSize: 11, color: colors.text2 },
    chipTextActive: { color: '#000' },
    scroll: { paddingHorizontal: 20, paddingBottom: 20 },
    groupLabel: { fontFamily: Fonts.lexend.bold, fontSize: 10, color: colors.text3, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 16, marginBottom: 8 },
    txList: { gap: 10 },
    txItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 20 },
    txIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    txInfo: { flex: 1 },
    txName: { fontFamily: Fonts.lexend.bold, fontSize: 12.5 },
    txDate: { fontFamily: Fonts.lexend.regular, fontSize: 10.5, marginTop: 2 },
    txAmount: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
    emptyState: { alignItems: 'center', paddingTop: 60, gap: 10 },
    emptyTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.3, marginTop: 8 },
    emptyBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', maxWidth: 260, lineHeight: 18 },
  });
