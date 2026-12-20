import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { Btn, C, Sheet, StateView, ui, ymd } from './ui';

interface Shift { id: string; name: string; startTime?: string; endTime?: string }
interface Cell { shiftId: string | null; isOff: boolean; source?: string }
interface Row {
  userId: string;
  fullName: string;
  role?: string;
  defaultShiftId?: string | null;
  weekly?: any;
  cells: Record<string, Cell | undefined>;
}
interface Roster { dates: string[]; shifts: Shift[]; rows: Row[] }

type Edit = { shiftId: string | null; isOff: boolean } | 'default';

const hm = (t?: string) => (t ? String(t).slice(0, 5) : '');
const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (s: string, n: number) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const weekday = (s: string) => parseYmd(s).toLocaleDateString('en-IN', { weekday: 'short' });
const dayMonth = (s: string) => { const d = parseYmd(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const shortName = (name?: string) => {
  const n = String(name || '').trim();
  if (!n) return '—';
  if (n.length <= 4) return n;
  const words = n.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join('') : n.slice(0, 3)).toUpperCase().slice(0, 4);
};

export default function MyShiftPanel({ canPlan }: { canPlan?: boolean }) {
  const { user } = useAuth();
  const today = ymd(new Date());
  const [from, setFrom] = useState(today);
  const [data, setData] = useState<Roster | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [picker, setPicker] = useState<{ row: Row; date: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/hr/roster?days=7&from=${encodeURIComponent(from)}`);
      setData({ dates: res?.dates || [], shifts: res?.shifts || [], rows: res?.rows || [] });
    } catch (e: any) {
      setError(e?.message || 'Could not load roster');
    } finally {
      setLoading(false);
    }
  }, [from]);

  useEffect(() => {
    load();
  }, [load]);

  const shiftById = useMemo(() => {
    const m: Record<string, Shift> = {};
    (data?.shifts || []).forEach((s) => (m[s.id] = s));
    return m;
  }, [data]);

  const myRow = useMemo(() => {
    const rows = data?.rows || [];
    return rows.find((r) => String(r.userId) === String(user?.id)) || rows[0] || null;
  }, [data, user?.id]);

  const editCount = Object.keys(edits).length;

  const effective = (row: Row, date: string): { shiftId: string | null; isOff: boolean; edited: boolean } => {
    const e = edits[`${row.userId}|${date}`];
    if (e && e !== 'default') return { ...e, edited: true };
    if (e === 'default') return { shiftId: row.defaultShiftId || null, isOff: false, edited: true };
    const c = row.cells?.[date];
    if (c) return { shiftId: c.shiftId, isOff: !!c.isOff, edited: false };
    return { shiftId: row.defaultShiftId || null, isOff: false, edited: false };
  };

  const changeWeek = (dir: number) => {
    const go = () => {
      setEdits({});
      setFrom((f) => (dir === 0 ? today : addDays(f, 7 * dir)));
    };
    if (editCount > 0) {
      Alert.alert('Unsaved changes', 'Discard your roster changes for this week?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: go },
      ]);
    } else go();
  };

  const choose = (edit: Edit) => {
    if (!picker) return;
    const key = `${picker.row.userId}|${picker.date}`;
    setEdits((prev) => ({ ...prev, [key]: edit }));
    setPicker(null);
  };

  const save = async () => {
    const roster: { userId: string; date: string; shiftId: string | null; isOff: boolean }[] = [];
    const clear: { userId: string; date: string }[] = [];
    Object.entries(edits).forEach(([key, e]) => {
      const [userId, date] = key.split('|');
      if (e === 'default') clear.push({ userId, date });
      else roster.push({ userId, date, shiftId: e.isOff ? null : e.shiftId, isOff: e.isOff });
    });
    setSaving(true);
    try {
      await api.put('/hr/roster', { roster, clear });
      setEdits({});
      Alert.alert('Roster', 'Roster saved.');
      load();
    } catch (e: any) {
      Alert.alert('Roster', e?.message || 'Could not save roster');
    } finally {
      setSaving(false);
    }
  };

  const dates = data?.dates || [];
  const rangeLabel = dates.length ? `${dayMonth(dates[0])} – ${dayMonth(dates[dates.length - 1])}` : '';

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <Pressable onPress={() => changeWeek(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous week" style={ui.row}>
          <Ionicons name="chevron-back" size={18} color={C.primary} />
          <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13 }}>Prev</Text>
        </Pressable>
        <Pressable onPress={() => from !== today && changeWeek(0)} accessibilityRole="button" accessibilityLabel="Current week">
          <Text style={ui.title}>{rangeLabel || 'This week'}</Text>
        </Pressable>
        <Pressable onPress={() => changeWeek(1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Next week" style={ui.row}>
          <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13 }}>Next</Text>
          <Ionicons name="chevron-forward" size={18} color={C.primary} />
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.h}>My shift</Text>
        <StateView
          loading={loading}
          error={error}
          empty={!loading && !error && !myRow ? 'No roster available.' : null}
          onRetry={load}
        />
        {!loading && !error && myRow ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
            {dates.map((d) => {
              const c = effective(myRow, d);
              const s = c.shiftId ? shiftById[c.shiftId] : undefined;
              const isToday = d === today;
              return (
                <View
                  key={d}
                  style={{
                    width: 92,
                    borderRadius: 14,
                    padding: 10,
                    gap: 2,
                    borderWidth: 1.5,
                    borderColor: isToday ? C.primary : C.border,
                    backgroundColor: c.isOff ? C.soft : '#FFF',
                  }}
                >
                  <Text style={[ui.label, { color: isToday ? C.primary : C.muted }]}>{weekday(d).toUpperCase()}</Text>
                  <Text style={ui.title}>{dayMonth(d)}</Text>
                  {c.isOff ? (
                    <Text style={{ fontSize: 12, fontWeight: '700', color: C.amber }}>Week off</Text>
                  ) : s ? (
                    <>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: C.text }} numberOfLines={1}>
                        {s.name}
                      </Text>
                      <Text style={ui.muted}>
                        {hm(s.startTime)}–{hm(s.endTime)}
                      </Text>
                    </>
                  ) : (
                    <Text style={ui.muted}>No shift</Text>
                  )}
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {canPlan && !loading && !error && data ? (
        <View style={ui.card}>
          <View style={ui.between}>
            <Text style={ui.h}>Team roster</Text>
            {editCount > 0 ? <Text style={[ui.muted, { color: C.amber }]}>{editCount} unsaved</Text> : null}
          </View>
          <Text style={ui.helper}>Tap a cell to change the shift. WO = week off.</Text>
          {data.rows.length === 0 ? <StateView empty="No employees in roster." /> : null}
          {data.rows.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ width: 120, paddingVertical: 6 }}>
                    <Text style={ui.label}>EMPLOYEE</Text>
                  </View>
                  {dates.map((d) => (
                    <View key={d} style={{ width: 56, alignItems: 'center', paddingVertical: 6 }}>
                      <Text style={[ui.label, d === today && { color: C.primary }]}>{weekday(d).toUpperCase()}</Text>
                      <Text style={{ fontSize: 11, color: C.muted }}>{parseYmd(d).getDate()}</Text>
                    </View>
                  ))}
                </View>
                {data.rows.map((r) => (
                  <View key={r.userId} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                    <View style={{ width: 120, paddingVertical: 8, paddingRight: 6 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: C.text }} numberOfLines={1}>
                        {r.fullName}
                      </Text>
                      {r.role ? (
                        <Text style={{ fontSize: 10, color: C.faint }} numberOfLines={1}>
                          {r.role}
                        </Text>
                      ) : null}
                    </View>
                    {dates.map((d) => {
                      const c = effective(r, d);
                      const s = c.shiftId ? shiftById[c.shiftId] : undefined;
                      const label = c.isOff ? 'WO' : s ? shortName(s.name) : '—';
                      return (
                        <Pressable
                          key={d}
                          onPress={() => setPicker({ row: r, date: d })}
                          accessibilityRole="button"
                          accessibilityLabel={`${r.fullName} ${d}: ${c.isOff ? 'Week off' : s?.name || 'No shift'}`}
                          style={{ width: 56, padding: 3 }}
                        >
                          <View
                            style={{
                              flex: 1,
                              minHeight: 34,
                              borderRadius: 8,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: c.isOff ? '#FEF3C7' : s ? C.primary + '12' : C.soft,
                              borderWidth: c.edited ? 1.5 : 0,
                              borderColor: C.amber,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '800', color: c.isOff ? C.amber : s ? C.primary : C.faint }}>
                              {label}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : null}
          <View style={[ui.row, { marginTop: 4 }]}>
            {editCount > 0 ? (
              <View style={{ flex: 1 }}>
                <Btn outline label="Discard" color={C.muted} onPress={() => setEdits({})} disabled={saving} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Btn label={editCount ? `Save (${editCount})` : 'Save'} icon="save-outline" onPress={save} disabled={!editCount} loading={saving} />
            </View>
          </View>
        </View>
      ) : null}

      <Sheet
        visible={!!picker}
        title={picker ? picker.row.fullName : ''}
        subtitle={picker ? `${weekday(picker.date)}, ${dayMonth(picker.date)}` : undefined}
        onClose={() => setPicker(null)}
      >
        {(data?.shifts || []).map((s) => (
          <Pressable
            key={s.id}
            onPress={() => choose({ shiftId: s.id, isOff: false })}
            accessibilityRole="button"
            accessibilityLabel={s.name}
            style={[ui.between, { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border }]}
          >
            <View style={ui.row}>
              <Ionicons name="time-outline" size={18} color={C.primary} />
              <Text style={ui.title}>{s.name}</Text>
            </View>
            <Text style={ui.muted}>
              {hm(s.startTime)}–{hm(s.endTime)}
            </Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => choose({ shiftId: null, isOff: true })}
          accessibilityRole="button"
          accessibilityLabel="Week off"
          style={[ui.row, { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.amber + '66', backgroundColor: '#FFFBEB' }]}
        >
          <Ionicons name="bed-outline" size={18} color={C.amber} />
          <Text style={[ui.title, { color: C.amber }]}>Week off</Text>
        </Pressable>
        <Pressable
          onPress={() => choose('default')}
          accessibilityRole="button"
          accessibilityLabel="Use default"
          style={[ui.row, { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.soft }]}
        >
          <Ionicons name="refresh-outline" size={18} color={C.muted} />
          <View style={{ flex: 1 }}>
            <Text style={ui.title}>Use default</Text>
            <Text style={ui.muted}>Remove the override and follow the employee&apos;s default schedule</Text>
          </View>
        </Pressable>
      </Sheet>
    </View>
  );
}
