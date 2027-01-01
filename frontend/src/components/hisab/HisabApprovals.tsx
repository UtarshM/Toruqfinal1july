import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Alert } from 'react-native';
import { api } from '../../utils/api';
import { fmtLogTime } from './HisabChangeLog';

export interface HisabRequest {
  id: string;
  entryId: string;
  action: 'update' | 'delete';
  requestedBy: string;
  requestedAt: string;
  entryDate: string;
  summary: string;
  changes: { field: string; label: string; from: string; to: string }[];
}

/** Hisab edits and deletes that wait for a Manager / Admin. Others see the list without the buttons. */
export default function HisabApprovals({ items, canApprove, onDone }: { items: HisabRequest[]; canApprove: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState('');
  const [reason, setReason] = useState('');
  if (items.length === 0) return null;

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await api.post('/finance/daily-accounts/requests', { id, decision, reason: decision === 'reject' ? reason.trim() : '' });
      setRejecting('');
      setReason('');
    } catch (e) {
      Alert.alert('Error', e instanceof Error && e.message ? e.message : 'Could not save the decision.');
    } finally {
      setBusy(false);
      onDone();
    }
  };

  return (
    <View style={s.box}>
      <Text style={s.title} accessibilityRole="header">Waiting for approval ({items.length})</Text>
      {!canApprove ? <Text style={s.hint}>Nothing changes until a Manager or Admin approves.</Text> : null}
      {items.map((r) => (
        <View key={r.id} style={s.card}>
          <Text style={[s.action, r.action === 'delete' && { color: '#BE123C' }]}>{r.action === 'delete' ? 'Delete' : 'Edit'} · Hisab of {r.entryDate}</Text>
          <Text style={s.summary}>{r.summary}</Text>
          {r.changes.map((c) => (
            <Text key={c.field} style={s.change}>
              {c.label}: {c.from || '(empty)'} → <Text style={{ fontWeight: '800' }}>{c.to || '(empty)'}</Text>
            </Text>
          ))}
          <Text style={s.who}>Asked by {r.requestedBy} · {fmtLogTime(r.requestedAt)}</Text>
          {canApprove && rejecting === r.id ? (
            <TextInput style={s.input} value={reason} onChangeText={setReason} maxLength={500} autoFocus placeholder="Reason *" placeholderTextColor="#64748B" accessibilityLabel="Reason for rejecting" />
          ) : null}
          {canApprove ? (
            <View style={s.row}>
              {rejecting === r.id ? (
                <>
                  <Btn label="Cancel" fg="#0F172A" bg="#F1F5F9" onPress={() => setRejecting('')} />
                  <Btn label="Reject" fg="#FFFFFF" bg="#E11D48" disabled={busy || !reason.trim()} onPress={() => decide(r.id, 'reject')} />
                </>
              ) : (
                <>
                  <Btn label="Reject" fg="#BE123C" bg="#FFF1F2" disabled={busy} onPress={() => { setRejecting(r.id); setReason(''); }} />
                  <Btn label="Approve" fg="#FFFFFF" bg="#047857" disabled={busy} onPress={() => decide(r.id, 'approve')} />
                </>
              )}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Btn({ label, fg, bg, disabled, onPress }: { label: string; fg: string; bg: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.btn, { backgroundColor: bg }, disabled && { opacity: 0.5 }]} disabled={disabled} onPress={onPress} accessibilityRole="button">
      <Text style={{ color: fg, fontWeight: '800', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  title: { fontSize: 15, fontWeight: '900', color: '#78350F' },
  hint: { fontSize: 12, color: '#92400E', fontWeight: '600' },
  card: { backgroundColor: '#FFFFFF', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 12, padding: 12, gap: 5 },
  action: { fontSize: 12, fontWeight: '800', color: '#B45309' },
  summary: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  change: { fontSize: 13, color: '#334155' },
  who: { fontSize: 12, color: '#64748B' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#0F172A' },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  btn: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
