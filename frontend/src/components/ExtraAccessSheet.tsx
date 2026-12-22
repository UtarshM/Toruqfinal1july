import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../utils/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../utils/theme';

interface Right { key: string; group: string; label: string; hint: string; fromRole: boolean; given: boolean; canChange: boolean }
interface LogRow { at: string; by: string; right: string; action: 'GIVE' | 'TAKE' }
interface AccessData { user: { id: string; fullName: string; role: string }; note: string; rights: Right[]; log: LogRow[] }

const dmy = (v: string) => {
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Admin and Manager give or take back extra access for one staff member; the role stays the same. */
export default function ExtraAccessSheet({ userId, onClose }: { userId: string | null; onClose: (changed: boolean) => void }) {
  const [data, setData] = useState<AccessData | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setData(null);
    setError('');
    api.get<AccessData>(`/users/${userId}/access`)
      .then((j) => {
        if (!alive) return;
        setData(j);
        setPicked(new Set(j.rights.filter((r) => r.given).map((r) => r.key)));
      })
      .catch((e: any) => alive && setError(e?.message || 'Could not load access.'));
    return () => { alive = false; };
  }, [userId]);

  const save = async () => {
    if (!userId) return;
    setSaving(true);
    setError('');
    try {
      await api.put(`/users/${userId}/access`, { keys: [...picked] });
      onClose(true);
    } catch (e: any) {
      setError(e?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const groups = data ? [...new Set(data.rights.map((r) => r.group))] : [];

  return (
    <Modal visible={!!userId} transparent animationType="slide" onRequestClose={() => onClose(false)}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Extra access{data ? `: ${data.user.fullName}` : ''}</Text>
              {data ? <Text style={s.sub}>Role stays {data.user.role}. Turn on what this person may also do.</Text> : null}
            </View>
            <Pressable onPress={() => onClose(false)} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={Colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: Spacing.md }}>
            {!data && !error ? <ActivityIndicator style={{ marginTop: 24 }} color={Colors.primary} /> : null}
            {data?.note ? <Text style={s.note}>{data.note}</Text> : null}
            {groups.map((g) => (
              <View key={g} style={{ marginTop: Spacing.md }}>
                <Text style={s.group}>{g.toUpperCase()}</Text>
                {data!.rights.filter((r) => r.group === g).map((r) => {
                  const on = r.fromRole || picked.has(r.key);
                  return (
                    <View key={r.key} style={[s.row, !r.canChange && s.rowLocked]}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={s.label}>
                          {r.label}{r.fromRole ? '  · from role' : !r.canChange ? '  · locked' : ''}
                        </Text>
                        <Text style={s.hint}>{r.hint}</Text>
                      </View>
                      <Switch
                        value={on}
                        disabled={!r.canChange}
                        accessibilityLabel={r.label}
                        onValueChange={(v) => setPicked((prev) => {
                          const next = new Set(prev);
                          if (v) next.add(r.key); else next.delete(r.key);
                          return next;
                        })}
                      />
                    </View>
                  );
                })}
              </View>
            ))}
            {data && data.log.length > 0 ? (
              <View style={{ marginTop: Spacing.md }}>
                <Text style={s.group}>CHANGES</Text>
                {data.log.map((l, i) => (
                  <Text key={i} style={s.hint}>{dmy(l.at)}: {l.by} {l.action === 'GIVE' ? 'gave' : 'took back'} {l.right}</Text>
                ))}
              </View>
            ) : null}
          </ScrollView>

          {error ? <Text style={s.error}>{error}</Text> : null}
          <View style={s.buttons}>
            <Pressable style={[s.btn, s.cancel]} onPress={() => onClose(false)}>
              <Text style={s.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={[s.btn, s.saveBtn, (saving || !data || !!data.note) && { opacity: 0.5 }]} onPress={save} disabled={saving || !data || !!data.note}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveText}>Save access</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  card: { backgroundColor: Colors.surface || '#fff', borderTopLeftRadius: BorderRadius.xl || 20, borderTopRightRadius: BorderRadius.xl || 20, padding: Spacing.lg, maxHeight: '90%' },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: FontSize.lg || 17, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.xs || 12, color: Colors.textMuted, marginTop: 2 },
  note: { marginTop: Spacing.md, fontSize: FontSize.sm || 13, fontWeight: '600', color: '#B45309', backgroundColor: '#FFFBEB', padding: 10, borderRadius: 10 },
  group: { fontSize: 11, fontWeight: '800', color: Colors.textMuted, letterSpacing: 0.6, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  rowLocked: { opacity: 0.6 },
  label: { fontSize: FontSize.sm || 14, fontWeight: '700', color: Colors.text },
  hint: { fontSize: FontSize.xs || 12, color: Colors.textMuted, marginTop: 2 },
  error: { color: Colors.error, fontSize: FontSize.sm || 13, fontWeight: '600', marginTop: 8 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: Spacing.md },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancel: { backgroundColor: Colors.background || '#F1F5F9' },
  cancelText: { fontWeight: '700', color: Colors.textMuted },
  saveBtn: { backgroundColor: Colors.primary },
  saveText: { fontWeight: '800', color: '#fff' },
});
