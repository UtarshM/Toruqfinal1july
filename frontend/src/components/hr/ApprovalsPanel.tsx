import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { Btn, C, fmtDate, money, Segmented, Sheet, StateView, ui } from './ui';
import { Advance, fmtMonth } from './AdvancePanel';
import { KIND_LABEL, OutdoorReq } from './OutdoorPanel';

type Seg = 'leaves' | 'outdoor' | 'advances';

const nextMonth = () => {
  const d = new Date();
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
};

export default function ApprovalsPanel({ isHrAdmin = false }: { isHrAdmin?: boolean }) {
  const [seg, setSeg] = useState<Seg>('leaves');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Reject (with remarks) sheet for outdoor / advances
  const [rejectFor, setRejectFor] = useState<{ id: string; kind: 'outdoor' | 'advances'; title: string } | null>(null);
  const [remarks, setRemarks] = useState('');

  // Approve advance sheet
  const [approveAdv, setApproveAdv] = useState<Advance | null>(null);
  const [aAmount, setAAmount] = useState('');
  const [aMonths, setAMonths] = useState('');
  const [aStart, setAStart] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setItems([]);
    try {
      if (seg === 'leaves') {
        const res = await api.get('/hr/leaves?status=pending');
        setItems(res?.items || []);
      } else if (seg === 'outdoor') {
        const res = await api.get('/hr/outdoor?all=1&status=pending');
        setItems(res?.items || []);
      } else {
        const res = await api.get('/hr/advances?all=1');
        setItems((res?.items || []).filter((a: Advance) => a.status === 'pending'));
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load requests');
    } finally {
      setLoading(false);
    }
  }, [seg]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (id: string, fn: () => Promise<any>, okMsg: string) => {
    setBusyId(id);
    try {
      await fn();
      setItems((prev) => prev.filter((x) => x.id !== id));
      Alert.alert('Done', okMsg);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Action failed');
      load();
    } finally {
      setBusyId(null);
    }
  };

  // ---- Leaves ----
  const decideLeave = (l: any, approve: boolean) => {
    const go = () =>
      run(l.id, () => api.put(`/hr/leaves/${l.id}`, { status: approve ? 'Approved' : 'Rejected' }), approve ? 'Leave approved' : 'Leave rejected');
    if (approve) return go();
    Alert.alert('Reject leave?', `Reject ${l.user?.fullName || 'this'} leave request?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: go },
    ]);
  };

  // ---- Outdoor ----
  const approveOutdoor = (r: OutdoorReq) =>
    run(r.id, () => api.patch('/hr/outdoor', { id: r.id, action: 'approve', remarks: '' }), 'Outdoor request approved');

  // ---- Reject with remarks (outdoor / advances) ----
  const confirmReject = () => {
    if (!rejectFor) return;
    const target = rejectFor;
    Alert.alert('Reject request?', `This will reject: ${target.title}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: () => {
          setRejectFor(null);
          const path = target.kind === 'outdoor' ? '/hr/outdoor' : '/hr/advances';
          run(target.id, () => api.patch(path, { id: target.id, action: 'reject', remarks: remarks.trim() }), 'Request rejected');
        },
      },
    ]);
  };

  const openReject = (id: string, kind: 'outdoor' | 'advances', title: string) => {
    setRemarks('');
    setRejectFor({ id, kind, title });
  };

  // ---- Advances ----
  const openApproveAdv = (a: Advance) => {
    setAAmount(String(Math.round(Number(a.amount) || 0)));
    setAMonths(String(a.months || 1));
    setAStart(a.startMonth && /^\d{4}-\d{2}$/.test(a.startMonth) ? a.startMonth : nextMonth());
    setApproveAdv(a);
  };

  const submitApproveAdv = () => {
    if (!approveAdv) return;
    const a = approveAdv;
    const amount = Number(aAmount);
    const months = Number(aMonths);
    const maxM = a.kind === 'loan' ? 24 : 3;
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert('Approve', 'Enter a valid amount.');
    if (!Number.isInteger(months) || months < 1 || months > maxM) return Alert.alert('Approve', `Months must be between 1 and ${maxM}.`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(aStart)) return Alert.alert('Approve', 'Start month must be YYYY-MM.');
    setApproveAdv(null);
    run(a.id, () => api.patch('/hr/advances', { id: a.id, action: 'approve', amount, months, startMonth: aStart }), 'Approved');
  };

  const segs: { id: Seg; label: string }[] = [
    { id: 'leaves', label: 'Leaves' },
    { id: 'outdoor', label: 'Outdoor' },
    ...(isHrAdmin ? [{ id: 'advances' as Seg, label: 'Advances' }] : []),
  ];

  const actionRow = (id: string, onApprove: () => void, onReject: () => void) => (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
      <View style={{ flex: 1 }}>
        <Btn small outline color={C.red} icon="close" label="Reject" onPress={onReject} disabled={busyId === id} />
      </View>
      <View style={{ flex: 1 }}>
        <Btn small color={C.green} icon="checkmark" label="Approve" onPress={onApprove} loading={busyId === id} />
      </View>
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <Text style={ui.h}>Pending approvals</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh approvals">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>
      <Segmented<Seg> options={segs} value={seg} onChange={setSeg} />

      {loading ? (
        <StateView loading />
      ) : error ? (
        <StateView error={error} onRetry={load} />
      ) : items.length === 0 ? (
        <StateView empty="Nothing pending. All caught up!" />
      ) : seg === 'leaves' ? (
        items.map((l) => (
          <View key={l.id} style={ui.card}>
            <Text style={ui.title}>{l.user?.fullName || 'Employee'}</Text>
            <Text style={[ui.muted, { color: C.text }]}>
              {l.type} · {l.days} day{Number(l.days) === 1 ? '' : 's'}
            </Text>
            <Text style={ui.muted}>
              {fmtDate(l.startDate)} → {fmtDate(l.endDate)}
            </Text>
            {l.reason ? <Text style={ui.muted}>{l.reason}</Text> : null}
            {actionRow(l.id, () => decideLeave(l, true), () => decideLeave(l, false))}
          </View>
        ))
      ) : seg === 'outdoor' ? (
        (items as OutdoorReq[]).map((r) => (
          <View key={r.id} style={ui.card}>
            <View style={ui.between}>
              <Text style={ui.title}>{r.userName || 'Employee'}</Text>
              <Text style={[ui.muted, { fontWeight: '700' }]}>{KIND_LABEL[r.kind] || r.kind}</Text>
            </View>
            <Text style={ui.muted}>
              {fmtDate(r.date)} · {r.fromTime}–{r.toTime}
            </Text>
            <Text style={[ui.muted, { color: C.text }]}>{r.place}</Text>
            {r.purpose ? <Text style={ui.muted}>{r.purpose}</Text> : null}
            {actionRow(r.id, () => approveOutdoor(r), () => openReject(r.id, 'outdoor', `${r.userName || 'Employee'} – ${KIND_LABEL[r.kind] || r.kind}`))}
          </View>
        ))
      ) : (
        (items as Advance[]).map((a) => (
          <View key={a.id} style={ui.card}>
            <View style={ui.between}>
              <Text style={ui.title}>{a.userName || 'Employee'}</Text>
              <Text style={[ui.title, { color: C.primary }]}>{money(a.amount)}</Text>
            </View>
            <Text style={ui.muted}>
              {a.kind === 'loan' ? `Loan · ${a.months || '?'} months` : 'Salary advance'} · {fmtDate(a.createdAt)}
            </Text>
            {a.reason ? <Text style={ui.muted}>{a.reason}</Text> : null}
            {actionRow(a.id, () => openApproveAdv(a), () => openReject(a.id, 'advances', `${a.userName || 'Employee'} – ${money(a.amount)}`))}
          </View>
        ))
      )}

      <Sheet visible={!!rejectFor} title="Reject request" subtitle={rejectFor?.title} onClose={() => setRejectFor(null)}>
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
        title={approveAdv?.kind === 'loan' ? 'Approve loan' : 'Approve salary advance'}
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
        <Text style={ui.label}>MONTHS ({approveAdv?.kind === 'loan' ? '1–24' : '1–3'})</Text>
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
