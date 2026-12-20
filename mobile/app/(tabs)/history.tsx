import React, { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity, ScrollView,
} from 'react-native';
import { Colors, Fonts, Radius, Shadow } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import Icon, { IconName } from '../../components/Icon';
import { SkeletonRow } from '../../components/Skeleton';
import { transactions, supabase } from '../../lib/api';
import ReceiptModal, { txIcon, txAmount, fmtFull, txLabel, txTitle } from '../../components/ReceiptModal';

const FILTERS = ['All', 'Money', 'Services', 'Card'];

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

  const filteredTx = txList.filter((tx: any) => {
    if (filter === 'All') return true;
    if (filter === 'Money') return ['topup', 'transfer_in', 'transfer_out'].includes(tx.type);
    if (filter === 'Card') return ['nfc_tap', 'card_payment', 'card_load'].includes(tx.type);
    return ['airtime', 'data', 'electricity', 'cable_tv', 'bill_payment', 'autowash'].includes(tx.type);
  });
  const grouped = groupByDate(filteredTx);
  const s = styles(colors);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <Text style={s.title}>Activity</Text>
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
            <Text style={[s.emptyBody, { color: colors.text3 }]}>Your SunPay activity will appear here once you make your first transaction.</Text>
          </View>
        ) : (
          grouped.map(group => (
            <View key={group.group}>
              <Text style={s.groupLabel}>{group.group}</Text>
              <View style={s.txList}>
                {group.items.map((tx: any) => {
                  const { icon, color } = txIcon(tx);
                  const { text: amtText, color: amtColor } = txAmount(tx, colors.text);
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
                        <Text style={[s.txName, { color: colors.text }]}>{txTitle(tx)}</Text>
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
    chipText: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: colors.text2 },
    chipTextActive: { color: '#000' },
    scroll: { paddingHorizontal: 20, paddingBottom: 20 },
    groupLabel: { fontFamily: Fonts.lexend.bold, fontSize: 12, color: colors.text3, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 16, marginBottom: 8 },
    txList: { gap: 10 },
    txItem: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 20 },
    txIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    txInfo: { flex: 1 },
    txName: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
    txDate: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 2 },
    txAmount: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
    emptyState: { alignItems: 'center', paddingTop: 60, gap: 10 },
    emptyTitle: { fontFamily: Fonts.lexend.extraBold, fontSize: 16, letterSpacing: -0.3, marginTop: 8 },
    emptyBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', maxWidth: 260, lineHeight: 18 },
  });
