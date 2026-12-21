import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { displayAnswer } from '../../utils/formLogic';
import { fileNameOf, openFile } from '../../utils/privateUpload';
import { BorderRadius, Colors, FontSize, Spacing } from '../../utils/theme';
import { FullScreen, f as styles } from '../fields';

const pad = (n: number) => String(n).padStart(2, '0');
function sentAt(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${displayAnswer('time', `${pad(d.getHours())}:${pad(d.getMinutes())}`)}`;
}

/** Responses of one form. The server sends staff only their own; Admin and Manager get all. */
export default function FormResponses({ formId, title, onClose }: { formId: string; title: string; onClose: () => void }) {
  const [responses, setResponses] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<any>(null);

  useEffect(() => {
    api.get(`/forms/${formId}/responses`).then((r) => setResponses(r.responses)).catch((e) => setError(e.message));
  }, [formId]);

  return (
    <>
      <FullScreen title={title} subtitle={responses ? `${responses.length} response${responses.length === 1 ? '' : 's'}` : undefined} onClose={onClose}>
        {error ? <Text style={styles.error}>{error}</Text> : !responses ? <ActivityIndicator color={Colors.primary} /> : !responses.length ? (
          <Text style={[styles.help, { textAlign: 'center' }]}>No responses yet.</Text>
        ) : (
          <View>
            {responses.map((r) => (
              <Pressable key={r.id} style={s.row} onPress={() => setOpen(r)} accessibilityRole="button">
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{r.userName}</Text>
                  <Text style={styles.help}>{sentAt(r.createdAt)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </Pressable>
            ))}
          </View>
        )}
      </FullScreen>
      {open && (
        <FullScreen title={open.userName} subtitle={sentAt(open.createdAt)} onClose={() => setOpen(null)}>
          {open.questions.map((q: any) => {
            const value = open.answers[q.id];
            return (
              <View key={q.id} style={{ gap: 4 }}>
                <Text style={styles.help}>{q.title}</Text>
                {q.type === 'file' && value ? (
                  value.map((ref: string) => (
                    <Pressable key={ref} style={s.file} onPress={() => openFile(ref)} accessibilityRole="link">
                      <Ionicons name="document-outline" size={18} color={Colors.primary} />
                      <Text style={s.fileName} numberOfLines={1}>{fileNameOf(ref)}</Text>
                    </Pressable>
                  ))
                ) : (
                  <Text style={s.value}>{displayAnswer(q.type, value) || '—'}</Text>
                )}
              </View>
            );
          })}
        </FullScreen>
      )}
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, borderBottomWidth: 1, borderBottomColor: Colors.border },
  name: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text },
  value: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  file: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: Colors.primaryLight },
  fileName: { flex: 1, fontSize: FontSize.md, fontWeight: '600', color: Colors.primary },
});
