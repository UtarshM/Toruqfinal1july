import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  QUOTATION_GUIDE_DATASETS,
  datasetFields,
  type QuotationGuideDataset,
} from '../../data/quotationGuideData';
import { SheetView } from '../SheetView';

interface Props {
  visible: boolean;
  dataset: QuotationGuideDataset | null;
  row: Record<string, unknown> | null;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSave: (row: Record<string, unknown>) => void;
}

/** Bottom sheet to edit the cells of one Quotation Guide row (Super Admin / Manager). */
export default function RowEditSheet({ visible, dataset, row, saving, error, onClose, onSave }: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!row) return;
    const d: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) d[k] = v === null || v === undefined ? '' : String(v);
    setDraft(d);
  }, [row]);

  if (!dataset || !row) return null;
  const fields = datasetFields(dataset);
  const keys = [...fields.map((f) => f.key), ...Object.keys(row).filter((k) => !fields.some((f) => f.key === k))];
  const label = QUOTATION_GUIDE_DATASETS.find((d) => d.name === dataset)?.label || dataset;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <SheetView style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Edit row</Text>
              <Text style={styles.sub}>{label}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color="#0F172A" />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
            {keys.map((k) => {
              const type = fields.find((f) => f.key === k)?.type || 'string';
              return (
                <View key={k}>
                  <Text style={styles.fieldLabel}>
                    {k}
                    {type !== 'string' ? ` (${type})` : ''}
                  </Text>
                  <TextInput
                    style={[styles.input, type === 'string' && styles.inputMulti]}
                    value={draft[k] ?? ''}
                    onChangeText={(v) => setDraft((p) => ({ ...p, [k]: v }))}
                    multiline={type === 'string'}
                    keyboardType={type === 'number' ? 'decimal-pad' : 'default'}
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              );
            })}
          </ScrollView>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.footer}>
            <Pressable style={[styles.btn, styles.btnGhost]} onPress={onClose} disabled={saving}>
              <Text style={styles.btnGhostText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnPrimary, saving && { opacity: 0.6 }]} onPress={() => onSave(draft)} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.btnPrimaryText}>Save</Text>}
            </Pressable>
          </View>
        </SheetView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: { fontSize: 15, fontWeight: '900', color: '#0F172A' },
  sub: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  fieldLabel: { fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  inputMulti: { minHeight: 42, textAlignVertical: 'top' },
  error: { color: '#DC2626', fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingTop: 6 },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10 },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: '#F1F5F9' },
  btnGhostText: { fontSize: 13, fontWeight: '800', color: '#334155' },
  btnPrimary: { backgroundColor: '#002FA7' },
  btnPrimaryText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
});
