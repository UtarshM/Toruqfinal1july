import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Sidebar from '../../src/components/Sidebar';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { Colors } from '../../src/utils/theme';

type CatType = 'INCOME' | 'EXPENSE' | 'BOTH';
interface Category { id: string; name: string; type: CatType; active: boolean; createdByName: string }

const API = '/finance/daily-accounts/categories';
const TYPE_LABEL: Record<CatType, string> = { INCOME: 'Income', EXPENSE: 'Expense', BOTH: 'Both' };
const errMsg = (e: any, fb: string) => e?.message || fb;

function TypePicker({ value, onChange }: { value: CatType; onChange: (t: CatType) => void }) {
  return (
    <View style={s.typeRow}>
      {(['INCOME', 'EXPENSE', 'BOTH'] as const).map((t) => (
        <Pressable
          key={t}
          style={[s.typeChip, value === t && s.typeChipOn]}
          onPress={() => onChange(t)}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === t }}
        >
          <Text style={[s.typeText, value === t && s.typeTextOn]}>{TYPE_LABEL[t]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Admin and Manager make the categories picked when adding Hisab. */
export default function HisabCategoriesScreen() {
  const { user, hasPermission } = useAuth();
  const role = String(user?.role || '').toUpperCase();
  const canManage =
    role.includes('SUPER') || role === 'ADMIN' || (role.includes('MANAGER') && !role.includes('HR')) || hasPermission('hisab.categories');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<CatType>('EXPENSE');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<CatType>('BOTH');

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ items: Category[] }>(`${API}?all=1`);
      setItems(r?.items || []);
    } catch (e) {
      Alert.alert('Error', errMsg(e, 'Could not load categories.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const send = async (method: 'post' | 'patch', body: object) => {
    setBusy(true);
    try {
      const r = await api[method]<{ items: Category[] }>(API, body);
      if (r?.items) setItems(r.items);
      return true;
    } catch (e) {
      Alert.alert('Error', errMsg(e, 'Could not save.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!name.trim()) return Alert.alert('Required', 'Enter a category name.');
    if (await send('post', { name, type })) setName('');
  };

  const remove = (c: Category) =>
    Alert.alert('Remove category?', `"${c.name}" will not show in the drop-down. Old entries keep it.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => send('patch', { id: c.id, active: false }) },
    ]);

  const active = items.filter((c) => c.active);
  const removed = items.filter((c) => !c.active);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <View style={s.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={s.menuBtn} accessibilityLabel="Open menu">
          <Ionicons name="menu-outline" size={26} color={Colors.text} />
        </Pressable>
        <Text style={s.title}>Hisab Categories</Text>
      </View>

      {!canManage ? (
        <View style={s.center}>
          <Ionicons name="lock-closed-outline" size={32} color="#94A3B8" />
          <Text style={s.muted}>Only Admin and Manager can make Hisab categories.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={s.muted}>These show when anyone adds a Hisab entry.</Text>

          <View style={s.card}>
            <Text style={s.cardTitle}>New category</Text>
            <TextInput
              style={s.input}
              value={name}
              onChangeText={setName}
              maxLength={60}
              placeholder="e.g. Petrol, Office rent"
              placeholderTextColor="#94A3B8"
            />
            <Text style={s.label}>USED FOR</Text>
            <TypePicker value={type} onChange={setType} />
            <Pressable style={[s.addBtn, busy && { opacity: 0.6 }]} onPress={add} disabled={busy}>
              <Text style={s.addText}>Add</Text>
            </Pressable>
          </View>

          <View style={s.card}>
            <Text style={s.cardTitle}>Categories ({active.length})</Text>
            {loading ? <ActivityIndicator color={Colors.primary} /> : null}
            {!loading && active.length === 0 ? <Text style={s.muted}>No categories yet.</Text> : null}
            {active.map((c) =>
              editId === c.id ? (
                <View key={c.id} style={s.row}>
                  <View style={{ flex: 1, gap: 8 }}>
                    <TextInput style={s.input} value={editName} onChangeText={setEditName} maxLength={60} />
                    <TypePicker value={editType} onChange={setEditType} />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Pressable
                        style={[s.addBtn, { flex: 1 }]}
                        disabled={busy}
                        onPress={async () => {
                          if (await send('patch', { id: c.id, name: editName, type: editType })) setEditId(null);
                        }}
                      >
                        <Text style={s.addText}>Save</Text>
                      </Pressable>
                      <Pressable style={[s.cancelBtn, { flex: 1 }]} onPress={() => setEditId(null)}>
                        <Text style={s.cancelText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : (
                <View key={c.id} style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.name}>{c.name}</Text>
                    <Text style={s.small}>{TYPE_LABEL[c.type]}{c.createdByName ? ` · ${c.createdByName}` : ''}</Text>
                  </View>
                  <Pressable
                    hitSlop={8}
                    style={s.iconBtn}
                    accessibilityLabel={`Edit ${c.name}`}
                    onPress={() => { setEditId(c.id); setEditName(c.name); setEditType(c.type); }}
                  >
                    <Ionicons name="pencil-outline" size={18} color={Colors.primary} />
                  </Pressable>
                  <Pressable hitSlop={8} style={s.iconBtn} accessibilityLabel={`Remove ${c.name}`} onPress={() => remove(c)}>
                    <Ionicons name="trash-outline" size={18} color={Colors.error} />
                  </Pressable>
                </View>
              )
            )}
          </View>

          {removed.length > 0 ? (
            <View style={s.card}>
              <Text style={[s.cardTitle, { color: '#64748B' }]}>Removed ({removed.length})</Text>
              {removed.map((c) => (
                <View key={c.id} style={s.row}>
                  <Text style={[s.name, { flex: 1, color: '#94A3B8', textDecorationLine: 'line-through' }]}>{c.name}</Text>
                  <Pressable onPress={() => send('patch', { id: c.id, active: true })} disabled={busy}>
                    <Text style={s.back}>Bring back</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12, backgroundColor: Colors.surface, borderBottomWidth: 1, borderBottomColor: Colors.border },
  menuBtn: { padding: 2 },
  title: { fontSize: 18, fontWeight: '800', color: Colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  body: { padding: 16, gap: 14, paddingBottom: 40 },
  muted: { fontSize: 13, color: Colors.textMuted, textAlign: 'center' },
  card: { backgroundColor: Colors.surface, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 14, gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: '800', color: Colors.text },
  label: { fontSize: 11, fontWeight: '800', color: '#475569' },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, fontWeight: '600', color: Colors.text, backgroundColor: '#F8FAFC' },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeChip: { flex: 1, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: '#F1F5F9', alignItems: 'center' },
  typeChipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  typeText: { fontSize: 13, fontWeight: '800', color: '#475569' },
  typeTextOn: { color: '#FFFFFF' },
  addBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  addText: { color: '#FFFFFF', fontWeight: '800' },
  cancelBtn: { backgroundColor: '#F1F5F9', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: '#475569', fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  name: { fontSize: 14, fontWeight: '700', color: Colors.text },
  small: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  iconBtn: { padding: 6 },
  back: { color: Colors.primary, fontWeight: '800', fontSize: 13 },
});
