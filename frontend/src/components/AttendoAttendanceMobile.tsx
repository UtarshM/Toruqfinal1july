import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../utils/api';

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  FD: { bg: '#ECFDF5', text: '#047857' },
  HD: { bg: '#FFFBEB', text: '#B45309' },
  A: { bg: '#FFF1F2', text: '#BE123C' },
  L1: { bg: '#F5F3FF', text: '#6D28D9' },
  WO: { bg: '#F1F5F9', text: '#475569' },
  H: { bg: '#F0F9FF', text: '#0369A1' },
};

export default function AttendoAttendanceMobile() {
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<any>(null);
  const [viewMode, setViewMode] = useState<'quick' | 'muster'>('quick');
  const [quickFilter, setQuickFilter] = useState<'checked_in' | 'not_in' | 'time_off'>('checked_in');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/hr/attendance/report');
      if (res?.success) setReport(res);
    } catch (e) {
      console.warn('Mobile Attendo load failed', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  if (loading && !report) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="small" color="#1D4ED8" />
        <Text style={styles.mutedText}>Loading attendance summary...</Text>
      </View>
    );
  }

  const kpis = report?.kpis || {
    totalEmployees: 0,
    currentlyWorking: 0,
    onBreak: 0,
    timeOff: 0,
    checkedIn: 0,
    notInYet: 0,
  };
  const canManage = Boolean(report?.meta?.canManage);
  const quickRows = (report?.quickRows || []).filter((r: any) => {
    if (quickFilter === 'time_off') return r.hasLeave || r.status === 'L1';
    if (quickFilter === 'checked_in') return !(r.hasLeave || r.status === 'L1') && (r.punches?.length > 0 || r.firstPunch !== '-');
    return !(r.hasLeave || r.status === 'L1') && (!r.punches?.length && r.firstPunch === '-');
  });

  const musterRows = report?.musterRows || [];
  const myMuster = musterRows[0];

  return (
    <View style={styles.container}>
      {/* Header + Refresh */}
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>
          {canManage ? 'Team Attendance (Attendo)' : 'My Attendance & Muster'}
        </Text>
        <Pressable onPress={loadReport} style={styles.refreshBtn}>
          <Ionicons name="refresh" size={14} color="#1D4ED8" />
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </View>

      {/* Top KPI Cards */}
      {canManage ? (
        <View style={styles.kpiGrid}>
          <View style={[styles.kpiCard, { borderColor: '#BFDBFE' }]}>
            <Text style={styles.kpiLabel}>Total</Text>
            <Text style={[styles.kpiValue, { color: '#1D4ED8' }]}>{kpis.totalEmployees}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#A7F3D0' }]}>
            <Text style={styles.kpiLabel}>Working</Text>
            <Text style={[styles.kpiValue, { color: '#047857' }]}>{kpis.currentlyWorking}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#FDE68A' }]}>
            <Text style={styles.kpiLabel}>On Break</Text>
            <Text style={[styles.kpiValue, { color: '#B45309' }]}>{kpis.onBreak}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#FECDD3' }]}>
            <Text style={styles.kpiLabel}>Not In</Text>
            <Text style={[styles.kpiValue, { color: '#BE123C' }]}>{kpis.notInYet}</Text>
          </View>
        </View>
      ) : myMuster ? (
        <View style={styles.kpiGrid}>
          <View style={[styles.kpiCard, { borderColor: '#A7F3D0' }]}>
            <Text style={styles.kpiLabel}>Full Days</Text>
            <Text style={[styles.kpiValue, { color: '#047857' }]}>{myMuster.summary.fullDays}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#FDE68A' }]}>
            <Text style={styles.kpiLabel}>Half Days</Text>
            <Text style={[styles.kpiValue, { color: '#B45309' }]}>{myMuster.summary.halfDays}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#FECDD3' }]}>
            <Text style={styles.kpiLabel}>Absent</Text>
            <Text style={[styles.kpiValue, { color: '#BE123C' }]}>{myMuster.summary.absentDays}</Text>
          </View>
          <View style={[styles.kpiCard, { borderColor: '#DDD6FE' }]}>
            <Text style={styles.kpiLabel}>Leaves</Text>
            <Text style={[styles.kpiValue, { color: '#6D28D9' }]}>{myMuster.summary.leavesCount}</Text>
          </View>
        </View>
      ) : null}

      {/* Mode Switcher */}
      <View style={styles.modeRow}>
        <Pressable
          style={[styles.modeBtn, viewMode === 'quick' && styles.modeBtnActive]}
          onPress={() => setViewMode('quick')}
        >
          <Text style={[styles.modeText, viewMode === 'quick' && styles.modeTextActive]}>
            {canManage ? 'Quick Attendance' : "Today's Punches"}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.modeBtn, viewMode === 'muster' && styles.modeBtnActive]}
          onPress={() => setViewMode('muster')}
        >
          <Text style={[styles.modeText, viewMode === 'muster' && styles.modeTextActive]}>
            Monthly Muster
          </Text>
        </Pressable>
      </View>

      {viewMode === 'quick' ? (
        <View style={{ gap: 8 }}>
          {canManage && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {[
                { id: 'checked_in', label: `Checked In (${kpis.checkedIn})` },
                { id: 'not_in', label: `Not in Yet (${kpis.notInYet})` },
                { id: 'time_off', label: `Time Off (${kpis.timeOff})` },
              ].map((f) => (
                <Pressable
                  key={f.id}
                  style={[styles.filterPill, quickFilter === f.id && styles.filterPillActive]}
                  onPress={() => setQuickFilter(f.id as any)}
                >
                  <Text style={[styles.filterPillText, quickFilter === f.id && styles.filterPillTextActive]}>
                    {f.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          {(canManage ? quickRows : report?.quickRows || []).map((r: any) => {
            const badge = STATUS_COLORS[r.status] || { bg: '#F1F5F9', text: '#334155' };
            return (
              <View key={r.userId} style={styles.empCard}>
                <View style={styles.empTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.empName}>{r.fullName}</Text>
                    <Text style={styles.empRole}>{r.role}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: badge.text }]}>{r.status}</Text>
                  </View>
                </View>
                <View style={styles.metricsRow}>
                  <Text style={styles.metricItem}>In: {r.firstPunch}</Text>
                  <Text style={styles.metricItem}>Out: {r.lastPunch}</Text>
                  <Text style={styles.metricItem}>Work: {r.workingHours}</Text>
                  <Text style={styles.metricItem}>Break: {r.breakHours}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {musterRows.map((r: any) => (
            <View key={r.userId} style={styles.empCard}>
              <View style={styles.empTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.empName}>{r.fullName}</Text>
                  <Text style={styles.empRole}>{r.role}</Text>
                </View>
              </View>
              <View style={styles.metricsRow}>
                <Text style={[styles.metricItem, { color: '#047857' }]}>FD: {r.summary.fullDays}</Text>
                <Text style={[styles.metricItem, { color: '#B45309' }]}>HD: {r.summary.halfDays}</Text>
                <Text style={[styles.metricItem, { color: '#BE123C' }]}>A: {r.summary.absentDays}</Text>
                <Text style={[styles.metricItem, { color: '#475569' }]}>WO: {r.summary.weekOffs}</Text>
                <Text style={[styles.metricItem, { color: '#6D28D9' }]}>L: {r.summary.leavesCount}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  center: { padding: 16, alignItems: 'center', gap: 6 },
  mutedText: { fontSize: 12, color: '#64748B' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#EFF6FF' },
  refreshText: { fontSize: 11, fontWeight: '700', color: '#1D4ED8' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kpiCard: { flex: 1, minWidth: '22%', backgroundColor: '#F8FAFC', borderWidth: 1, borderRadius: 10, padding: 8 },
  kpiLabel: { fontSize: 10, fontWeight: '600', color: '#64748B' },
  kpiValue: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  modeRow: { flexDirection: 'row', gap: 6 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#F1F5F9', alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#1D4ED8' },
  modeText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  modeTextActive: { color: '#FFFFFF' },
  filterRow: { gap: 6 },
  filterPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' },
  filterPillActive: { backgroundColor: '#EFF6FF', borderColor: '#2563EB' },
  filterPillText: { fontSize: 11, fontWeight: '600', color: '#475569' },
  filterPillTextActive: { color: '#1D4ED8', fontWeight: '800' },
  empCard: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, gap: 6 },
  empTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  empName: { fontSize: 12, fontWeight: '800', color: '#0F172A', textTransform: 'uppercase' },
  empRole: { fontSize: 10, fontWeight: '600', color: '#64748B', textTransform: 'uppercase' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricItem: { fontSize: 11, fontWeight: '600', color: '#334155' },
});
