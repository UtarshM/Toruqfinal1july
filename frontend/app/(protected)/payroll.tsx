import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/utils/api';
import Sidebar from '../../src/components/Sidebar';
import { C, money } from '../../src/components/hr/ui';
import { fmtMonth } from '../../src/components/hr/AdvancePanel';

/**
 * Payroll (mobile) — the same monthly payroll the admin panel's HR → Payroll run shows:
 * attendance, salary structure, Upaad / loan EMIs and arrears, with Finalise & lock.
 */
interface Row {
  userId: string;
  empCode?: number;
  fullName: string;
  role: string;
  groupName: string | null;
  payType: 'monthly' | 'hourly';
  baseSalary: number;
  payableDays: number;
  fullDays: number;
  halfDays: number;
  absentDays: number;
  notJoinedDays?: number;
  leaves: number;
  unpaidLeaves: number;
  weekOffs: number;
  holidays: number;
  workedHours: number;
  overtimeHours: string | number;
  missingPunchOutDays: number;
  attendanceDeduction: number;
  advanceDeduction: number;
  fixedDeduction: number;
  fixedDeductionLabel?: string;
  arrearsHeld: number;
  arrearsPaid: number;
  deductions: number;
  netAmount: number;
  status: string;
}

interface PayrollData {
  canManage?: boolean;
  month: string;
  daysInMonth: number;
  locked: boolean;
  rows: Row[];
}

const thisMonth = () => {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 7);
};
const shiftMonth = (ym: string, by: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
};

