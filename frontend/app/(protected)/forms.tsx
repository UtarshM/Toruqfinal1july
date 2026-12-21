import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../src/utils/api';
import { BorderRadius, Colors, FontSize, Spacing } from '../../src/utils/theme';
import Sidebar from '../../src/components/Sidebar';
import FormFill from '../../src/components/forms/FormFill';
import FormResponses from '../../src/components/forms/FormResponses';

const STATUS: Record<string, { label: string; bg: string; text: string }> = {
  draft: { label: 'Draft', bg: '#F1F5F9', text: '#475569' },
  published: { label: 'Open', bg: '#ECFDF5', text: '#047857' },
  closed: { label: 'Closed', bg: '#FFF1F2', text: '#BE123C' },
};

/** Forms to fill and their responses. Forms are made in the admin panel. */
export default function FormsScreen() {
  const [data, setData] = useState<{ canManage: boolean; forms: any[] } | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<{ mode: 'fill' | 'responses'; form: any } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.get('/forms'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load forms');
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const manage = !!data?.canManage;
  const empty = error ? 'Could not load forms. Pull down to try again.' : !data ? 'Loading…' : manage ? 'No forms yet. Make one in the admin panel, under Forms.' : 'No forms for you right now';

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <View style={s.header}>
        <Pressable onPress={() => setSidebarOpen(true)} style={{ padding: Spacing.xs }} accessibilityRole="button" accessibilityLabel="Open menu">
          <Ionicons name="menu-outline" size={26} color={Colors.text} />
        </Pressable>
        <Text style={s.title}>Forms</Text>
      </View>

      <FlatList
        data={data?.forms || []}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={Colors.primary} />}
        ListEmptyComponent={<Text style={s.empty}>{empty}</Text>}
        renderItem={({ item }) => {
          const st = STATUS[item.status] || STATUS.draft;
          const count = manage ? item.responseCount : item.myResponses;
          return (
            <View style={s.card}>
              <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' }}>
                <Text style={s.name}>{item.title}</Text>
                {(manage || item.status !== 'published') && (
                  <Text style={[s.badge, { backgroundColor: st.bg, color: st.text }]}>{st.label}</Text>
                )}
              </View>
              {!!item.description && <Text style={s.meta} numberOfLines={2}>{item.description}</Text>}
              <Text style={s.meta}>{item.questionCount} question{item.questionCount === 1 ? '' : 's'}</Text>
              <View style={s.actions}>
                {item.canFill && (
                  <Pressable style={[s.button, { backgroundColor: Colors.primary }]} onPress={() => setView({ mode: 'fill', form: item })} accessibilityRole="button">
                    <Text style={[s.buttonText, { color: Colors.white }]}>Fill form</Text>
                  </Pressable>
                )}
                {count > 0 && (
                  <Pressable style={[s.button, { backgroundColor: Colors.primaryLight }]} onPress={() => setView({ mode: 'responses', form: item })} accessibilityRole="button">
                    <Text style={[s.buttonText, { color: Colors.primary }]}>{manage ? 'Responses' : 'My responses'} ({count})</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        }}
      />

      {view?.mode === 'fill' && (
        <FormFill formId={view.form.id} title={view.form.title} onClose={() => setView(null)} onSent={() => { setView(null); load(); }} />
      )}
      {view?.mode === 'responses' && <FormResponses formId={view.form.id} title={view.form.title} onClose={() => setView(null)} />}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: FontSize.xxl, fontWeight: '900', color: Colors.text },
  card: { borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.lg, padding: Spacing.lg, gap: 6, backgroundColor: Colors.surface },
  name: { flex: 1, fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  badge: { fontSize: FontSize.sm, fontWeight: '700', paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.sm, overflow: 'hidden' },
  meta: { fontSize: FontSize.sm, color: Colors.textMuted },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  button: { flex: 1, minHeight: 44, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: FontSize.md, fontWeight: '700' },
  empty: { textAlign: 'center', marginTop: 60, fontSize: FontSize.md, color: Colors.textMuted },
});
