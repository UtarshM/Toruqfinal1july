import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import DatePickerSelector from '../DatePickerSelector';
import { Btn, C, fmtDate, isYmd, Sheet, StateView, StatusChip, ui, ymd } from './ui';

interface LeaveType { code: string; name: string; annual_quota: number; is_paid: boolean; is_active: boolean }
interface Balance { code: string; name: string; isPaid: boolean; quota: number; used: number; pending: number; remaining: number }
interface Holiday { id: string; date: string; name: string }
interface LeaveReq { id: string; type: string; startDate: string; endDate: string; days: number; status: string; reason?: string }

export default function LeavePanel() {
  const { user } = useAuth();
  const year = new Date().getFullYear();
  const today = ymd(new Date());

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [leaves, setLeaves] = useState<LeaveReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [type, setType] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bal, hol, lv] = await Promise.all([
        api.get(`/hr/leave-balance?year=${year}`),
        api.get(`/hr/holidays?year=${year}`).catch(() => ({ items: [] })),
        user?.id ? api.get(`/hr/leaves?userId=${encodeURIComponent(user.id)}`) : Promise.resolve({ items: [] }),
      ]);
      setTypes(bal?.types || []);
      setBalances(bal?.items?.[0]?.balances || []);
      setHolidays(hol?.items || []);
      setLeaves(lv?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load leave data');
    } finally {
      setLoading(false);
    }
  }, [year, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const activeTypes = useMemo(() => types.filter((t) => t.is_active !== false), [types]);
  const upcoming = useMemo(
    () => holidays.filter((h) => String(h.date).slice(0, 10) >= today).sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [holidays, today]
  );

  const openSheet = () => {
    setType(activeTypes[0]?.code || '');
    setStart(today);
    setEnd(today);
    setReason('');
    setOpen(true);
  };

  const submit = async () => {
    if (!type) return Alert.alert('Leave', 'Pick a leave type.');
    if (!isYmd(start) || !isYmd(end)) return Alert.alert('Leave', 'Pick valid start and end dates.');
    if (end < start) return Alert.alert('Leave', 'End date cannot be before start date.');
    if (!reason.trim()) return Alert.alert('Leave', 'Please enter a reason.');
    setSaving(true);
    try {
      await api.post('/hr/leaves', {
        type,
        startDate: `${start}T00:00:00.000Z`,
        endDate: `${end}T00:00:00.000Z`,
        reason: reason.trim(),
      });
      setOpen(false);
      Alert.alert('Leave applied', 'Your leave request has been sent for approval.');
      load();
    } catch (e: any) {
      Alert.alert('Could not apply', e?.message || 'Leave request failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !balances.length && !leaves.length) return <StateView loading />;
  if (error && !balances.length) return <StateView error={error} onRetry={load} />;

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <Text style={ui.h}>Leave balance {year}</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh leave data">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>

      {balances.length === 0 ? (
        <StateView empty="No leave types configured yet." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {balances.map((b) => (
            <View key={b.code} style={[ui.card, { width: '48%' }]} accessibilityLabel={`${b.name}: ${b.isPaid ? `${b.remaining} days remaining` : 'unpaid'}`}>
              <Text style={ui.title} numberOfLines={1}>{b.name}</Text>
              {b.isPaid ? (
                <>
                  <Text style={{ fontSize: 28, fontWeight: '800', color: b.remaining > 0 ? C.primary : C.red }}>{b.remaining}</Text>
                  <Text style={ui.muted}>
                    used {b.used} of {b.quota} · {b.pending} pending
                  </Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: C.amber }}>Unpaid</Text>
                  <Text style={ui.muted}>
                    used {b.used} · {b.pending} pending
                  </Text>
                </>
              )}
            </View>
          ))}
        </View>
      )}

      <Btn label="Apply leave" icon="add-circle-outline" onPress={openSheet} disabled={!activeTypes.length} />

      <View style={ui.card}>
        <Text style={ui.h}>Upcoming holidays</Text>
        {upcoming.length === 0 ? (
          <Text style={ui.muted}>No upcoming holidays this year.</Text>
        ) : (
          upcoming.map((h) => (
            <View key={h.id} style={ui.between}>
              <View style={ui.row}>
                <Ionicons name="sunny-outline" size={16} color={C.amber} />
                <Text style={ui.title}>{h.name}</Text>
              </View>
              <Text style={ui.muted}>{fmtDate(h.date)}</Text>
            </View>
          ))
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.h}>My leave requests</Text>
        {leaves.length === 0 ? (
          <Text style={ui.muted}>You have not applied for any leave yet.</Text>
        ) : (
          leaves.map((l) => (
            <View key={l.id} style={{ borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 8, gap: 2 }}>
              <View style={ui.between}>
                <Text style={ui.title}>
                  {l.type} · {l.days} day{Number(l.days) === 1 ? '' : 's'}
                </Text>
                <StatusChip status={l.status} />
              </View>
              <Text style={ui.muted}>
                {fmtDate(l.startDate)} → {fmtDate(l.endDate)}
              </Text>
              {l.reason ? <Text style={ui.muted}>{l.reason}</Text> : null}
            </View>
          ))
        )}
      </View>

      <Sheet visible={open} title="Apply leave" subtitle="Week-offs and holidays are not counted." onClose={() => setOpen(false)}>
        <Text style={ui.label}>LEAVE TYPE</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {activeTypes.map((t) => {
            const on = t.code === type;
            const bal = balances.find((b) => b.code === t.code);
            return (
              <Pressable
                key={t.code}
                onPress={() => setType(t.code)}
                style={[ui.chip, { paddingVertical: 8, borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primary : '#FFF' }]}
                accessibilityRole="radio"
                accessibilityLabel={t.name}
                accessibilityState={{ selected: on }}
              >
                <Text style={[ui.chipText, { fontSize: 12, color: on ? '#FFF' : C.text }]}>
                  {t.name}
                  {bal && bal.isPaid ? ` (${bal.remaining})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <DatePickerSelector label="Start date" value={start} onChange={(d) => { setStart(d); if (!end || end < d) setEnd(d); }} minYear={year - 1} maxYear={year + 1} />
        <DatePickerSelector label="End date" value={end} onChange={setEnd} minYear={year - 1} maxYear={year + 1} />
        <Text style={ui.label}>REASON</Text>
        <TextInput
          style={[ui.input, { minHeight: 70, textAlignVertical: 'top' }]}
          value={reason}
          onChangeText={setReason}
          placeholder="e.g. Family function"
          placeholderTextColor={C.faint}
          multiline
          accessibilityLabel="Leave reason"
        />
        <Btn label="Submit leave request" onPress={submit} loading={saving} />
      </Sheet>
    </View>
  );
}
