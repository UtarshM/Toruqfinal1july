import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SlideToConfirm from './SlideToConfirm';
import { SheetView } from './SheetView';

export interface Swipe {
  id: string;
  swipeType: string;
  createdAt: string;
  note?: string;
}

type State = 'out' | 'in' | 'break' | 'done';

const META: Record<string, { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  punch_in: { label: 'Punched In', color: '#059669', icon: 'log-in-outline' },
  punch_out: { label: 'Punched Out', color: '#E11D48', icon: 'log-out-outline' },
  lunch_out: { label: 'Lunch Break', color: '#D97706', icon: 'cafe-outline' },
  lunch_in: { label: 'Back from Lunch', color: '#0284C7', icon: 'cafe' },
  outdoor_duty: { label: 'Out Door Duty', color: '#002FA7', icon: 'briefcase-outline' },
  personal_work: { label: 'Personal Work', color: '#7C3AED', icon: 'person-outline' },
};

const fmtTime = (d: string | Date) =>
  new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();

const fmtDur = (mins: number) => {
  const m = Math.max(0, Math.floor(mins));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}h ${String(m % 60).padStart(2, '0')}m`;
};

/** Mirrors server rules in admin-panel/src/lib/hr-swipes.ts */
function analyse(swipesAsc: Swipe[], now: number) {
  let state: State = 'out';
  let workStart: number | null = null;
  let breakStart: number | null = null;
  let workMins = 0;
  let breakMins = 0;
  for (const s of swipesAsc) {
    const t = new Date(s.createdAt).getTime();
    switch (s.swipeType) {
      case 'punch_in':
        state = 'in';
        workStart = t;
        break;
      case 'punch_out':
        if (breakStart !== null) { breakMins += (t - breakStart) / 60000; breakStart = null; }
        else if (workStart !== null) workMins += (t - workStart) / 60000;
        workStart = null;
        state = 'done';
        break;
      case 'lunch_out':
      case 'personal_work':
        if (workStart !== null) workMins += (t - workStart) / 60000;
        workStart = null;
        breakStart = t;
        state = 'break';
        break;
      case 'lunch_in':
        if (breakStart !== null) breakMins += (t - breakStart) / 60000;
        breakStart = null;
        workStart = t;
        state = 'in';
        break;
      // outdoor_duty keeps the user working
    }
  }
  if (workStart !== null) workMins += (now - workStart) / 60000;
  if (breakStart !== null) breakMins += (now - breakStart) / 60000;
  return { state, workMins, breakMins };
}

const OPTIONS: { type: string; label: string; color: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { type: 'punch_in', label: 'Punch In', color: '#059669', icon: 'log-in-outline' },
  { type: 'punch_out', label: 'Punch Out', color: '#E11D48', icon: 'log-out-outline' },
  { type: 'lunch_out', label: 'Lunch Out', color: '#D97706', icon: 'cafe-outline' },
  { type: 'lunch_in', label: 'Lunch In', color: '#0284C7', icon: 'cafe' },
  { type: 'outdoor_duty', label: 'Out Door Duty', color: '#002FA7', icon: 'briefcase-outline' },
  { type: 'personal_work', label: 'Personal Work', color: '#7C3AED', icon: 'person-outline' },
];

const END_OF_DAY_HOUR = 17;

/** Same rules as the server (nextSwipeError in admin-panel/src/lib/hr-swipes.ts). */
function allowed(state: State, type: string): boolean {
  switch (type) {
    case 'punch_in':
      return state === 'out' || state === 'done';
    case 'punch_out':
    case 'outdoor_duty':
      return state === 'in' || state === 'break';
    case 'lunch_out':
    case 'personal_work':
      return state === 'in';
    case 'lunch_in':
      return state === 'break';
    default:
      return true;
  }
}

interface Props {
  swipes: Swipe[]; // any order
  busy: boolean;
  onSwipe: (type: string, note: string) => Promise<void>;
  onGeoPing: () => void;
  /** When set, punching is disabled and this reason is shown. */
  lockedReason?: string | null;
}

export default function PunchCard({ swipes, busy, onSwipe, onGeoPing, lockedReason }: Props) {
  const [now, setNow] = useState(Date.now());
  const [noteFor, setNoteFor] = useState<null | 'outdoor_duty' | 'personal_work'>(null);
  const [lunchPick, setLunchPick] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const asc = useMemo(
    () => [...swipes].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [swipes]
  );
  const { state, workMins, breakMins } = analyse(asc, now);
  const firstIn = asc.find((s) => s.swipeType === 'punch_in');

  const status = {
    out: { text: 'Not punched in', color: '#64748B', dot: '#94A3B8' },
    in: { text: 'Working', color: '#059669', dot: '#10B981' },
    break: { text: 'On break', color: '#D97706', dot: '#F59E0B' },
    done: { text: 'Day complete', color: '#0F172A', dot: '#64748B' },
  }[state];

  const primary =
    state === 'out' || state === 'done'
      ? { type: 'punch_in', label: state === 'done' ? 'Slide to Punch In again' : 'Slide to Punch In', color: '#059669', icon: 'finger-print' as const }
      : state === 'break'
        ? { type: 'lunch_in', label: 'Slide to End Break', color: '#0284C7', icon: 'cafe' as const }
        : { type: 'punch_out', label: 'Slide to Punch Out', color: '#E11D48', icon: 'log-out-outline' as const };

  // Many people used Punch Out for lunch, so ask when it is still early in the day.
  const punch = (type: string): Promise<void> | void => {
    if (type !== 'punch_out' || Platform.OS === 'web' || new Date().getHours() >= END_OF_DAY_HOUR) return onSwipe(type, '');
    Alert.alert('Finished for the day?', 'Punch Out is for going home. For lunch, use Lunch Out.', [
      { text: 'Cancel', style: 'cancel' },
      ...(state === 'in' ? [{ text: 'Lunch Out', onPress: () => setLunchPick(true) }] : []),
      { text: 'Punch Out', style: 'destructive' as const, onPress: () => { onSwipe('punch_out', ''); } },
    ]);
  };

  const submitNote = async () => {
    if (!noteFor || !note.trim()) return;
    const t = noteFor;
    setNoteFor(null);
    await onSwipe(t, note.trim());
    setNote('');
  };

  const todayD = new Date(now);
  const today = `${todayD.toLocaleDateString('en-IN', { weekday: 'long' })}, ${String(todayD.getDate()).padStart(2, '0')}/${String(todayD.getMonth() + 1).padStart(2, '0')}/${todayD.getFullYear()}`;

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.date}>{today}</Text>
          <Text style={styles.clock}>{fmtTime(new Date(now))}</Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: status.dot + '22' }]}>
          <View style={[styles.dot, { backgroundColor: status.dot }]} />
          <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
        </View>
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        <Stat label="First In" value={firstIn ? fmtTime(firstIn.createdAt) : '--:--'} />
        <View style={styles.divider} />
        <Stat label="Worked" value={fmtDur(workMins)} highlight />
        <View style={styles.divider} />
        <Stat label="Break" value={fmtDur(breakMins)} />
      </View>

      {lockedReason ? (
        <View style={styles.locked} accessibilityRole="alert">
          <Ionicons name="lock-closed-outline" size={16} color="#E11D48" />
          <Text style={styles.lockedText}>{lockedReason}</Text>
        </View>
      ) : null}

      {/* All swipe options (tap). Options that don't fit the current status are dimmed. */}
      <View style={styles.grid}>
        {OPTIONS.map((o) => {
          const ok = !lockedReason && allowed(state, o.type);
          return (
            <Pressable
              key={o.type}
              disabled={busy || !ok}
              onPress={() =>
                o.type === 'outdoor_duty' || o.type === 'personal_work'
                  ? setNoteFor(o.type)
                  : o.type === 'lunch_out'
                    ? setLunchPick(true)
                    : punch(o.type)
              }
              style={({ pressed }) => [
                styles.opt,
                { backgroundColor: ok ? o.color : '#F1F5F9' },
                pressed && { transform: [{ scale: 0.97 }] },
              ]}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              accessibilityState={{ disabled: busy || !ok }}
            >
              <Ionicons name={o.icon} size={18} color={ok ? '#FFF' : '#94A3B8'} />
              <Text style={[styles.optText, { color: ok ? '#FFF' : '#94A3B8' }]} numberOfLines={1}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Primary slide action */}
      <SlideToConfirm
        key={primary.type}
        label={primary.label}
        color={primary.color}
        icon={primary.icon}
        loading={busy}
        disabled={!!lockedReason}
        onConfirm={() => punch(primary.type)}
      />

      <Pressable onPress={onGeoPing} disabled={busy} style={styles.gpsLink} accessibilityRole="button">
        <Ionicons name="location-outline" size={14} color="#002FA7" />
        <Text style={styles.gpsText}>Send live GPS ping</Text>
      </Pressable>

      {/* Timeline */}
      {asc.length > 0 && (
        <View style={styles.timeline}>
          <Text style={styles.timelineHead}>Today&apos;s timeline</Text>
          {asc.map((s, i) => {
            const m = META[s.swipeType] || { label: s.swipeType, color: '#64748B', icon: 'ellipse-outline' as const };
            return (
              <View key={s.id} style={styles.tlRow}>
                <View style={styles.tlRail}>
                  <View style={[styles.tlIcon, { backgroundColor: m.color }]}>
                    <Ionicons name={m.icon} size={12} color="#FFF" />
                  </View>
                  {i < asc.length - 1 && <View style={styles.tlLine} />}
                </View>
                <View style={{ flex: 1, paddingBottom: 12 }}>
                  <Text style={styles.tlLabel}>{m.label}</Text>
                  {!!s.note && <Text style={styles.tlNote}>{s.note}</Text>}
                </View>
                <Text style={styles.tlTime}>{fmtTime(s.createdAt)}</Text>
              </View>
            );
          })}
        </View>
      )}

      {/* Note sheet for outdoor / personal */}
      <Modal visible={!!noteFor} transparent animationType="slide" onRequestClose={() => setNoteFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setNoteFor(null)} />
        <SheetView style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>{noteFor === 'outdoor_duty' ? 'Out Door Duty' : 'Personal Work'}</Text>
          <Text style={styles.sheetSub}>
            {noteFor === 'outdoor_duty' ? 'Where are you going? (customer, garage, office…)' : 'Short reason for stepping out'}
          </Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder={noteFor === 'outdoor_duty' ? 'e.g. Customer visit – Rajkot' : 'e.g. Bank work'}
            placeholderTextColor="#94A3B8"
            autoFocus
          />
          <Pressable
            style={[styles.sheetBtn, !note.trim() && { opacity: 0.4 }]}
            disabled={!note.trim()}
            onPress={submitNote}
          >
            <Text style={styles.sheetBtnText}>Confirm</Text>
          </Pressable>
        </SheetView>
      </Modal>

      {/* Lunch: at office or outside office */}
      <Modal visible={lunchPick} transparent animationType="slide" onRequestClose={() => setLunchPick(false)}>
        <Pressable style={styles.backdrop} onPress={() => setLunchPick(false)} />
        <SheetView style={styles.sheet}>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle}>Lunch Out</Text>
          <Text style={styles.sheetSub}>Where are you having lunch?</Text>
          {[
            { note: 'Lunch out at Office', icon: 'business-outline' as const, color: '#059669' },
            { note: 'Lunch out outside Office', icon: 'walk-outline' as const, color: '#D97706' },
          ].map((o) => (
            <Pressable
              key={o.note}
              onPress={() => {
                setLunchPick(false);
                onSwipe('lunch_out', o.note);
              }}
              style={({ pressed }) => [styles.lunchOpt, { borderColor: o.color + '55' }, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={o.note}
            >
              <View style={[styles.lunchIcon, { backgroundColor: o.color + '18' }]}>
                <Ionicons name={o.icon} size={22} color={o.color} />
              </View>
              <Text style={styles.lunchText}>{o.note}</Text>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </Pressable>
          ))}
        </SheetView>
      </Modal>
    </View>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={[styles.statValue, highlight && { color: '#002FA7' }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  date: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  clock: { fontSize: 30, fontWeight: '800', color: '#0F172A', letterSpacing: -0.5, marginTop: 2 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: '700' },
  stats: { flexDirection: 'row', backgroundColor: '#F8FAFC', borderRadius: 14, paddingVertical: 12 },
  divider: { width: 1, backgroundColor: '#E2E8F0' },
  statValue: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  statLabel: { fontSize: 11, color: '#64748B', marginTop: 2, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opt: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 14 },
  optText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#E11D481A', borderRadius: 12, padding: 10 },
  lockedText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#E11D48' },
  gpsLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: -6 },
  gpsText: { fontSize: 12, fontWeight: '700', color: '#002FA7' },
  action: { alignItems: 'center', gap: 6, flex: 1 },
  actionIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  timeline: { borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 12 },
  timelineHead: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  tlRow: { flexDirection: 'row', gap: 10 },
  tlRail: { alignItems: 'center', width: 22 },
  tlIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tlLine: { flex: 1, width: 2, backgroundColor: '#E2E8F0', marginTop: 2 },
  tlLabel: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  tlNote: { fontSize: 12, color: '#64748B', marginTop: 1 },
  lunchOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12, backgroundColor: '#FFFFFF' },
  lunchIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  lunchText: { flex: 1, fontSize: 15, fontWeight: '700', color: '#0F172A' },
  tlTime: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32, gap: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#E2E8F0', marginBottom: 6 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  sheetSub: { fontSize: 13, color: '#64748B' },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#0F172A', backgroundColor: '#F8FAFC' },
  sheetBtn: { backgroundColor: '#002FA7', borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  sheetBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
});
