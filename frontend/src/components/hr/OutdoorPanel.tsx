import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import DatePickerSelector from '../DatePickerSelector';
import { Btn, C, fmtDate, isHm, isYmd, Segmented, Sheet, StateView, StatusChip, ui, ymd } from './ui';

type Kind = 'outdoor_duty' | 'outdoor_lunch';

export interface OutdoorReq {
  id: string;
  kind: Kind;
  date: string;
  fromTime: string;
  toTime: string;
  place: string;
  purpose?: string;
  status: string;
  remarks?: string;
  userName?: string;
}

export const KIND_LABEL: Record<string, string> = { outdoor_duty: 'Out door duty', outdoor_lunch: 'Outdoor lunch' };

const maskTime = (t: string) => {
  const d = t.replace(/[^0-9]/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

export default function OutdoorPanel() {
  const [items, setItems] = useState<OutdoorReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('outdoor_duty');
  const [date, setDate] = useState('');
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');
  const [place, setPlace] = useState('');
  const [purpose, setPurpose] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/hr/outdoor');
      setItems(res?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load outdoor requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openSheet = () => {
    setKind('outdoor_duty');
    setDate(ymd(new Date()));
    setFromTime('');
    setToTime('');
    setPlace('');
    setPurpose('');
    setOpen(true);
  };

  const submit = async () => {
    if (!isYmd(date)) return Alert.alert('Outdoor', 'Pick a valid date.');
    if (!isHm(fromTime) || !isHm(toTime)) return Alert.alert('Outdoor', 'Enter times as HH:MM in 24-hour format (e.g. 14:30).');
    if (toTime <= fromTime) return Alert.alert('Outdoor', 'To time must be after From time.');
    if (!place.trim()) return Alert.alert('Outdoor', 'Please enter where you are going.');
    setSaving(true);
    try {
      await api.post('/hr/outdoor', { kind, date, fromTime, toTime, place: place.trim(), purpose: purpose.trim() });
      setOpen(false);
      Alert.alert('Request sent', 'Your outdoor request has been sent for approval.');
      load();
    } catch (e: any) {
      Alert.alert('Could not submit', e?.message || 'Request failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <Text style={ui.h}>Outdoor requests</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh outdoor requests">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>
      <Btn label="New request" icon="add-circle-outline" onPress={openSheet} />

      {loading && !items.length ? (
        <StateView loading />
      ) : error && !items.length ? (
        <StateView error={error} onRetry={load} />
      ) : items.length === 0 ? (
        <StateView empty="No outdoor requests yet." />
      ) : (
        items.map((r) => (
          <View key={r.id} style={ui.card}>
            <View style={ui.between}>
              <View style={ui.row}>
                <Ionicons name={r.kind === 'outdoor_lunch' ? 'restaurant-outline' : 'briefcase-outline'} size={16} color={C.primary} />
                <Text style={ui.title}>{KIND_LABEL[r.kind] || r.kind}</Text>
              </View>
              <StatusChip status={r.status} />
            </View>
            <Text style={ui.muted}>
              {fmtDate(r.date)} · {r.fromTime}–{r.toTime}
            </Text>
            <Text style={[ui.muted, { color: C.text }]}>{r.place}</Text>
            {r.purpose ? <Text style={ui.muted}>{r.purpose}</Text> : null}
            {r.remarks ? <Text style={ui.muted}>Remarks: {r.remarks}</Text> : null}
          </View>
        ))
      )}

      <Sheet visible={open} title="New outdoor request" onClose={() => setOpen(false)}>
        <Segmented<Kind>
          options={[
            { id: 'outdoor_duty', label: 'Out door duty' },
            { id: 'outdoor_lunch', label: 'Outdoor lunch' },
          ]}
          value={kind}
          onChange={setKind}
        />
        <DatePickerSelector label="Date" value={date} onChange={setDate} minYear={new Date().getFullYear() - 1} maxYear={new Date().getFullYear() + 1} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={ui.label}>FROM (HH:MM)</Text>
            <TextInput
              style={ui.input}
              value={fromTime}
              onChangeText={(t) => setFromTime(maskTime(t))}
              placeholder="10:00"
              placeholderTextColor={C.faint}
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel="From time, 24 hour HH:MM"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={ui.label}>TO (HH:MM)</Text>
            <TextInput
              style={ui.input}
              value={toTime}
              onChangeText={(t) => setToTime(maskTime(t))}
              placeholder="13:00"
              placeholderTextColor={C.faint}
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel="To time, 24 hour HH:MM"
            />
          </View>
        </View>
        <Text style={ui.label}>PLACE *</Text>
        <TextInput
          style={ui.input}
          value={place}
          onChangeText={setPlace}
          placeholder="e.g. Customer site – Rajkot"
          placeholderTextColor={C.faint}
          accessibilityLabel="Place"
        />
        <Text style={ui.label}>PURPOSE</Text>
        <TextInput
          style={[ui.input, { minHeight: 60, textAlignVertical: 'top' }]}
          value={purpose}
          onChangeText={setPurpose}
          placeholder="Optional"
          placeholderTextColor={C.faint}
          multiline
          accessibilityLabel="Purpose"
        />
        <Btn label="Submit request" onPress={submit} loading={saving} />
      </Sheet>
    </View>
  );
}
