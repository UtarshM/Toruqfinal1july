import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  RefreshControl,
  TextInput,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/utils/api';
import { Colors, Spacing, FontSize } from '../../src/utils/theme';
import { ErrorRetry, formatDate, HC, Skeleton, timeAgo } from '../../src/components/home/homeUi';

type ListType = 'mine' | 'interacted' | 'expiring';

interface WorkItem {
  id: string;
  renewalId?: string;
  clientName?: string | null;
  clientPhone?: string | null;
  vehicleNo?: string | null;
  status?: string | null;
  expiryDate?: string | null;
  source: 'lead' | 'renewal';
  lastCallAt?: string | null;
  lastOutcome?: string | null;
  policyNumber?: string | null;
  provider?: string | null;
}

const TITLES: Record<ListType, string> = {
  mine: 'My List',
  interacted: 'Interacted (last 30 days)',
  expiring: 'Expiring today & tomorrow',
};

const dayDiff = (dt?: string | null) => {
  if (!dt) return null;
  const d = new Date(dt);
  if (isNaN(d.getTime())) return null;
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = new Date();
  const b = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.round((a - b) / 86400000);
};

const pretty = (s?: string | null) =>
  (s || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export default function WorkspaceListScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string }>();
  const type: ListType =
    params.type === 'interacted' || params.type === 'expiring' ? params.type : 'mine';

  const [items, setItems] = useState<WorkItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ items: WorkItem[] }>(`/home/workspace?list=${type}`);
      setItems(Array.isArray(res?.items) ? res.items : []);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load list');
    }
  }, [type]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!items) return [];
    if (!q) return items;
    const qDigits = q.replace(/[^a-z0-9]/g, '');
    return items.filter((i) => {
      const hay = `${i.clientName || ''} ${i.clientPhone || ''} ${i.policyNumber || ''} ${i.provider || ''}`.toLowerCase();
      const veh = (i.vehicleNo || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return hay.includes(q) || (!!qDigits && veh.includes(qDigits));
    });
  }, [items, search]);

  const openItem = (item: WorkItem) => {
    const isLeadId = item.source === 'lead' || (item.renewalId && item.id !== item.renewalId);
    if (isLeadId) router.push(`/(protected)/lead/${item.id}` as any);
    else router.push('/(protected)/renewals' as any);
  };

  const call = (phone?: string | null) => {
    const p = (phone || '').replace(/[^\d+]/g, '');
    if (p) Linking.openURL(`tel:${p}`).catch(() => {});
  };

  const renderItem = ({ item }: { item: WorkItem }) => {
    const diff = dayDiff(item.expiryDate);
    const expChip =
      diff === 0
        ? { label: 'Today', color: HC.red, bg: '#FFF1F2' }
        : diff === 1
        ? { label: 'Tomorrow', color: HC.amber, bg: '#FFFBEB' }
        : null;
    return (
      <Pressable
        onPress={() => openItem(item)}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel={`${item.clientName || 'Client'} ${item.vehicleNo || ''}`}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.rowTop}>
            <Text style={styles.name} numberOfLines={1}>{item.clientName || 'Unknown client'}</Text>
            {item.source === 'renewal' && (
              <View style={[styles.chip, { backgroundColor: '#F5F3FF' }]}>
                <Text style={[styles.chipText, { color: HC.purple }]}>Renewal</Text>
              </View>
            )}
          </View>
          {!!item.vehicleNo && (
            <View style={styles.vehicleRow}>
              <Ionicons name="car-outline" size={13} color={HC.muted} />
              <Text style={styles.vehicle}>{item.vehicleNo}</Text>
              {!!item.provider && <Text style={styles.meta} numberOfLines={1}> · {item.provider}</Text>}
            </View>
          )}
          <View style={styles.chipRow}>
            {!!item.status && (
              <View style={[styles.chip, { backgroundColor: '#EEF2FF' }]}>
                <Text style={[styles.chipText, { color: HC.primary }]}>{pretty(item.status)}</Text>
              </View>
            )}
            {expChip ? (
              <View style={[styles.chip, { backgroundColor: expChip.bg }]}>
                <Ionicons name="alarm-outline" size={11} color={expChip.color} />
                <Text style={[styles.chipText, { color: expChip.color }]}>{expChip.label}</Text>
              </View>
            ) : item.expiryDate ? (
              <Text style={styles.meta}>Expiry {formatDate(item.expiryDate)}</Text>
            ) : null}
          </View>
          {!!item.lastCallAt && (
            <Text style={styles.lastCall} numberOfLines={1}>
              <Ionicons name="call-outline" size={11} color={HC.muted} /> Last call {timeAgo(item.lastCallAt)}
              {item.lastOutcome ? ` · ${pretty(item.lastOutcome)}` : ''}
            </Text>
          )}
        </View>
        {!!item.clientPhone && (
          <Pressable
            onPress={() => call(item.clientPhone)}
            style={styles.callBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Call ${item.clientName || 'client'}`}
          >
            <Ionicons name="call" size={18} color={HC.white} />
          </Pressable>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>{TITLES[type]}</Text>
        <View style={styles.backBtn}>
          {items ? <Text style={styles.count}>{filtered.length}</Text> : null}
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={HC.light} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, phone or vehicle"
          placeholderTextColor={HC.light}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel="Search list"
        />
        {!!search && (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={16} color={HC.light} />
          </Pressable>
        )}
      </View>

      {items === null && !error ? (
        <View style={styles.list}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} style={{ height: 96, borderRadius: 16, marginBottom: 10 }} />
          ))}
        </View>
      ) : items === null && error ? (
        <View style={styles.list}>
          <ErrorRetry message={error} onRetry={load} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(i) => `${i.source}-${i.renewalId || i.id}`}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ListHeaderComponent={error ? <View style={{ marginBottom: 10 }}><ErrorRetry message={error} onRetry={load} /></View> : null}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name={search ? 'search-outline' : 'file-tray-outline'} size={44} color={HC.light} />
              <Text style={styles.emptyText}>{search ? 'No matches found' : 'Nothing here yet'}</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.white,
  },
  backBtn: { width: 40, alignItems: 'flex-end' },
  title: { flex: 1, fontSize: FontSize.xl, fontWeight: '900', color: Colors.text, marginLeft: 4 },
  count: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.primary },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: Spacing.lg,
    marginBottom: 0,
    paddingHorizontal: 14,
    backgroundColor: Colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: { flex: 1, paddingVertical: 11, fontSize: 14, color: HC.ink },
  list: { padding: Spacing.lg, paddingBottom: 40 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    marginBottom: 10,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '800', color: HC.ink },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  vehicle: { fontSize: 13, fontWeight: '700', color: HC.ink, letterSpacing: 0.3 },
  meta: { fontSize: 12, color: HC.muted, flexShrink: 1 },
  chipRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chipText: { fontSize: 11, fontWeight: '800' },
  lastCall: { fontSize: 11.5, color: HC.muted, marginTop: 6 },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: HC.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 10 },
  emptyText: { color: HC.muted, fontSize: 14, fontWeight: '600' },
});
