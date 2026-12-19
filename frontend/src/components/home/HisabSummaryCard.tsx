import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { ErrorRetry, formatINR, HC, SectionTitle, Skeleton } from './homeUi';

export type HisabBucket = { cash: number; online: number; other: number; total: number };
export interface HisabSummary {
  date: string;
  opening: HisabBucket;
  income: HisabBucket;
  expense: HisabBucket;
  closing: HisabBucket;
  /** Staff-wise day totals (Hisab screen only — not shown on this Home card). */
  byStaff?: HisabStaffRow[];
}
export interface HisabStaffRow {
  staffName: string;
  staffUserId: string | null;
  unassigned?: boolean;
  income: HisabBucket;
  expense: HisabBucket;
  net: number;
}

/** YYYY-MM-DD -> DD/MM/YYYY (Hisab always shows Indian date order). */
const toDmy = (s?: string) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

const ROWS: { key: 'opening' | 'income' | 'expense' | 'closing'; label: string; color: string }[] = [
  { key: 'opening', label: 'Opening (carried forward)', color: HC.ink },
  { key: 'income', label: 'Income', color: HC.green },
  { key: 'expense', label: 'Expense', color: HC.red },
  { key: 'closing', label: 'Net now', color: HC.primary },
];

/** "Today's Hisab" — Home card for Manager / Admin. */
export default function HisabSummaryCard({ refreshKey }: { refreshKey?: number }) {
  const router = useRouter();
  const [data, setData] = useState<HisabSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.get<HisabSummary>('/finance/daily-accounts/summary');
      setData(res?.opening ? res : null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load hisab');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const anyOther = !!data && ROWS.some((r) => data[r.key].other !== 0);

  return (
    <View style={styles.wrap}>
      <SectionTitle
        title={data?.date ? `Today's Hisab · ${toDmy(data.date)}` : "Today's Hisab"}
        right={
          <Pressable
            onPress={() => router.push('/(protected)/daily-accounts' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open Hisab"
            hitSlop={8}
          >
            <Text style={styles.link}>Open</Text>
          </Pressable>
        }
      />
      {loading && !data ? (
        <Skeleton style={{ height: 190 }} />
      ) : error && !data ? (
        <ErrorRetry message={error} onRetry={load} />
      ) : (
        <View style={styles.card}>
          <View style={styles.headRow}>
            <Text style={[styles.headCell, { flex: 1.2, textAlign: 'left' }]}> </Text>
            <Text style={styles.headCell}>Cash</Text>
            <Text style={styles.headCell}>Online</Text>
            <Text style={styles.headCell}>Total</Text>
          </View>
          {ROWS.map((r) => {
            const b = data?.[r.key];
            return (
              <View key={r.key} style={[styles.row, r.key === 'closing' && styles.rowNet]}>
                <Text style={[styles.rowLabel, { color: r.color }]} numberOfLines={2}>{r.label}</Text>
                <Text style={styles.cell} numberOfLines={1} adjustsFontSizeToFit>{formatINR(b?.cash)}</Text>
                <Text style={styles.cell} numberOfLines={1} adjustsFontSizeToFit>{formatINR(b?.online)}</Text>
                <Text style={[styles.cell, styles.cellTotal, { color: r.color }]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatINR(b?.total)}
                </Text>
              </View>
            );
          })}
          {anyOther && data ? (
            <Text style={styles.otherNote}>
              Includes Other: income {formatINR(data.income.other)} · expense {formatINR(data.expense.other)} · net{' '}
              {formatINR(data.closing.other)}
            </Text>
          ) : null}
          <Pressable
            style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
            onPress={() => router.push({ pathname: '/(protected)/daily-accounts', params: { add: '1' } } as never)}
            accessibilityRole="button"
            accessibilityLabel="Add hisab entry"
          >
            <Ionicons name="add" size={18} color={HC.white} />
            <Text style={styles.addBtnText}>Add entry</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 24 },
  link: { color: HC.primary, fontWeight: '800', fontSize: 13 },
  card: {
    backgroundColor: HC.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HC.border,
    padding: 14,
    gap: 2,
  },
  headRow: { flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  headCell: { flex: 1, fontSize: 10, fontWeight: '800', color: HC.muted, textAlign: 'right', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  rowNet: { borderTopWidth: 1, borderTopColor: HC.border, marginTop: 2 },
  rowLabel: { flex: 1.2, fontSize: 13, fontWeight: '800' },
  cell: { flex: 1, fontSize: 12, fontWeight: '700', color: HC.ink, textAlign: 'right' },
  cellTotal: { fontWeight: '900', fontSize: 13 },
  otherNote: { fontSize: 11, color: HC.muted, fontWeight: '600', marginTop: 2 },
  addBtn: {
    marginTop: 10,
    backgroundColor: HC.primary,
    borderRadius: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addBtnText: { color: HC.white, fontWeight: '800', fontSize: 14 },
});
