import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import AttendoAttendanceMobile from './AttendoAttendanceMobile';

const MAINTENANCE_CATEGORIES = [
  'Fan is not working',
  'AC is not working',
  'Water is not coming',
  'Safai / Cleaning Related',
  'Light / Electrical Issue',
  'Plumbing / Washroom',
  'Internet / Computer / Printer',
  'Furniture / Desk / Chair',
  'Other',
];

export default function HrWorkspacePanel() {
  const { user } = useAuth();
  const roleUpper = (typeof (user?.role as any) === 'object' ? (user?.role as any)?.name : user?.role)?.toUpperCase() || '';
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com';
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'));
  const isHr = roleUpper.includes('HR');
  const canManageRequests = isSuperAdmin || isManager || isHr;

  const [tab, setTab] = useState<'swipes' | 'attendance' | 'maintenance' | 'stationery' | 'referral' | 'queue'>('swipes');
  const [swipes, setSwipes] = useState<any[]>([]);
  const [allSwipes, setAllSwipes] = useState<any[]>([]);
  const [swipeNote, setSwipeNote] = useState('');
  const [busy, setBusy] = useState(false);

  const [maintCat, setMaintCat] = useState(MAINTENANCE_CATEGORIES[0]);
  const [maintDesc, setMaintDesc] = useState('');

  const [statItem, setStatItem] = useState('');
  const [statQty, setStatQty] = useState('1');
  const [statDesc, setStatDesc] = useState('');

  const [refName, setRefName] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [refRole, setRefRole] = useState('');
  const [refDesc, setRefDesc] = useState('');

  const [requests, setRequests] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    try {
      const mine: any = await api.get('/hr/swipes');
      setSwipes(mine?.items || []);
      if (canManageRequests) {
        const [allS, reqRes]: any = await Promise.all([
          api.get('/hr/swipes?all=1').catch(() => ({ items: [] })),
          api.get('/hr/requests').catch(() => ({ items: [] })),
        ]);
        setAllSwipes(allS?.items || []);
        setRequests(reqRes?.items || []);
      }
    } catch { }
  }, [canManageRequests]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sendGeoPing = async (note: string, showAlert = false) => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        if (showAlert) Alert.alert('Location Permission', 'Please allow location permission to send GPS ping.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await api.post('/hr/geo-tracking', {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        note,
      });
      if (showAlert) Alert.alert('GPS Updated', 'Your live location has been recorded for Geo Tracking.');
    } catch {
      if (showAlert) Alert.alert('GPS Error', 'Could not read current GPS location.');
    }
  };

  const handleSwipe = async (swipeType: string) => {
    if ((swipeType === 'outdoor_duty' || swipeType === 'personal_work') && !swipeNote.trim()) {
      Alert.alert('Note Required', 'Please enter destination or reason for Out Door Duty / Personal Work.');
      return;
    }
    setBusy(true);
    try {
      const noteVal = swipeNote.trim();
      await api.post('/hr/swipes', { swipeType, note: noteVal });
      setSwipeNote('');
      Alert.alert('Recorded', `${swipeType.replace('_', ' ').toUpperCase()} saved.`);
      loadData();
      if (swipeType === 'punch_in' || swipeType === 'outdoor_duty' || swipeType === 'punch_out') {
        sendGeoPing(`${swipeType}: ${noteVal}`.trim(), false);
      }
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to record swipe');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReq = async (type: 'maintenance' | 'stationery' | 'referral') => {
    setBusy(true);
    try {
      const payload =
        type === 'maintenance'
          ? { requestType: 'maintenance', category: maintCat, description: maintDesc }
          : type === 'stationery'
            ? { requestType: 'stationery', title: statItem, quantity: statQty, description: statDesc }
            : { requestType: 'referral', title: refName, phone: refPhone, category: refRole, description: refDesc };
      await api.post('/hr/requests', payload);
      if (type === 'maintenance') setMaintDesc('');
      if (type === 'stationery') {
        setStatItem('');
        setStatQty('1');
        setStatDesc('');
      }
      if (type === 'referral') {
        setRefName('');
        setRefPhone('');
        setRefRole('');
        setRefDesc('');
      }
      Alert.alert('Submitted', 'Sent to HR, Manager, and Super Admin.');
      loadData();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Submission failed');
    } finally {
      setBusy(false);
    }
  };

  const updateReqStatus = async (id: string, status: string) => {
    try {
      await api.patch('/hr/requests', { id, status });
      loadData();
    } catch { }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>HR Swipes, Out Door Duty &amp; Staff Requests</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
        {[
          { id: 'swipes', label: 'Swipes & Duty' },
          { id: 'attendance', label: 'Attendance' },
          { id: 'maintenance', label: 'Maintenance / Safai' },
          { id: 'stationery', label: 'Stationery' },
          { id: 'referral', label: 'Refer Employee' },
          ...(canManageRequests ? [{ id: 'queue', label: `Queue (${requests.length})` }] : []),
        ].map((t) => (
          <Pressable
            key={t.id}
            style={[styles.tabChip, tab === t.id && styles.tabChipActive]}
            onPress={() => setTab(t.id as any)}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {tab === 'attendance' && <AttendoAttendanceMobile />}

      {tab === 'swipes' && (
        <View style={{ gap: 8 }}>
          <TextInput
            style={styles.input}
            value={swipeNote}
            onChangeText={setSwipeNote}
            placeholder="Reason / Destination (for Out Door Duty & Personal Work)"
            placeholderTextColor="#94A3B8"
          />
          <View style={styles.swipeGrid}>
            {[
              { type: 'punch_in', label: 'Punch In', bg: '#059669', icon: 'log-in-outline' },
              { type: 'punch_out', label: 'Punch Out', bg: '#E11D48', icon: 'log-out-outline' },
              { type: 'lunch_out', label: 'Lunch Out', bg: '#D97706', icon: 'cafe-outline' },
              { type: 'lunch_in', label: 'Lunch In', bg: '#0284C7', icon: 'cafe' },
              { type: 'outdoor_duty', label: 'Out Door Duty', bg: '#002FA7', icon: 'briefcase-outline' },
              { type: 'personal_work', label: 'Personal Work', bg: '#7C3AED', icon: 'person-outline' },
            ].map((b) => (
              <Pressable
                key={b.type}
                style={[styles.swipeBtn, { backgroundColor: b.bg }]}
                onPress={() => handleSwipe(b.type)}
                disabled={busy}
              >
                <Ionicons name={b.icon as any} size={16} color="#FFFFFF" />
                <Text style={styles.swipeBtnText}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            style={[styles.swipeBtn, { backgroundColor: '#0F172A', alignSelf: 'flex-start' }]}
            onPress={() => sendGeoPing(swipeNote.trim() || 'Manual GPS check-in', true)}
            disabled={busy}
          >
            <Ionicons name="location-outline" size={16} color="#FFFFFF" />
            <Text style={styles.swipeBtnText}>Send Live GPS Ping</Text>
          </Pressable>
          {swipes.length > 0 && (
            <View style={{ gap: 4, marginTop: 4 }}>
              <Text style={styles.subHead}>Today&apos;s Swipes:</Text>
              {swipes.map((s) => (
                <Text key={s.id} style={styles.logLine}>
                  • {s.swipeType.replace('_', ' ').toUpperCase()} —{' '}
                  {new Date(s.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  {s.note ? ` (${s.note})` : ''}
                </Text>
              ))}
            </View>
          )}
          {canManageRequests && allSwipes.length > 0 && (
            <View style={{ gap: 4, marginTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 6 }}>
              <Text style={styles.subHead}>All Staff Swipes Today:</Text>
              {allSwipes.slice(0, 10).map((s) => (
                <Text key={s.id} style={styles.logLine}>
                  • {s.userName}: {s.swipeType.replace('_', ' ').toUpperCase()} (
                  {new Date(s.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})
                  {s.note ? ` - ${s.note}` : ''}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}

      {tab === 'maintenance' && (
        <View style={{ gap: 8 }}>
          <Text style={styles.subHead}>Select Issue (Maintenance / Safai Related):</Text>
          <View style={styles.chipWrap}>
            {MAINTENANCE_CATEGORIES.map((c) => (
              <Pressable
                key={c}
                style={[styles.catChip, maintCat === c && styles.catChipActive]}
                onPress={() => setMaintCat(c)}
              >
                <Text style={[styles.catChipText, maintCat === c && styles.catChipTextActive]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
            value={maintDesc}
            onChangeText={setMaintDesc}
            placeholder="Description (cabin, floor, details)..."
            placeholderTextColor="#94A3B8"
            multiline
          />
          <Pressable style={styles.primaryBtn} onPress={() => handleSubmitReq('maintenance')} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Submit Maintenance / Safai Query</Text>}
          </Pressable>
        </View>
      )}

      {tab === 'stationery' && (
        <View style={{ gap: 8 }}>
          <TextInput
            style={styles.input}
            value={statItem}
            onChangeText={setStatItem}
            placeholder="Stationery / Equipment Item (e.g. A4 Paper, Mouse)"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={styles.input}
            value={statQty}
            onChangeText={setStatQty}
            placeholder="Quantity"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={styles.input}
            value={statDesc}
            onChangeText={setStatDesc}
            placeholder="Description / Notes"
            placeholderTextColor="#94A3B8"
          />
          <Pressable style={styles.primaryBtn} onPress={() => handleSubmitReq('stationery')} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Request Stationery / Equipment</Text>}
          </Pressable>
        </View>
      )}

      {tab === 'referral' && (
        <View style={{ gap: 8 }}>
          <TextInput
            style={styles.input}
            value={refName}
            onChangeText={setRefName}
            placeholder="Candidate Full Name *"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={styles.input}
            value={refPhone}
            onChangeText={setRefPhone}
            placeholder="Candidate Phone Number *"
            placeholderTextColor="#94A3B8"
            keyboardType="phone-pad"
          />
          <TextInput
            style={styles.input}
            value={refRole}
            onChangeText={setRefRole}
            placeholder="Role / Department"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={styles.input}
            value={refDesc}
            onChangeText={setRefDesc}
            placeholder="Description / Experience Notes"
            placeholderTextColor="#94A3B8"
          />
          <Pressable style={[styles.primaryBtn, { backgroundColor: '#059669' }]} onPress={() => handleSubmitReq('referral')} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Submit Employee Referral</Text>}
          </Pressable>
        </View>
      )}

      {tab === 'queue' && canManageRequests && (
        <View style={{ gap: 8 }}>
          {requests.length === 0 ? (
            <Text style={styles.logLine}>No staff requests in queue.</Text>
          ) : (
            requests.map((r) => (
              <View key={r.id} style={styles.reqCard}>
                <Text style={styles.reqHead}>
                  [{r.requestType.toUpperCase()}] {r.category || r.title} • By {r.userName}
                </Text>
                {r.phone ? <Text style={styles.logLine}>Phone: {r.phone}</Text> : null}
                {r.quantity ? <Text style={styles.logLine}>Qty: {r.quantity}</Text> : null}
                {r.description ? <Text style={styles.logLine}>{r.description}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  {(['pending', 'in_progress', 'resolved'] as const).map((st) => (
                    <Pressable
                      key={st}
                      style={[styles.stChip, r.status === st && styles.stChipActive]}
                      onPress={() => updateReqStatus(r.id, st)}
                    >
                      <Text style={[styles.stText, r.status === st && { color: '#FFFFFF' }]}>
                        {st.replace('_', ' ').toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  title: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  tabRow: { gap: 6, paddingVertical: 2 },
  tabChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabChipActive: { backgroundColor: '#002FA7', borderColor: '#002FA7' },
  tabText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#FFFFFF' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: '#0F172A',
  },
  swipeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swipeBtn: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  swipeBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  subHead: { fontSize: 11, fontWeight: '800', color: '#475569', textTransform: 'uppercase' },
  logLine: { fontSize: 11, color: '#334155', lineHeight: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  catChipActive: { backgroundColor: '#002FA7', borderColor: '#002FA7' },
  catChipText: { fontSize: 10, fontWeight: '700', color: '#334155' },
  catChipTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    backgroundColor: '#002FA7',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  reqCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  reqHead: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  stChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  stChipActive: { backgroundColor: '#059669', borderColor: '#059669' },
  stText: { fontSize: 9, fontWeight: '800', color: '#475569' },
});
