import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api } from '../../utils/api';
import PunchCard, { Swipe } from '../PunchCard';

/**
 * Punch in / punch out straight from the Home screen.
 * Same rules and server as HR → Swipes (punch order is checked on the server).
 */
export default function HomePunchCard() {
  const router = useRouter();
  const [swipes, setSwipes] = useState<Swipe[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res: any = await api.get('/hr/swipes');
      setSwipes(res?.items || []);
    } catch {
      // keep what we have; the card still works offline-first for display
    } finally {
      setLoaded(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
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
      const res: any = await api.post('/hr/swipes', { swipeType: type, note });
      const item: Swipe = res?.item || { id: `local-${Date.now()}`, swipeType: type, note, createdAt: new Date().toISOString() };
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

      {loaded ? (
        <PunchCard swipes={swipes} busy={busy} onSwipe={onSwipe} onGeoPing={() => sendGeoPing('Manual GPS check-in', true)} />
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
  skeleton: { height: 260, borderRadius: 20, backgroundColor: '#F1F5F9' },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 12, borderWidth: 1, borderColor: '#EEF2F7' },
  quick: { flex: 1, alignItems: 'center', gap: 6 },
  quickIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
});
