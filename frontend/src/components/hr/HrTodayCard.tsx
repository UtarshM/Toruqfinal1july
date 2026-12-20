import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { C, StateView, ui } from './ui';

interface Person {
  userId: string;
  fullName: string;
  role: string;
  status: string;
  firstIn: string | null;
  late: boolean;
}

interface Dashboard {
  date: string;
  holiday: string | null;
  weekOff: boolean;
  total: number;
  checkedIn: number;
  working: number;
  onBreak: number;
  outdoor: number;
  left: number;
  notIn: number;
  onLeave: number;
  late: number;
  onTime: number;
  pendingApprovals: number;
  people: Person[];
}

const STATUS: Record<string, { label: string; color: string }> = {
  working: { label: 'Working', color: C.green },
  on_break: { label: 'On break', color: C.amber },
  outdoor: { label: 'Outdoor', color: C.primary },
  left: { label: 'Left', color: C.muted },
  not_in: { label: 'Not in', color: C.red },
  on_leave: { label: 'On leave', color: '#7C3AED' },
};

const fmtTime = (v: string | null) =>
  v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase() : '';

export default function HrTodayCard({ onOpenApprovals }: { onOpenApprovals?: () => void }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<string>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.get('/hr/dashboard');
      setData(res as Dashboard);
    } catch (e: any) {
      setError(e?.message || 'Could not load today’s attendance');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const people = useMemo(() => {
    const list = data?.people || [];
    if (filter === 'all') return list;
    if (filter === 'late') return list.filter((p) => p.late);
    if (filter === 'checked') return list.filter((p) => !!p.firstIn);
    return list.filter((p) => p.status === filter);
  }, [data, filter]);

  if (!data) {
    return (
      <View style={ui.card}>
        <Text style={ui.h}>Today at a glance</Text>
        <StateView loading={loading} error={error} onRetry={load} />
      </View>
    );
  }

  const tiles: { label: string; value: string; color: string; icon: keyof typeof Ionicons.glyphMap; filter: string }[] = [
    { label: 'Checked in', value: `${data.checkedIn}/${data.total}`, color: C.green, icon: 'finger-print', filter: 'checked' },
    { label: 'Not in yet', value: String(data.notIn), color: C.red, icon: 'time-outline', filter: 'not_in' },
    { label: 'On leave', value: String(data.onLeave), color: '#7C3AED', icon: 'calendar-outline', filter: 'on_leave' },
    { label: 'Late', value: String(data.late), color: C.amber, icon: 'alarm-outline', filter: 'late' },
    { label: 'On break', value: String(data.onBreak), color: '#0284C7', icon: 'cafe-outline', filter: 'on_break' },
    { label: 'Outdoor', value: String(data.outdoor), color: C.primary, icon: 'briefcase-outline', filter: 'outdoor' },
  ];

  const filters: { id: string; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: data.people.length },
    { id: 'checked', label: 'Checked in', n: data.checkedIn },
    ...Object.entries(STATUS).map(([id, s]) => ({ id, label: s.label, n: data.people.filter((p) => p.status === id).length })),
    { id: 'late', label: 'Late', n: data.late },
  ];

  return (
    <View style={ui.card}>
      <View style={ui.between}>
        <Text style={ui.h}>Today at a glance</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh dashboard">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>

      {data.holiday || data.weekOff ? (
        <View style={[ui.row, { backgroundColor: C.amber + '1A', borderRadius: 12, padding: 10 }]}>
          <Ionicons name="sunny-outline" size={16} color={C.amber} />
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: C.amber }}>
            {data.holiday ? `Holiday today: ${data.holiday}` : 'Weekly off today'}
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tiles.map((t) => (
          <Pressable
            key={t.label}
            onPress={() => {
              setFilter(t.filter);
              setOpen(true);
            }}
            style={({ pressed }) => [
              { flexBasis: '30%', flexGrow: 1, minWidth: 90, backgroundColor: t.color + '12', borderRadius: 14, padding: 10, gap: 4 },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${t.label}: ${t.value}`}
          >
            <Ionicons name={t.icon} size={16} color={t.color} />
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.text }}>{t.value}</Text>
            <Text style={{ fontSize: 11, fontWeight: '700', color: C.muted }} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {data.pendingApprovals > 0 ? (
        <Pressable
          onPress={onOpenApprovals}
          style={({ pressed }) => [
            ui.between,
            { backgroundColor: C.primary + '0F', borderRadius: 12, padding: 12 },
            pressed && { opacity: 0.7 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${data.pendingApprovals} pending approvals`}
        >
          <View style={ui.row}>
            <Ionicons name="checkmark-done-outline" size={18} color={C.primary} />
            <Text style={[ui.title, { color: C.primary }]}>
              {data.pendingApprovals} pending approval{data.pendingApprovals === 1 ? '' : 's'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.primary} />
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={[ui.between, { paddingVertical: 4 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="Show staff list"
      >
        <Text style={[ui.title, { color: C.muted }]}>Staff ({data.people.length})</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
      </Pressable>

      {open ? (
        <View style={{ gap: 8 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {filters.map((f) => {
              const on = f.id === filter;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={[
                    ui.chip,
                    { borderWidth: 1, paddingVertical: 6 },
                    on ? { backgroundColor: C.primary, borderColor: C.primary } : { backgroundColor: '#FFF', borderColor: C.border },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[ui.chipText, { color: on ? '#FFF' : C.text }]}>
                    {f.label} · {f.n}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {people.length === 0 ? (
            <StateView empty="No one here." />
          ) : (
            people.map((p) => {
              const s = STATUS[p.status] || { label: p.status, color: C.muted };
              return (
                <View key={p.userId} style={[ui.between, { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 8 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={ui.title} numberOfLines={1}>
                      {p.fullName}
                    </Text>
                    <Text style={ui.muted} numberOfLines={1}>
                      {p.role}
                      {p.firstIn ? ` · In ${fmtTime(p.firstIn)}` : ''}
                    </Text>
                  </View>
                  <View style={[ui.row, { gap: 4 }]}>
                    {p.late ? (
                      <View style={[ui.chip, { backgroundColor: C.amber + '1A' }]}>
                        <Text style={[ui.chipText, { color: C.amber }]}>Late</Text>
                      </View>
                    ) : null}
                    <View style={[ui.chip, { backgroundColor: s.color + '1A' }]}>
                      <Text style={[ui.chipText, { color: s.color }]}>{s.label}</Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : null}
    </View>
  );
}
