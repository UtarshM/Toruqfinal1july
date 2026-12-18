import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { Btn, C, fmtDate, money, Sheet, StateView, ui } from './ui';
import { fmtMonth } from './AdvancePanel';

type Kind = 'leave' | 'outdoor' | 'advance' | 'correction';
type Filter = 'all' | Kind;

export interface ApprovalItem {
  kind: Kind;
  id: string;
  userId: string;
  userName: string;
  title: string;
  details: string;
  status: string;
  level: string;
  createdAt: string;
  amount?: number;
  months?: number;
  advanceKind?: string;
}

const KIND: Record<Kind, { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  leave: { label: 'Leave', icon: 'calendar-outline', color: C.green },
  outdoor: { label: 'Outdoor', icon: 'car-outline', color: C.primary },
  advance: { label: 'Advance', icon: 'wallet-outline', color: C.amber },
  correction: { label: 'Missed punch', icon: 'finger-print', color: '#7C3AED' },
};

const nextMonth = () => {
  const d = new Date();
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
};

const doneMessage = (res: any, approve: boolean) => {
  const st = String(res?.status || '').toLowerCase();
  if (st === 'l1_approved') return 'Sent to HR for final approval';
  if (st === 'approved') return 'Approved';
  if (st === 'rejected') return 'Rejected';
  return res?.status ? `Status: ${res.status}` : approve ? 'Approved' : 'Rejected';
};

