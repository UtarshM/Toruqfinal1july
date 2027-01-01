import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api } from '../../utils/api';
import { syncAttendanceReminders } from '../../utils/attendanceReminders';
import { useAuth } from '../../context/AuthContext';
import { fmtDate } from './ui';
import PunchCard, { Swipe } from '../PunchCard';
import {
  AttendancePermission,
  distanceM,
  getCachedPermission,
  getLastFix,
  getLocationFix,
  loadAttendancePermission,
  LocationFix,
  MOBILE_PUNCH_OFF,
  smartPunch,
} from './punch';

/**
 * Punch in / punch out straight from the Home screen.
 * Same rules and server as HR → Swipes (punch order is checked on the server).
 */
export default function HomePunchCard() {
  const router = useRouter();
  const { user } = useAuth();
  const remind = !!user && user.role !== 'Super Admin';
  const [swipes, setSwipes] = useState<Swipe[]>([]);
  const [missed, setMissed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [perm, setPerm] = useState<AttendancePermission | null>(getCachedPermission());
  const [fix, setFix] = useState<LocationFix | null>(getLastFix());

  const loadPerm = useCallback(async () => {
    const p = await loadAttendancePermission(true);
    setPerm(p);
    // Only read location silently (no prompt) to show distance to the office.
    if (p?.branch) {
      const r = await getLocationFix(false);
      if (r.fix) setFix(r.fix);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res: any = await api.get('/hr/swipes');
      setSwipes(res?.items || []);
      setMissed(res?.missingPunchOut || []);
      syncAttendanceReminders(remind ? res?.items || [] : null);
    } catch {
      // keep what we have; the card still works offline-first for display
    } finally {
      setLoaded(true);
    }
  }, [remind]);

  useFocusEffect(
    useCallback(() => {
      load();
      loadPerm();
    }, [load, loadPerm])
  );

  const sendGeoPing = async (note: string, showAlert: boolean) => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        if (showAlert) Alert.alert('Location Permission', 'Please allow location to record your GPS position.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await api.post('/hr/geo-tracking', { lat: pos.coords.latitude, lng: pos.coords.longitude, note });
      if (showAlert) Alert.alert('GPS Updated', 'Your live location has been recorded.');
    } catch {
      if (showAlert) Alert.alert('GPS Error', 'Could not read your current location.');
    }
  };

  const onSwipe = async (type: string, note: string) => {
    setBusy(true);
    try {
      const res = await smartPunch(type, note);
      if (!res) {
        setBusy(false);
        return;
      }
      if (res.fix) setFix(res.fix);
      const item: Swipe = res.item || { id: `local-${Date.now()}`, swipeType: type, note, createdAt: new Date().toISOString() };
      setSwipes((prev) => [item, ...prev]);
      setBusy(false);
      load();
      if (type === 'punch_in' || type === 'punch_out' || type === 'outdoor_duty') {
        sendGeoPing(`${type}: ${note}`.trim(), false);
      }
    } catch (e: any) {
      setBusy(false);
      Alert.alert('Could not record', e?.message || 'Please try again.');
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <Ionicons name="finger-print" size={18} color="#002FA7" />
          <Text style={styles.title}>Attendance</Text>
        </View>
        <Pressable
          onPress={() => router.push('/(protected)/hr')}
          accessibilityRole="button"
          accessibilityLabel="Open HR"
          hitSlop={8}
        >
          <Text style={styles.link}>Open HR ›</Text>
        </Pressable>
      </View>

      {perm?.branch ? (
        <View style={styles.geoRow}>
          <Text style={styles.geoText} numberOfLines={1}>
            📍 {perm.branch.name}
            {fix ? ` · ${distanceM(fix, perm.branch).toLocaleString('en-IN')} m away` : ''}
          </Text>
          {perm.geofence && fix ? (
            (() => {
              const inside = distanceM(fix, perm.branch) <= perm.branch.radius_m;
              const color = inside ? '#059669' : '#E11D48';
              return (
                <View style={[styles.geoChip, { backgroundColor: color + '1A' }]}>
                  <Text style={[styles.geoChipText, { color }]}>{inside ? 'Inside office area' : 'Outside office area'}</Text>
                </View>
              );
            })()
          ) : null}
        </View>
      ) : null}

      {missed.length > 0 ? (
        <Pressable
          onPress={() => router.push({ pathname: '/(protected)/hr', params: { tab: 'corrections', date: missed[0] } } as any)}
          style={({ pressed }) => [styles.missed, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`No punch-out on ${fmtDate(missed[0])}. Send the correct time.`}
        >
          <Ionicons name="alert-circle-outline" size={20} color="#B45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.missedTitle}>No punch-out on {missed.map((d) => fmtDate(d)).join(', ')}</Text>
            <Text style={styles.missedText}>This can count as a half day. Tap to send the correct time for approval.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#B45309" />
        </Pressable>
      ) : null}

      {loaded ? (
        <PunchCard
          swipes={swipes}
          busy={busy}
          onSwipe={onSwipe}
          onGeoPing={() => sendGeoPing('Manual GPS check-in', true)}
          lockedReason={perm && !perm.mobile_punch ? MOBILE_PUNCH_OFF : null}
        />
      ) : (
        <View style={styles.skeleton} />
      )}

      {/* Quick HR shortcuts */}
      <View style={styles.quickRow}>
        {[
          { icon: 'calendar-outline', label: 'Leave', color: '#059669' },
          { icon: 'wallet-outline', label: 'Advance', color: '#D97706' },
          { icon: 'car-outline', label: 'Outdoor', color: '#002FA7' },
          { icon: 'document-text-outline', label: 'Attendance', color: '#7C3AED' },
        ].map((q) => (
          <Pressable
            key={q.label}
            onPress={() => router.push('/(protected)/hr')}
            style={({ pressed }) => [styles.quick, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={q.label}
          >
            <View style={[styles.quickIcon, { backgroundColor: q.color + '18' }]}>
              <Ionicons name={q.icon as any} size={20} color={q.color} />
            </View>
            <Text style={styles.quickLabel}>{q.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 12, gap: 10 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  link: { fontSize: 13, fontWeight: '700', color: '#002FA7' },
  missed: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 14, padding: 12 },
  missedTitle: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  missedText: { fontSize: 12, color: '#92400E', marginTop: 2 },
  geoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  geoText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#64748B' },
  geoChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  geoChipText: { fontSize: 11, fontWeight: '800' },
  skeleton: { height: 260, borderRadius: 20, backgroundColor: '#F1F5F9' },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 12, borderWidth: 1, borderColor: '#EEF2F7' },
  quick: { flex: 1, alignItems: 'center', gap: 6 },
  quickIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
});
