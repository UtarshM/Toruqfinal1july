import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import DatePickerSelector from '../DatePickerSelector';
import { Btn, C, fmtDate, isHm, isYmd, StateView, ui, ymd } from './ui';

export interface Correction {
  id: string;
  date: string;
  swipeType: string;
  time: string;
  reason: string;
  status: string;
  remarks?: string | null;
}

const MISSED: { id: string; label: string }[] = [
  { id: 'punch_in', label: 'Punch In' },
  { id: 'punch_out', label: 'Punch Out' },
  { id: 'lunch_out', label: 'Lunch Out' },
  { id: 'lunch_in', label: 'Lunch In' },
];

const LABEL: Record<string, string> = Object.fromEntries(MISSED.map((m) => [m.id, m.label]));

const STATUS: Record<string, { color: string; label: string }> = {
  pending: { color: C.amber, label: 'Pending' },
  l1_approved: { color: '#0284C7', label: 'Manager approved' },
  approved: { color: C.green, label: 'Approved' },
  rejected: { color: C.red, label: 'Rejected' },
};

export function CorrectionStatus({ status }: { status?: string }) {
  const s = STATUS[String(status || '').toLowerCase()] || { color: C.muted, label: status || '—' };
  return (
    <View style={[ui.chip, { backgroundColor: s.color + '1A' }]}>
      <Text style={[ui.chipText, { color: s.color }]}>{s.label}</Text>
    </View>
  );
}

/** `missedDate`: opened from the "No punch-out" notice, so the day and Punch Out are already chosen. */
export default function CorrectionsPanel({ missedDate }: { missedDate?: string }) {
  const [date, setDate] = useState(missedDate || ymd(new Date()));
  const [swipeType, setSwipeType] = useState(missedDate ? 'punch_out' : 'punch_in');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [items, setItems] = useState<Correction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.get('/hr/corrections');
      setItems(res?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (!isYmd(date)) return Alert.alert('Missed punch', 'Pick a valid date.');
    if (date > ymd(new Date())) return Alert.alert('Missed punch', 'Date cannot be in the future.');
    if (!isHm(time)) return Alert.alert('Missed punch', 'Enter the time as HH:MM in 24-hour format, e.g. 09:30 or 18:45.');
    if (!reason.trim()) return Alert.alert('Missed punch', 'Please enter a reason.');
    setSaving(true);
    try {
      await api.post('/hr/corrections', { date, swipeType, time, reason: reason.trim() });
      setTime('');
      setReason('');
      Alert.alert('Submitted', 'Your missed punch request was sent for approval.');
      load();
    } catch (e: any) {
      Alert.alert('Could not submit', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const onTime = (t: string) => {
    const digits = t.replace(/[^0-9]/g, '').slice(0, 4);
    setTime(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.card}>
        <Text style={ui.h}>Request a missed punch</Text>
        <Text style={ui.helper}>Forgot to punch? Tell us when — your manager / HR will approve it.</Text>

        <DatePickerSelector label="DATE" value={date} onChange={setDate} maxYear={new Date().getFullYear()} />

        <Text style={ui.label}>WHAT WAS MISSED</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MISSED.map((m) => {
            const on = m.id === swipeType;
            return (
              <Pressable
                key={m.id}
                onPress={() => setSwipeType(m.id)}
                style={[
                  ui.chip,
                  { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1.5 },
                  on ? { backgroundColor: C.primary, borderColor: C.primary } : { backgroundColor: '#FFF', borderColor: C.border },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={m.label}
              >
                <Text style={[ui.chipText, { fontSize: 13, color: on ? '#FFF' : C.text }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={ui.label}>TIME (24H, HH:MM)</Text>
        <TextInput
          style={ui.input}
          value={time}
          onChangeText={onTime}
          placeholder="09:30"
          placeholderTextColor={C.faint}
          keyboardType="number-pad"
          maxLength={5}
          accessibilityLabel="Time, 24 hour HH:MM"
        />
        {time.length === 5 && !isHm(time) ? <Text style={[ui.helper, { color: C.red }]}>Use a valid 24-hour time, e.g. 18:45</Text> : null}

        <Text style={ui.label}>REASON</Text>
        <TextInput
          style={[ui.input, { minHeight: 70, textAlignVertical: 'top' }]}
          value={reason}
          onChangeText={setReason}
          placeholder="e.g. Phone battery was dead"
          placeholderTextColor={C.faint}
          multiline
          accessibilityLabel="Reason"
        />
        <Btn label="Submit request" icon="send-outline" onPress={submit} loading={saving} />
      </View>

      <View style={ui.between}>
        <Text style={ui.h}>My requests</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh requests">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>

      {loading || error || items.length === 0 ? (
        <StateView loading={loading} error={error} empty="No missed punch requests yet." onRetry={load} />
      ) : (
        items.map((c) => (
          <View key={c.id} style={ui.card}>
            <View style={ui.between}>
              <Text style={ui.title}>Missed {LABEL[c.swipeType] || c.swipeType}</Text>
              <CorrectionStatus status={c.status} />
            </View>
            <Text style={[ui.muted, { color: C.text }]}>
              {fmtDate(c.date)} at {c.time}
            </Text>
            {c.reason ? <Text style={ui.muted}>{c.reason}</Text> : null}
            {c.remarks ? <Text style={[ui.muted, { fontStyle: 'italic' }]}>Remarks: {c.remarks}</Text> : null}
          </View>
        ))
      )}
    </View>
  );
}