// isHrAdmin kept for API compatibility; the server decides what each approver can see.
export default function ApprovalsPanel(_props: { isHrAdmin?: boolean }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [twoLevel, setTwoLevel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [rejectFor, setRejectFor] = useState<ApprovalItem | null>(null);
  const [remarks, setRemarks] = useState('');

  const [approveAdv, setApproveAdv] = useState<ApprovalItem | null>(null);
  const [aAmount, setAAmount] = useState('');
  const [aMonths, setAMonths] = useState('');
  const [aStart, setAStart] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.get('/hr/approvals');
      setItems(res?.items || []);
      setTwoLevel(!!res?.twoLevel);
    } catch (e: any) {
      setError(e?.message || 'Could not load requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: items.length, leave: 0, outdoor: 0, advance: 0, correction: 0 };
    for (const i of items) c[i.kind] = (c[i.kind] || 0) + 1;
    return c;
  }, [items]);

  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter);

  const run = async (item: ApprovalItem, fn: () => Promise<any>, approve: boolean) => {
    const key = `${item.kind}:${item.id}`;
    setBusyId(key);
    try {
      const res = await fn();
      setItems((prev) => prev.filter((x) => !(x.kind === item.kind && x.id === item.id)));
      Alert.alert('Done', doneMessage(res, approve));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Action failed');
      load();
    } finally {
      setBusyId(null);
    }
  };

  const approve = (item: ApprovalItem) => {
    if (item.kind === 'advance') {
      setAAmount(String(Math.round(Number(item.amount) || 0)));
      setAMonths(String(item.months || 1));
      setAStart(nextMonth());
      setApproveAdv(item);
      return;
    }
    run(item, () => api.patch('/hr/approvals', { kind: item.kind, id: item.id, action: 'approve', remarks: '' }), true);
  };

  const openReject = (item: ApprovalItem) => {
    setRemarks('');
    setRejectFor(item);
  };

  const confirmReject = () => {
    if (!rejectFor) return;
    const target = rejectFor;
    Alert.alert('Reject request?', `This will reject: ${target.userName} – ${target.title}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: () => {
          setRejectFor(null);
          const r = remarks.trim();
          run(
            target,
            () =>
              target.kind === 'advance'
                ? api.patch('/hr/advances', { id: target.id, action: 'reject', remarks: r })
                : api.patch('/hr/approvals', { kind: target.kind, id: target.id, action: 'reject', remarks: r }),
            false
          );
        },
      },
    ]);
  };

  const submitApproveAdv = () => {
    if (!approveAdv) return;
    const a = approveAdv;
    const amount = Number(aAmount);
    const months = Number(aMonths);
    const maxM = a.advanceKind === 'loan' ? 24 : 3;
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Approve', 'Enter a valid amount.');
    if (!Number.isInteger(months) || months < 1 || months > maxM) return Alert.alert('Approve', `Months must be between 1 and ${maxM}.`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(aStart)) return Alert.alert('Approve', 'Start month must be YYYY-MM.');
    setApproveAdv(null);
    run(a, () => api.patch('/hr/advances', { id: a.id, action: 'approve', amount, months, startMonth: aStart }), true);
  };

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'leave', label: 'Leave' },
    { id: 'outdoor', label: 'Outdoor' },
    { id: 'advance', label: 'Advance' },
    { id: 'correction', label: 'Missed punch' },
  ];

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <View>
          <Text style={ui.h}>Pending approvals</Text>
          {twoLevel ? <Text style={ui.muted}>Two-level approval: manager (L1) then HR (L2)</Text> : null}
        </View>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh approvals">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {filters.map((f) => {
          const on = f.id === filter;
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[
                ui.chip,
                { borderWidth: 1, paddingVertical: 7, paddingHorizontal: 12 },
                on ? { backgroundColor: C.primary, borderColor: C.primary } : { backgroundColor: '#FFF', borderColor: C.border },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${f.label}, ${counts[f.id]} pending`}
            >
              <Text style={[ui.chipText, { fontSize: 12, color: on ? '#FFF' : C.text }]}>
                {f.label} ({counts[f.id]})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <StateView loading />
      ) : error ? (
        <StateView error={error} onRetry={load} />
      ) : shown.length === 0 ? (
        <StateView empty="Nothing pending. All caught up!" />
      ) : (
        shown.map((item) => {
          const k = KIND[item.kind] || { label: item.kind, icon: 'document-text-outline' as const, color: C.muted };
          const key = `${item.kind}:${item.id}`;
          const waitingHr = String(item.status || '').toLowerCase().startsWith('l1');
          return (
            <View key={key} style={ui.card}>
              <View style={ui.row}>
                <View style={{ width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: k.color + '1A' }}>
                  <Ionicons name={k.icon} size={18} color={k.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={ui.title} numberOfLines={1}>
                    {item.userName || 'Employee'}
                  </Text>
                  <Text style={ui.muted}>
                    {k.label} · {fmtDate(item.createdAt)}
                  </Text>
                </View>
                <View style={[ui.chip, { backgroundColor: (waitingHr ? '#0284C7' : C.amber) + '1A' }]}>
                  <Text style={[ui.chipText, { color: waitingHr ? '#0284C7' : C.amber }]}>{item.level}</Text>
                </View>
              </View>
              <Text style={[ui.title, { fontWeight: '600' }]}>{item.title}</Text>
              {item.details ? <Text style={ui.muted}>{item.details}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <View style={{ flex: 1 }}>
                  <Btn small outline color={C.red} icon="close" label="Reject" onPress={() => openReject(item)} disabled={busyId === key} />
                </View>
                <View style={{ flex: 1 }}>
                  <Btn small color={C.green} icon="checkmark" label="Approve" onPress={() => approve(item)} loading={busyId === key} />
                </View>
              </View>
            </View>
          );
        })
      )}

      <Sheet
        visible={!!rejectFor}
        title="Reject request"
        subtitle={rejectFor ? `${rejectFor.userName} – ${rejectFor.title}` : undefined}
        onClose={() => setRejectFor(null)}
      >
        <Text style={ui.label}>REMARKS (OPTIONAL)</Text>
        <TextInput
          style={[ui.input, { minHeight: 70, textAlignVertical: 'top' }]}
          value={remarks}
          onChangeText={setRemarks}
          placeholder="Reason for rejection"
          placeholderTextColor={C.faint}
          multiline
          accessibilityLabel="Rejection remarks"
        />
        <Btn label="Reject" color={C.red} icon="close-circle-outline" onPress={confirmReject} />
      </Sheet>

      <Sheet
        visible={!!approveAdv}
        title={approveAdv?.advanceKind === 'loan' ? 'Approve loan' : 'Approve salary advance'}
        subtitle={approveAdv ? `${approveAdv.userName || 'Employee'} requested ${money(approveAdv.amount)}` : undefined}
        onClose={() => setApproveAdv(null)}
      >
        <Text style={ui.label}>AMOUNT (₹)</Text>
        <TextInput
          style={ui.input}
          value={aAmount}
          onChangeText={(t) => setAAmount(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          accessibilityLabel="Approved amount"
        />
        <Text style={ui.label}>MONTHS ({approveAdv?.advanceKind === 'loan' ? '1–24' : '1–3'})</Text>
        <TextInput
          style={ui.input}
          value={aMonths}
          onChangeText={(t) => setAMonths(t.replace(/[^0-9]/g, '').slice(0, 2))}
          keyboardType="number-pad"
          accessibilityLabel="Recovery months"
        />
        <Text style={ui.label}>START MONTH (YYYY-MM)</Text>
        <TextInput
          style={ui.input}
          value={aStart}
          onChangeText={(t) => setAStart(t.replace(/[^0-9-]/g, '').slice(0, 7))}
          placeholder="2027-01"
          placeholderTextColor={C.faint}
          accessibilityLabel="Recovery start month, YYYY-MM"
        />
        {Number(aAmount) > 0 && Number(aMonths) > 0 ? (
          <Text style={ui.helper}>
            ≈ {money(Math.ceil(Number(aAmount) / Number(aMonths)))}/month from {fmtMonth(aStart)}
          </Text>
        ) : null}
        <Btn label="Approve" color={C.green} icon="checkmark-circle-outline" onPress={submitApproveAdv} />
      </Sheet>
    </View>
  );
}
