import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';

export interface HisabLogItem {
  id: string;
  entryId: string;
  action: 'create' | 'update' | 'delete';
  changedBy: string;
  changedAt: string;
  entryDate: string;
  summary: string;
  changes: { field: string; label: string; from: string; to: string }[];
}

const C = { ink: '#0F172A', muted: '#64748B', primary: '#002FA7', border: '#E2E8F0' };

/** ISO timestamp -> 'DD/MM/YYYY, hh:mm AM/PM' in IST. */
export const fmtLogTime = (v: string) => {
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  const h = ist.getUTCHours();
  return `${p(ist.getUTCDate())}/${p(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()}, ${p(h % 12 || 12)}:${p(
    ist.getUTCMinutes()
  )} ${h < 12 ? 'AM' : 'PM'}`;
};

const BADGE: Record<HisabLogItem['action'], { label: string; bg: string; fg: string }> = {
  create: { label: 'Added', bg: '#D1FAE5', fg: '#047857' },
  update: { label: 'Edited', bg: '#FEF3C7', fg: '#B45309' },
  delete: { label: 'Deleted', bg: '#FFE4E6', fg: '#BE123C' },
};

/** Loads and pages the log for a query (`date=YYYY-MM-DD` or `entryId=<id>`); null query = idle. */
function useHisabLog(query: string | null, refreshKey: number) {
  const [items, setItems] = useState<HisabLogItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchPage = useCallback(
    async (p: number) => {
      if (!query) return;
      setLoading(true);
      setError('');
      try {
        const res = await api.get<{ items?: HisabLogItem[]; hasMore?: boolean }>(
          `/finance/daily-accounts/logs?${query}&page=${p}`
        );
        const list = res?.items || [];
        setItems((prev) => (p === 1 ? list : [...prev, ...list]));
        setPage(p);
        setHasMore(Boolean(res?.hasMore));
      } catch (e) {
        setError(e instanceof Error && e.message ? e.message : 'Could not load change log.');
      } finally {
        setLoading(false);
      }
    },
    [query]
  );

  useEffect(() => {
    if (!query) {
      setItems([]);
      setHasMore(false);
      return;
    }
    fetchPage(1);
  }, [query, fetchPage, refreshKey]);

  return { items, hasMore, loading, error, loadMore: () => fetchPage(page + 1) };
}

function LogList({
  items,
  hasMore,
  loading,
  error,
  loadMore,
  showEntryDate,
}: ReturnType<typeof useHisabLog> & { showEntryDate?: boolean }) {
  return (
    <>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {items.length === 0 && !error ? (
        loading ? (
          <ActivityIndicator color={C.primary} style={{ marginVertical: 12 }} />
        ) : (
          <Text style={styles.empty}>No changes recorded.</Text>
        )
      ) : (
        items.map((it) => {
          const b = BADGE[it.action] || BADGE.update;
          return (
            <View key={it.id} style={styles.logCard}>
              <View style={styles.logTop}>
                <View style={[styles.badge, { backgroundColor: b.bg }]}>
                  <Text style={[styles.badgeText, { color: b.fg }]}>{b.label}</Text>
                </View>
                <Text style={styles.who} numberOfLines={1}>
                  {it.changedBy || 'Staff'}
                </Text>
                <Text style={styles.when}>{fmtLogTime(it.changedAt)}</Text>
              </View>
              <Text style={styles.summary}>{it.summary}</Text>
              {showEntryDate && it.entryDate ? <Text style={styles.when}>Entry date {it.entryDate}</Text> : null}
              {it.action === 'update' &&
                it.changes.map((c) => (
                  <Text key={c.field} style={styles.change}>
                    <Text style={styles.changeLabel}>{c.label}: </Text>
                    <Text style={styles.changeFrom}>{c.from || '—'}</Text>
                    {' → '}
                    <Text style={styles.changeTo}>{c.to || '—'}</Text>
                  </Text>
                ))}
            </View>
          );
        })
      )}
      {hasMore && (
        <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loading} accessibilityRole="button">
          {loading ? (
            <ActivityIndicator color={C.primary} size="small" />
          ) : (
            <Text style={styles.moreBtnText}>Load more</Text>
          )}
        </Pressable>
      )}
    </>
  );
}

/** "Change log" section for one day (ISO date). Bump refreshKey after add/edit/delete. */
export default function HisabChangeLog({ date, refreshKey }: { date: string; refreshKey: number }) {
  const log = useHisabLog(`date=${encodeURIComponent(date)}`, refreshKey);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="time-outline" size={16} color={C.primary} />
        <Text style={styles.title}>Change log</Text>
      </View>
      <LogList {...log} />
    </View>
  );
}

/** Bottom sheet with the full history of one entry. Visible while entryId is set. */
export function HisabEntryHistorySheet({
  entryId,
  refreshKey = 0,
  onClose,
}: {
  entryId: string | null;
  refreshKey?: number;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const log = useHisabLog(entryId ? `entryId=${encodeURIComponent(entryId)}` : null, refreshKey);
  return (
    <Modal visible={!!entryId} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom }]} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={[styles.head, { marginBottom: 8 }]}>
            <Ionicons name="time-outline" size={16} color={C.primary} />
            <Text style={[styles.title, { flex: 1 }]}>Entry history</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={C.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
            <LogList {...log} showEntryDate />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    gap: 8,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 14, fontWeight: '900', color: C.ink },
  empty: { color: '#94A3B8', fontWeight: '700', fontSize: 12 },
  error: { color: '#E11D48', fontWeight: '700', fontSize: 12 },
  logCard: { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 8, gap: 3 },
  logTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  who: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: C.ink },
  when: { fontSize: 10, fontWeight: '600', color: '#94A3B8' },
  summary: { fontSize: 12, fontWeight: '700', color: '#334155' },
  change: { fontSize: 11, color: C.muted },
  changeLabel: { fontWeight: '800', color: '#475569' },
  changeFrom: { textDecorationLine: 'line-through', color: '#94A3B8' },
  changeTo: { fontWeight: '700', color: C.ink },
  moreBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  moreBtnText: { color: C.primary, fontWeight: '800', fontSize: 13 },
  overlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1', marginBottom: 10 },
});
