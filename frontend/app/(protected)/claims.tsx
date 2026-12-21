import React, { useState, useCallback, useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, ScrollView } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '../../src/utils/api';
import { Colors, Spacing, FontSize, BorderRadius, StatusColors } from '../../src/utils/theme';
import { pendingFields } from '../../src/utils/claimFields';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { useCacheStore } from '../../src/store/cacheStore';
import Sidebar from '../../src/components/Sidebar';
import ClaimForm from '../../src/components/claims/ClaimForm';
import ClaimDetails from '../../src/components/claims/ClaimDetails';

export default function ClaimsScreen() {
  const { user } = useAuth();
  const { cache, setCache, loadCache } = useCacheStore();

  const [items, setItems] = useState<any[]>(cache['/claims']?.items || []);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  /** Open form: 'new', or the claim being completed */
  const [formFor, setFormFor] = useState<any>(null);

  // Load cache on mount
  useEffect(() => {
    loadCache().then(() => {
      const cached = cache['/claims'];
      if (cached && cached.items) {
        setItems(cached.items);
      }
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const params = filter !== 'all' ? `?status=${filter}` : '';
      const data = await api.get<any[]>(`/claims${params}`);
      const arr = Array.isArray(data) ? data : (data as any).items || [];
      setItems(arr);
      setLoadError(false);
      setCache('/claims', { items: arr });
    } catch (e) {
      console.error('[ClaimsScreen] Failed to load claims', e);
      setLoadError(true);
    }
  }, [filter, setCache]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Sidebar Component */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={styles.menuBtn}>
          <Ionicons name="menu-outline" size={26} color={Colors.text} />
        </Pressable>
        <Text style={styles.title}>Claims</Text>
        <Pressable style={styles.addBtn} onPress={() => setFormFor('new')} accessibilityRole="button" accessibilityLabel="New claim">
          <Ionicons name="add" size={22} color={Colors.primary} />
        </Pressable>
      </View>

      {/* Filter Row */}
      <View style={{ height: 50 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {['all','filed','under_review','surveyor_assigned','approved','rejected','settled'].map(s => (
            <Pressable key={s} style={[styles.chip, filter === s && styles.chipActive]} onPress={() => setFilter(s)}>
              <Text style={[styles.chipText, filter === s && styles.chipTextActive]}>{s === 'all' ? 'All' : s.replace(/_/g, ' ')}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* List */}
      <FlatList 
        data={items} 
        keyExtractor={i => i.id} 
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="shield-outline" size={48} color={Colors.textLight} />
            <Text style={styles.emptyText}>{loadError ? 'Could not load claims. Pull down to try again.' : 'No claims'}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const sc = StatusColors[item.status] || StatusColors.filed;
          const pending = pendingFields(item).length;
          return (
            <Pressable style={styles.card} onPress={() => setSelected(item)} accessibilityRole="button">
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.vehicleNumber || item.policyNumber || 'Claim'}</Text>
                  <Text style={styles.cardMeta}>
                    {[item.contactPersonName || item.customerName, item.claimCoverageType || item.claimType, item.claimNumber].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: sc.bg }]}><Text style={[styles.badgeText, { color: sc.text }]}>{item.status?.replace(/_/g, ' ')}</Text></View>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.amount}>{item.estimatedLoss || item.claimAmount ? `₹${Number(item.estimatedLoss || item.claimAmount).toLocaleString('en-IN')}` : ''}</Text>
                <Text style={[styles.cardDate, { color: pending ? '#B45309' : '#047857', fontWeight: '700' }]}>{pending ? `${pending} pending` : 'Complete'}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      {selected && !formFor && (
        <ClaimDetails claim={selected} onClose={() => setSelected(null)} onEdit={() => setFormFor(selected)} />
      )}
      {formFor && (
        <ClaimForm
          claim={formFor === 'new' ? undefined : formFor}
          defaultEmail={user?.email || ''}
          onClose={() => setFormFor(null)}
          onSaved={(saved) => {
            setSelected(formFor === 'new' ? saved : { ...formFor, ...saved });
            setFormFor(null);
            load();
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: Spacing.md, backgroundColor: '#FFFFFF' },
  menuBtn: { padding: Spacing.xs },
  title: { flex: 1, fontSize: FontSize.xxl, fontWeight: '900', color: Colors.text },
  addBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.primaryLight, justifyContent: 'center', alignItems: 'center' },
  filterRow: { flexDirection: 'row', paddingHorizontal: Spacing.md, gap: Spacing.sm, height: 38, marginTop: Spacing.sm },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.sm, borderWidth: 1, borderColor: Colors.border, justifyContent: 'center', height: 32 },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textMuted, textTransform: 'capitalize' },
  chipTextActive: { color: Colors.white },
  card: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.sm, padding: Spacing.lg, marginHorizontal: Spacing.md, marginBottom: Spacing.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardName: { fontSize: FontSize.lg - 2, fontWeight: '800', color: Colors.text },
  cardMeta: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2, textTransform: 'capitalize' },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.sm },
  badgeText: { fontSize: FontSize.xs, fontWeight: '700', textTransform: 'capitalize' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.md },
  amount: { fontSize: FontSize.lg, fontWeight: '900', color: Colors.text },
  cardDate: { fontSize: FontSize.sm, color: Colors.textMuted },
  empty: { alignItems: 'center', paddingTop: 60, gap: Spacing.md },
  emptyText: { fontSize: FontSize.md, color: Colors.textMuted },
});
