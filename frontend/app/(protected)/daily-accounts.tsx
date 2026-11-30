import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Alert,
  Modal,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Sidebar from '../../src/components/Sidebar';
import AppFooter from '../../src/components/AppFooter';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';

interface DailyAccountItem {
  id: string;
  gadiNumber: string;
  note: string;
  description: string;
  amount: number;
  paymentMode: 'Online' | 'Cash' | 'Check';
  createdByName: string;
  createdAt: string;
}

export default function DailyAccountsScreen() {
  const { user } = useAuth();
  const roleUpper = (typeof (user?.role as any) === 'object' ? (user?.role as any)?.name : user?.role)?.toUpperCase() || '';
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com';
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'));
  const isAccountant =
    roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE');
  const canViewAndEdit = isSuperAdmin || isManager || isAccountant;

  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Form state (all employees can submit)
  const [gadiNumber, setGadiNumber] = useState('');
  const [note, setNote] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Online' | 'Cash' | 'Check'>('Online');
  const [submitting, setSubmitting] = useState(false);

  // Ledger state (strictly Super Admin, Manager, Accountant only)
  const [items, setItems] = useState<DailyAccountItem[]>([]);
  const [totals, setTotals] = useState({ total: 0, online: 0, cash: 0, check: 0 });
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<'ALL' | 'Online' | 'Cash' | 'Check'>('ALL');
  const [editingItem, setEditingItem] = useState<DailyAccountItem | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!canViewAndEdit) return;
    setLoading(true);
    try {
      const qs = filterMode !== 'ALL' ? `?mode=${filterMode}` : '';
      const res: any = await api.get(`/finance/daily-accounts${qs}`);
      setItems(res?.items || []);
      setTotals(res?.totals || { total: 0, online: 0, cash: 0, check: 0 });
    } catch (err) {
      console.warn('Daily accounts load error:', err);
    } finally {
      setLoading(false);
    }
  }, [canViewAndEdit, filterMode]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleSubmit = async () => {
    if (!gadiNumber.trim()) {
      Alert.alert('Required', 'Please enter Gadi Number.');
      return;
    }
    if (!amount.trim() || Number(amount) <= 0) {
      Alert.alert('Required', 'Please enter a valid Amount.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/finance/daily-accounts', {
        gadiNumber: gadiNumber.trim().toUpperCase(),
        note: note.trim(),
        description: description.trim(),
        amount: Number(amount),
        paymentMode,
      });
      setGadiNumber('');
      setNote('');
      setDescription('');
      setAmount('');
      setPaymentMode('Online');
      Alert.alert('Submitted', 'Daily Account entry recorded securely.');
      if (canViewAndEdit) loadLedger();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to submit entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    setSavingEdit(true);
    try {
      await api.patch('/finance/daily-accounts', editingItem);
      setEditingItem(null);
      loadLedger();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update entry.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <View style={styles.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={{ padding: 4 }}>
          <Ionicons name="menu" size={24} color="#0F172A" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Daily Accounts</Text>
          <Text style={styles.headerSub}>Gadi Payment Entry • Strict Role Privacy</Text>
        </View>
        {!canViewAndEdit && (
          <View style={styles.lockPill}>
            <Ionicons name="lock-closed" size={11} color="#B45309" />
            <Text style={styles.lockPillText}>Submit Only</Text>
          </View>
        )}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={{ padding: 14, paddingBottom: 95, gap: 14 }}>
        {/* Entry Form (All Staff) */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>New Daily Account Entry</Text>

          <Text style={styles.label}>Gadi Number *</Text>
          <TextInput
            style={styles.input}
            value={gadiNumber}
            onChangeText={(v) => setGadiNumber(v.toUpperCase())}
            placeholder="e.g. GJ03AB1234"
            placeholderTextColor="#94A3B8"
            autoCapitalize="characters"
          />

          <Text style={styles.label}>Amount (₹) *</Text>
          <TextInput
            style={styles.input}
            value={amount}
            onChangeText={setAmount}
            placeholder="e.g. 15000"
            placeholderTextColor="#94A3B8"
            keyboardType="numeric"
          />

          <Text style={styles.label}>Payment Mode *</Text>
          <View style={styles.modeRow}>
            {(['Online', 'Cash', 'Check'] as const).map((m) => (
              <Pressable
                key={m}
                style={[styles.modeChip, paymentMode === m && styles.modeChipActive]}
                onPress={() => setPaymentMode(m)}
              >
                <Text style={[styles.modeChipText, paymentMode === m && styles.modeChipTextActive]}>{m}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Note</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="Short note / reference..."
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.label}>Description</Text>
          <TextInput
            style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
            value={description}
            onChangeText={setDescription}
            placeholder="Full description..."
            placeholderTextColor="#94A3B8"
            multiline
          />

          <Pressable
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.submitBtnText}>Submit Daily Account Entry</Text>
            )}
          </Pressable>
        </View>

        {/* Strict Privacy Notice OR Ledger */}
        {!canViewAndEdit ? (
          <View style={styles.privateNoticeCard}>
            <Ionicons name="lock-closed" size={26} color="#64748B" />
            <Text style={styles.privateTitle}>Records Are Private</Text>
            <Text style={styles.privateDesc}>
              Only Super Admin, Manager, and Accountant can view, check, or edit Daily Account entries.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={styles.totalsGrid}>
              <View style={styles.totalBox}>
                <Text style={styles.totalLbl}>TOTAL</Text>
                <Text style={styles.totalVal}>₹{totals.total.toLocaleString()}</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={[styles.totalLbl, { color: '#2563EB' }]}>ONLINE</Text>
                <Text style={[styles.totalVal, { color: '#1D4ED8' }]}>₹{totals.online.toLocaleString()}</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={[styles.totalLbl, { color: '#059669' }]}>CASH</Text>
                <Text style={[styles.totalVal, { color: '#047857' }]}>₹{totals.cash.toLocaleString()}</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={[styles.totalLbl, { color: '#D97706' }]}>CHECK</Text>
                <Text style={[styles.totalVal, { color: '#B45309' }]}>₹{totals.check.toLocaleString()}</Text>
              </View>
            </View>

            <View style={styles.modeRow}>
              {(['ALL', 'Online', 'Cash', 'Check'] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[styles.modeChip, filterMode === m && styles.modeChipDark]}
                  onPress={() => setFilterMode(m)}
                >
                  <Text style={[styles.modeChipText, filterMode === m && styles.modeChipTextActive]}>{m}</Text>
                </Pressable>
              ))}
            </View>

            {loading ? (
              <ActivityIndicator color="#002FA7" style={{ marginTop: 20 }} />
            ) : items.length === 0 ? (
              <Text style={styles.emptyText}>No entries recorded yet.</Text>
            ) : (
              items.map((item) => (
                <View key={item.id} style={styles.ledgerCard}>
                  <View style={styles.ledgerTop}>
                    <Text style={styles.ledgerGadi}>{item.gadiNumber}</Text>
                    <View style={styles.ledgerModePill}>
                      <Text style={styles.ledgerModeText}>{item.paymentMode}</Text>
                    </View>
                    <Text style={styles.ledgerAmt}>₹{Number(item.amount).toLocaleString()}</Text>
                  </View>
                  {item.note ? <Text style={styles.ledgerNote}>{item.note}</Text> : null}
                  {item.description ? <Text style={styles.ledgerDesc}>{item.description}</Text> : null}
                  <View style={styles.ledgerFooter}>
                    <Text style={styles.ledgerMeta}>
                      By {item.createdByName || 'Staff'} • {new Date(item.createdAt).toLocaleDateString('en-IN')}
                    </Text>
                    <Pressable style={styles.editBtn} onPress={() => setEditingItem({ ...item })}>
                      <Ionicons name="create-outline" size={14} color="#002FA7" />
                      <Text style={styles.editBtnText}>Edit</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Edit Modal (Super Admin, Manager, Accountant) */}
      <Modal visible={!!editingItem} transparent animationType="fade" onRequestClose={() => setEditingItem(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => setEditingItem(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.cardTitle}>Edit Daily Account Entry</Text>
            {editingItem && (
              <>
                <Text style={styles.label}>Gadi Number</Text>
                <TextInput
                  style={styles.input}
                  value={editingItem.gadiNumber}
                  onChangeText={(v) => setEditingItem({ ...editingItem, gadiNumber: v.toUpperCase() })}
                />
                <Text style={styles.label}>Amount (₹)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={String(editingItem.amount)}
                  onChangeText={(v) => setEditingItem({ ...editingItem, amount: Number(v) || 0 })}
                />
                <Text style={styles.label}>Payment Mode</Text>
                <View style={styles.modeRow}>
                  {(['Online', 'Cash', 'Check'] as const).map((m) => (
                    <Pressable
                      key={m}
                      style={[styles.modeChip, editingItem.paymentMode === m && styles.modeChipActive]}
                      onPress={() => setEditingItem({ ...editingItem, paymentMode: m })}
                    >
                      <Text style={[styles.modeChipText, editingItem.paymentMode === m && styles.modeChipTextActive]}>
                        {m}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>Note</Text>
                <TextInput
                  style={styles.input}
                  value={editingItem.note}
                  onChangeText={(v) => setEditingItem({ ...editingItem, note: v })}
                />
                <Text style={styles.label}>Description</Text>
                <TextInput
                  style={styles.input}
                  value={editingItem.description}
                  onChangeText={(v) => setEditingItem({ ...editingItem, description: v })}
                />
                <Pressable style={styles.submitBtn} onPress={handleSaveEdit} disabled={savingEdit}>
                  <Text style={styles.submitBtnText}>{savingEdit ? 'Saving...' : 'Save Changes'}</Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <AppFooter active="home" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: '#0F172A' },
  headerSub: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  lockPillText: { fontSize: 10, fontWeight: '800', color: '#B45309' },
  scroll: { flex: 1, backgroundColor: '#F8FAFC' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '900', color: '#0F172A', marginBottom: 4 },
  label: { fontSize: 11, fontWeight: '800', color: '#475569', textTransform: 'uppercase' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  modeChipActive: { backgroundColor: '#002FA7', borderColor: '#002FA7' },
  modeChipDark: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  modeChipText: { fontSize: 12, fontWeight: '800', color: '#475569' },
  modeChipTextActive: { color: '#FFFFFF' },
  submitBtn: {
    backgroundColor: '#002FA7',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 6,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  privateNoticeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 6,
  },
  privateTitle: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  privateDesc: { fontSize: 12, color: '#64748B', textAlign: 'center', lineHeight: 18 },
  totalsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  totalBox: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  totalLbl: { fontSize: 10, fontWeight: '800', color: '#64748B' },
  totalVal: { fontSize: 16, fontWeight: '900', color: '#0F172A', marginTop: 2 },
  emptyText: { textAlign: 'center', color: '#94A3B8', fontWeight: '700', marginTop: 16 },
  ledgerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 5,
  },
  ledgerTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ledgerGadi: { fontSize: 14, fontWeight: '900', color: '#0F172A', flex: 1 },
  ledgerModePill: { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  ledgerModeText: { fontSize: 10, fontWeight: '800', color: '#1D4ED8' },
  ledgerAmt: { fontSize: 15, fontWeight: '900', color: '#059669' },
  ledgerNote: { fontSize: 12, fontWeight: '700', color: '#334155' },
  ledgerDesc: { fontSize: 11, color: '#64748B' },
  ledgerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  ledgerMeta: { fontSize: 10, color: '#94A3B8', fontWeight: '600' },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  editBtnText: { fontSize: 11, fontWeight: '800', color: '#002FA7' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, gap: 8 },
});