export default function PayrollScreen() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<PayrollData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [finalising, setFinalising] = useState(false);

  const load = useCallback(async (m: string) => {
    setError('');
    try {
      const res = await api.get(`/hr/payroll?month=${encodeURIComponent(m)}`);
      setData(res as PayrollData);
    } catch (e: any) {
      setData(null);
      setError(e?.message || 'Could not load payroll');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load(month);
  }, [month, load]);

  const totals = useMemo(() => {
    const rows = data?.rows || [];
    return {
      count: rows.length,
      net: rows.reduce((s, r) => s + Number(r.netAmount || 0), 0),
      deductions: rows.reduce((s, r) => s + Number(r.deductions || 0), 0),
      missing: rows.filter((r) => Number(r.missingPunchOutDays) > 0).length,
    };
  }, [data]);

  const finalise = () => {
    if (!data || data.locked) return;
    const warn = totals.missing > 0 ? `\n\n${totals.missing} employee(s) have days with a missing punch-out.` : '';
    Alert.alert(
      'Finalise payroll?',
      `Finalise and lock ${fmtMonth(month)} for ${totals.count} employee(s), net ${money(totals.net)}. After locking, attendance for this month can't be changed.${warn}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Finalise & lock',
          style: 'destructive',
          onPress: async () => {
            setFinalising(true);
            try {
              await api.post('/hr/payroll', { month });
              await load(month);
              Alert.alert('Done', 'Payroll finalised. Payslips are ready for staff.');
            } catch (e: any) {
              Alert.alert('Could not finalise', e?.message || 'Please try again.');
            } finally {
              setFinalising(false);
            }
          },
        },
      ]
    );
  };

  const renderRow = ({ item: r }: { item: Row }) => {
    const expanded = open === r.userId;
    const ot = typeof r.overtimeHours === 'string' ? r.overtimeHours : `${Number(r.overtimeHours || 0)}h`;
    return (
      <Pressable
        onPress={() => setOpen(expanded ? null : r.userId)}
        style={s.card}
        accessibilityRole="button"
        accessibilityLabel={`${r.fullName}, net pay ${money(r.netAmount)}`}
      >
        <View style={s.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{r.fullName}</Text>
            <Text style={s.sub} numberOfLines={1}>
              {r.role}{r.groupName ? ` · ${r.groupName}` : ''}{r.payType === 'hourly' ? ` · ${Number(r.workedHours || 0)}h worked` : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.net}>{money(r.netAmount)}</Text>
            <Text style={s.sub}>{r.payableDays} / {data?.daysInMonth} days</Text>
          </View>
        </View>
        {Number(r.missingPunchOutDays) > 0 && (
          <Text style={s.warn}>⚠ {r.missingPunchOutDays} day(s) without punch-out</Text>
        )}
        {expanded && (
          <View style={s.breakdown}>
            <Line label="Base salary" value={money(r.baseSalary)} />
            <Line label="Full / half days" value={`${r.fullDays} / ${r.halfDays}`} />
            <Line label="Absent" value={String(r.absentDays)} />
            {Number(r.notJoinedDays) > 0 && <Line label="Before joining" value={String(r.notJoinedDays)} />}
            <Line label="Paid / unpaid leave" value={`${r.leaves} / ${r.unpaidLeaves}`} />
            <Line label="Week offs / holidays" value={`${r.weekOffs} / ${r.holidays}`} />
            <Line label="Overtime" value={ot} />
            <View style={s.divider} />
            <Line label="Attendance cut" value={`− ${money(r.attendanceDeduction)}`} red />
            <Line label="Upaad / loan EMI" value={`− ${money(r.advanceDeduction)}`} red />
            {Number(r.fixedDeduction) > 0 && <Line label={r.fixedDeductionLabel || 'Fixed deduction'} value={`− ${money(r.fixedDeduction)}`} red />}
            {Number(r.arrearsHeld) > 0 && <Line label="Arrears held" value={`− ${money(r.arrearsHeld)}`} red />}
            {Number(r.arrearsPaid) > 0 && <Line label="Arrears paid out" value={`+ ${money(r.arrearsPaid)}`} />}
            <View style={s.divider} />
            <Line label="Net pay" value={money(r.netAmount)} bold />
            <Text style={[s.sub, { marginTop: 6 }]}>Status: {r.status}</Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <View style={s.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={s.iconBtn} accessibilityLabel="Open menu">
          <Ionicons name="menu-outline" size={26} color={C.text} />
        </Pressable>
        <Text style={s.title}>Payroll</Text>
      </View>

      <View style={s.monthBar}>
        <Pressable onPress={() => setMonth(shiftMonth(month, -1))} style={s.iconBtn} accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={22} color={C.primary} />
        </Pressable>
        <Text style={s.monthText}>{fmtMonth(month)}</Text>
        <Pressable
          onPress={() => setMonth(shiftMonth(month, 1))}
          style={s.iconBtn}
          disabled={month >= thisMonth()}
          accessibilityLabel="Next month"
        >
          <Ionicons name="chevron-forward" size={22} color={month >= thisMonth() ? C.faint : C.primary} />
        </Pressable>
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.primary} /></View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="lock-closed-outline" size={36} color={C.faint} />
          <Text style={s.errText}>{error}</Text>
        </View>
      ) : (
        <FlatList
          data={data?.rows || []}
          keyExtractor={(r) => r.userId}
          renderItem={renderRow}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(month); }} />}
          ListHeaderComponent={
            <View style={s.summary}>
              <View style={s.sumRow}>
                <Sum label="Employees" value={String(totals.count)} />
                <Sum label="Deductions" value={money(totals.deductions)} />
                <Sum label="Net payout" value={money(totals.net)} />
              </View>
              {data?.locked ? (
                <View style={s.lockedChip}>
                  <Ionicons name="lock-closed" size={14} color={C.green} />
                  <Text style={[s.lockedText]}>Finalised and locked</Text>
                </View>
              ) : data?.canManage ? (
                <Pressable onPress={finalise} disabled={finalising || !totals.count} style={[s.finaliseBtn, (finalising || !totals.count) && { opacity: 0.5 }]}>
                  {finalising ? <ActivityIndicator color="#FFF" /> : <Text style={s.finaliseText}>Finalise & lock {fmtMonth(month)}</Text>}
                </Pressable>
              ) : null}
              <Text style={s.hint}>Tap an employee to see the full breakdown.</Text>
            </View>
          }
          ListEmptyComponent={<Text style={s.errText}>No employees for this month.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

function Line({ label, value, red, bold }: { label: string; value: string; red?: boolean; bold?: boolean }) {
  return (
    <View style={s.line}>
      <Text style={[s.lineLabel, bold && { fontWeight: '800', color: C.text }]}>{label}</Text>
      <Text style={[s.lineVal, red && { color: C.red }, bold && { fontWeight: '900', color: C.green }]}>{value}</Text>
    </View>
  );
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.sumLabel}>{label}</Text>
      <Text style={s.sumVal} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: C.border },
  title: { flex: 1, fontSize: 22, fontWeight: '900', color: C.text },
  iconBtn: { padding: 8, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: C.border },
  monthText: { fontSize: 16, fontWeight: '800', color: C.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  errText: { color: C.muted, textAlign: 'center', fontSize: 14, marginTop: 16 },
  summary: { backgroundColor: '#FFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.border, gap: 12, marginBottom: 4 },
  sumRow: { flexDirection: 'row', gap: 10 },
  sumLabel: { fontSize: 11, fontWeight: '700', color: C.muted, textTransform: 'uppercase' },
  sumVal: { fontSize: 17, fontWeight: '900', color: C.text, marginTop: 2 },
  lockedChip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  lockedText: { color: C.green, fontWeight: '800', fontSize: 12 },
  finaliseBtn: { backgroundColor: C.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  finaliseText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  hint: { fontSize: 12, color: C.faint },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 15, fontWeight: '800', color: C.text },
  sub: { fontSize: 12, color: C.muted, marginTop: 2 },
  net: { fontSize: 16, fontWeight: '900', color: C.green },
  warn: { marginTop: 8, fontSize: 12, fontWeight: '700', color: C.amber },
  breakdown: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  lineLabel: { fontSize: 13, color: C.muted },
  lineVal: { fontSize: 13, fontWeight: '700', color: C.text },
  divider: { height: 1, backgroundColor: C.border, marginVertical: 6 },
});
