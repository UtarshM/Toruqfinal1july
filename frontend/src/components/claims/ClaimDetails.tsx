import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CLAIM_SECTIONS, ClaimField, columnOf, pendingFields, splitRefs } from '../../utils/claimFields';
import { displayAnswer } from '../../utils/formLogic';
import { fileNameOf, openFile } from '../../utils/privateUpload';
import { BorderRadius, Colors, FontSize, Spacing } from '../../utils/theme';
import { FullScreen, PrimaryButton, f as styles } from '../fields';

function show(q: ClaimField, claim: any): string {
  const v = claim[columnOf(q)];
  if (v === null || v === undefined || v === '') return '';
  if (q.type === 'date') return displayAnswer('date', String(v).slice(0, 10));
  if (q.type === 'time') return /^\d{2}:\d{2}$/.test(v) ? displayAnswer('time', v) : String(v);
  if (q.key === 'estimatedLoss') return `₹${Number(v).toLocaleString('en-IN')}`;
  return String(v);
}

/** Every answer of one claim; unanswered ones show as Pending. */
export default function ClaimDetails({ claim, onClose, onEdit }: { claim: any; onClose: () => void; onEdit: () => void }) {
  const pending = pendingFields(claim).length;
  return (
    <FullScreen
      title={claim.vehicleNumber || 'Claim'}
      subtitle={[claim.claimNumber, String(claim.status || '').replace(/_/g, ' ')].filter(Boolean).join(' · ')}
      onClose={onClose}
      footer={<PrimaryButton title={pending ? `Add pending details (${pending})` : 'Edit claim'} onPress={onEdit} />}
    >
      {CLAIM_SECTIONS.map((sec) => (
        <View key={sec.title} style={{ gap: Spacing.md }}>
          <Text style={styles.section}>{sec.title}</Text>
          {sec.fields.map((q) => {
            const files = q.type === 'file' ? splitRefs(claim[columnOf(q)]) : [];
            const text = show(q, claim);
            return (
              <View key={q.key} style={{ gap: 4 }}>
                <Text style={styles.help}>{q.label}</Text>
                {files.map((ref) => (
                  <Pressable key={ref} style={d.file} onPress={() => openFile(ref)} accessibilityRole="link">
                    <Ionicons name="document-outline" size={18} color={Colors.primary} />
                    <Text style={d.fileName} numberOfLines={1}>{fileNameOf(ref)}</Text>
                    <Ionicons name="open-outline" size={16} color={Colors.primary} />
                  </Pressable>
                ))}
                {!files.length && <Text style={text ? d.value : d.pending}>{text || 'Pending'}</Text>}
              </View>
            );
          })}
        </View>
      ))}
    </FullScreen>
  );
}

const d = StyleSheet.create({
  value: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  pending: { fontSize: FontSize.md, fontWeight: '700', color: '#B45309' },
  file: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: Colors.primaryLight },
  fileName: { flex: 1, fontSize: FontSize.md, fontWeight: '600', color: Colors.primary },
});
