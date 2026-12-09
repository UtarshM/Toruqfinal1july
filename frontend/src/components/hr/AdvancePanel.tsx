import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { Btn, C, fmtDate, money, Sheet, StateView, StatusChip, ui } from './ui';

export interface Advance {
  id: string;
  kind: 'advance' | 'loan';
  amount: number;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected' | 'closed';
  months?: number;
  emiAmount?: number;
  startMonth?: string;
  recovered?: number;
  outstanding?: number;
  remarks?: string;
  createdAt?: string;
  userName?: string;
}

export const fmtMonth = (m?: string | null) => {
  const x = String(m || '').match(/^(\d{4})-(\d{2})/);
  if (!x) return m || '—';
  return new Date(Number(x[1]), Number(x[2]) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};

export default function AdvancePanel() {
  const [items, setItems] = useState<Advance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [kind, setKind] = useState<'advance' | 'loan' | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [months, setMonths] = useState('6');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/hr/advances');
      setItems(res?.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load advances');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openSheet = (k: 'advance' | 'loan') => {
    setAmount('');
    setReason('');
    setMonths('6');
    setKind(k);
  };

  const submit = async () => {
    if (!kind) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return Alert.alert('Request', 'Enter a valid amount.');
    if (!reason.trim()) return Alert.alert('Request', 'Please enter a reason.');
    const m = Number(months);
    if (kind === 'loan' && (!Number.isInteger(m) || m < 1 || m > 24)) return Alert.alert('Request', 'Months must be between 1 and 24.');
    setSaving(true);
    try {
      await api.post('/hr/advances', { kind, amount: amt, reason: reason.trim(), ...(kind === 'loan' ? { months: m } : {}) });
      setKind(null);
      Alert.alert('Request sent', 'HR will review your request.');
      load();
    } catch (e: any) {
      Alert.alert('Could not submit', e?.message || 'Request failed');
    } finally {
      setSaving(false);
    }
  };

  const active = items.filter((i) => i.status === 'approved');
  const others = items.filter((i) => i.status !== 'approved');
  const hasPending = items.some((i) => i.status === 'pending');

  return (
    <View style={{ gap: 12 }}>
      <View style={ui.between}>
        <Text style={ui.h}>Salary advance &amp; loans</Text>
        <Pressable onPress={load} hitSlop={8} accessibilityRole="button" accessibilityLabel="Refresh advances">
          <Ionicons name="refresh" size={18} color={C.primary} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Btn label="Salary advance" icon="cash-outline" onPress={() => openSheet('advance')} disabled={hasPending} />
        </View>
        <View style={{ flex: 1 }}>
          <Btn label="Request loan" icon="wallet-outline" color={C.green} onPress={() => openSheet('loan')} disabled={hasPending} />
        </View>
      </View>
      {hasPending ? <Text style={ui.helper}>You have a pending request. You can raise a new one after it is reviewed.</Text> : null}

      {loading && !items.length ? (
        <StateView loading />
      ) : error && !items.length ? (
        <StateView error={error} onRetry={load} />
      ) : items.length === 0 ? (
        <StateView empty="No advance or loan requests yet." />
      ) : (
        <>
          {active.map((a) => {
            const pct = a.amount > 0 ? Math.min(1, Number(a.recovered || 0) / Number(a.amount)) : 0;
            return (
              <View key={a.id} style={ui.card}>
                <View style={ui.between}>
                  <Text style={ui.title}>{a.kind === 'loan' ? 'Loan' : 'Salary advance'} · {money(a.amount)}</Text>
                  <StatusChip status={a.status} />
                </View>
                <View
                  style={ui.bar}
                  accessibilityRole="progressbar"
                  accessibilityLabel={`Recovered ${money(a.recovered)} of ${money(a.amount)}`}
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
                >
                  <View style={[ui.barFill, { width: `${pct * 100}%` }]} />
                </View>
                <View style={ui.between}>
                  <Text style={ui.muted}>Recovered {money(a.recovered)}</Text>
                  <Text style={[ui.muted, { fontWeight: '700', color: C.text }]}>Outstanding {money(a.outstanding)}</Text>
                </View>
                <Text style={ui.muted}>
                  {money(a.emiAmount)}/month from {fmtMonth(a.startMonth)}
                  {a.months ? ` · ${a.months} month${a.months === 1 ? '' : 's'}` : ''}
                </Text>
              </View>
            );
          })}
          {others.length > 0 && (
            <View style={ui.card}>
              <Text style={ui.h}>History</Text>
              {others.map((a) => (
                <View key={a.id} style={{ borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 8, gap: 2 }}>
                  <View style={ui.between}>
                    <Text style={ui.title}>{a.kind === 'loan' ? 'Loan' : 'Advance'} · {money(a.amount)}</Text>
                    <StatusChip status={a.status} />
                  </View>
                  <Text style={ui.muted}>
                    {fmtDate(a.createdAt)}
                    {a.reason ? ` · ${a.reason}` : ''}
                  </Text>
                  {a.remarks ? <Text style={ui.muted}>HR: {a.remarks}</Text> : null}
                </View>
              ))}
            </View>
          )}
        </>
      )}

      <Sheet
        visible={!!kind}
        title={kind === 'loan' ? 'Request loan' : 'Request salary advance'}
        subtitle={
          kind === 'loan'
            ? 'A loan is deducted from your salary as a monthly EMI.'
            : 'A salary advance is deducted in full from your next salary.'
        }
        onClose={() => setKind(null)}
      >
        <Text style={ui.label}>AMOUNT (₹)</Text>
        <TextInput
          style={ui.input}
          value={amount}
          onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="e.g. 10000"
          placeholderTextColor={C.faint}
          accessibilityLabel="Amount in rupees"
        />
        {kind === 'loan' && (
          <>
            <Text style={ui.label}>MONTHS (1–24)</Text>
            <TextInput
              style={ui.input}
              value={months}
              onChangeText={(t) => setMonths(t.replace(/[^0-9]/g, '').slice(0, 2))}
              keyboardType="number-pad"
              placeholderTextColor={C.faint}
              accessibilityLabel="Number of months"
            />
            {Number(amount) > 0 && Number(months) >= 1 && Number(months) <= 24 ? (
              <Text style={ui.helper}>≈ {money(Math.ceil(Number(amount) / Number(months)))} per month (final EMI set by HR)</Text>
            ) : null}
          </>
        )}
        <Text style={ui.label}>REASON</Text>
        <TextInput
          style={[ui.input, { minHeight: 70, textAlignVertical: 'top' }]}
          value={reason}
          onChangeText={setReason}
          placeholder="Why do you need it?"
          placeholderTextColor={C.faint}
          multiline
          accessibilityLabel="Reason"
        />
        <Btn label="Submit request" onPress={submit} loading={saving} />
      </Sheet>
    </View>
  );
}
