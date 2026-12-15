import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../constants/theme';
import Icon from './Icon';
import { notificationsApi, transactions, supabase, NotificationCategory } from '../lib/api';
import ReceiptModal from './ReceiptModal';

type Tab = 'all' | NotificationCategory;

const TABS: { key: Tab; label: string }[] = [
  { key: 'all',               label: 'All' },
  { key: 'account_services',  label: 'Account Services' },
  { key: 'promotions',        label: 'Promotions' },
  { key: 'offers_rewards',    label: 'Offers & Rewards' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  colors: any;
};

export default function NotificationsPanel({ visible, onClose, colors }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('all');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTx, setSelectedTx] = useState<any>(null);
  const s = styles(colors);

  const load = useCallback(async (t: Tab) => {
    setLoading(true);
    try {
      const { data } = await notificationsApi.list(t === 'all' ? undefined : t);
      setItems(data ?? []);
    } catch (_) {
      setItems([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    load(tab);
  }, [visible, tab, load]);

  useEffect(() => {
    if (!visible) return;
    let sub: any;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      sub = notificationsApi.subscribe(user.id, (n: any) => {
        if (tab === 'all' || n.category === tab) {
          setItems(prev => [n, ...prev]);
        }
      });
    });
    return () => { sub?.unsubscribe(); };
  }, [visible, tab]);

  async function handlePress(item: any) {
    if (!item.read) {
      notificationsApi.markRead(item.id).catch(() => {});
      setItems(prev => prev.map(i => (i.id === item.id ? { ...i, read: true } : i)));
    }

    if (item.related_transaction_id) {
      try {
        const { data } = await transactions.getById(item.related_transaction_id);
        if (data) setSelectedTx(data);
      } catch (_) {}
    }
  }

  function openSettings() {
    onClose();
    router.push('/profile/notifications');
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <TouchableOpacity style={s.backdropTap} activeOpacity={1} onPress={onClose} />

        <View style={[s.panel, { backgroundColor: colors.bg }]}>
          <View style={s.handle} />

          <View style={s.header}>
            <TouchableOpacity onPress={onClose} activeOpacity={0.7} style={s.headerBtn}>
              <Icon name="chevron-left" size={20} color={colors.text} strokeWidth={2} />
            </TouchableOpacity>
            <Text style={[s.title, { color: colors.text }]}>Notification</Text>
            <TouchableOpacity onPress={openSettings} activeOpacity={0.7} style={s.headerBtn}>
              <Icon name="settings" size={18} color={colors.text2} />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabScroll}>
            <View style={s.tabRow}>
              {TABS.map(t => (
                <TouchableOpacity key={t.key} onPress={() => setTab(t.key)} activeOpacity={0.7}>
                  <Text style={[s.tabText, { color: colors.text3 }, tab === t.key && s.tabTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
            {loading ? (
              <View style={s.loading}>
                <ActivityIndicator size="small" color={Colors.gold} />
              </View>
            ) : items.length === 0 ? (
              <View style={s.emptyState}>
                <Text style={s.bell}>🔔</Text>
                <Text style={[s.emptyTitle, { color: colors.text }]}>No notifications yet.</Text>
                <Text style={[s.emptyBody, { color: colors.text3 }]}>
                  Your notifications will appear here once you receive them.
                </Text>
              </View>
            ) : (
              items.map(item => (
                <TouchableOpacity
                  key={item.id}
                  style={[s.item, { backgroundColor: colors.card }]}
                  onPress={() => handlePress(item)}
                  activeOpacity={0.8}
                >
                  {!item.read && <View style={s.dot} />}
                  <View style={{ flex: 1 }}>
                    <Text style={[s.itemTitle, { color: colors.text }]} numberOfLines={1}>{item.title}</Text>
                    <Text style={[s.itemBody, { color: colors.text2 }]} numberOfLines={2}>{item.body}</Text>
                    <Text style={[s.itemTime, { color: colors.text3 }]}>
                      {new Date(item.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric' })}
                      {' · '}
                      {new Date(item.created_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', hour12: true })}
                    </Text>
                  </View>
                  {item.related_transaction_id && (
                    <Icon name="chevron-right" size={16} color={colors.text3} />
                  )}
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </View>

      <ReceiptModal
        tx={selectedTx}
        visible={!!selectedTx}
        onClose={() => setSelectedTx(null)}
        colors={colors}
      />
    </Modal>
  );
}

const styles = (colors: typeof Colors.light) => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdropTap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,11,17,0.55)' },
  panel: { height: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 3, backgroundColor: '#98A2B3', opacity: 0.4, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 14 },
  headerBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 16 },
  tabScroll: { maxHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(152,162,179,0.18)' },
  tabRow: { flexDirection: 'row', gap: 22, paddingHorizontal: 18, paddingBottom: 12 },
  tabText: { fontFamily: Fonts.lexend.semiBold, fontSize: 13 },
  tabTextActive: { color: Colors.gold },
  scroll: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 40, gap: 10, flexGrow: 1 },
  loading: { paddingTop: 60, alignItems: 'center' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 100, gap: 8 },
  bell: { fontSize: 44, marginBottom: 8 },
  emptyTitle: { fontFamily: Fonts.lexend.bold, fontSize: 14 },
  emptyBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, textAlign: 'center', maxWidth: 260, lineHeight: 18 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: Radius.lg },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.gold, marginTop: 5 },
  itemTitle: { fontFamily: Fonts.lexend.bold, fontSize: 13 },
  itemBody: { fontFamily: Fonts.lexend.regular, fontSize: 12, marginTop: 3, lineHeight: 16 },
  itemTime: { fontFamily: Fonts.lexend.regular, fontSize: 11, marginTop: 6 },
});
