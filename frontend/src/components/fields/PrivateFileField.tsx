import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BorderRadius, Colors, FontSize, Spacing } from '../../utils/theme';
import type { FileAccept } from '../../utils/formLogic';
import { Source, UploadTarget, fileNameOf, openFile, pickFiles, sourcesFor, storageMaxMb, uploadPrivate } from '../../utils/privateUpload';

const SOURCE: Record<Source, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  photo: { label: 'Photo', icon: 'camera-outline' },
  video: { label: 'Video', icon: 'videocam-outline' },
  gallery: { label: 'Gallery', icon: 'images-outline' },
  file: { label: 'File', icon: 'document-attach-outline' },
};

interface Props {
  value: string[];
  onChange: (refs: string[]) => void;
  target: UploadTarget;
  accept: FileAccept;
  maxMb: number;
  maxFiles: number;
  /** True while uploading, so the form can hold its Save button. */
  onBusy?: (busy: boolean) => void;
}

/** Camera / gallery / file buttons with upload progress, open and remove. */
export default function PrivateFileField({ value, onChange, target, accept, maxMb, maxFiles, onBusy }: Props) {
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null);
  const [error, setError] = useState('');
  const [storageMb, setStorageMb] = useState(50);
  const picking = useRef(false);
  const limit = Math.min(maxMb, storageMb);
  const room = maxFiles - value.length;

  useEffect(() => { storageMaxMb().then(setStorageMb); }, []);

  const add = async (source: Source) => {
    if (picking.current) return;
    picking.current = true;
    setError('');
    onBusy?.(true);
    let refs = value;
    try {
      const files = await pickFiles(source, accept, room);
      for (const file of files.slice(0, room)) {
        if (file.size > limit * 1024 * 1024) throw new Error(`${file.name} is larger than ${limit} MB.`);
        setProgress({ name: file.name, pct: 0 });
        const ref = await uploadPrivate(file, target, (pct) => setProgress({ name: file.name, pct }));
        refs = [...refs, ref];
        onChange(refs);
      }
    } catch (e: any) {
      setError(e?.message || 'Upload failed. Please try again.');
    } finally {
      picking.current = false;
      setProgress(null);
      onBusy?.(false);
    }
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      {value.map((ref) => (
        <View key={ref} style={s.file}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Pressable style={{ flex: 1 }} onPress={() => openFile(ref)} accessibilityRole="link">
            <Text style={s.fileName} numberOfLines={1}>{fileNameOf(ref)}</Text>
          </Pressable>
          <Pressable
            hitSlop={10}
            disabled={!!progress}
            onPress={() => onChange(value.filter((r) => r !== ref))}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${fileNameOf(ref)}`}
          >
            <Ionicons name="close" size={20} color={Colors.textMuted} />
          </Pressable>
        </View>
      ))}

      {progress ? (
        <View style={s.progress}>
          <ActivityIndicator size="small" color={Colors.primary} />
          <Text style={s.fileName} numberOfLines={1}>Uploading {progress.name}… {progress.pct ? `${progress.pct}%` : ''}</Text>
        </View>
      ) : (
        room > 0 && (
          <>
            <View style={s.buttons}>
              {sourcesFor(accept).map((src) => (
                <Pressable key={src} style={({ pressed }) => [s.button, pressed && { backgroundColor: Colors.primaryLight }]} onPress={() => add(src)} accessibilityRole="button">
                  <Ionicons name={SOURCE[src].icon} size={20} color={Colors.primary} />
                  <Text style={s.buttonText}>{SOURCE[src].label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.hint}>Up to {maxFiles} file{maxFiles > 1 ? 's' : ''}, max {limit} MB each</Text>
          </>
        )
      )}
      {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  file: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.successBg, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, minHeight: 44 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.primaryLight, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, minHeight: 48 },
  fileName: { flexShrink: 1, fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  button: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: Colors.borderDark, borderStyle: 'dashed', borderRadius: BorderRadius.md, backgroundColor: Colors.surface },
  buttonText: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.primary },
  hint: { fontSize: FontSize.sm, color: Colors.textMuted },
  error: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.error },
});
