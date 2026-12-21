import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SheetView } from '../SheetView';

export const C = {
  text: '#0F172A',
  muted: '#64748B',
  faint: '#94A3B8',
  border: '#E2E8F0',
  soft: '#F8FAFC',
  primary: '#002FA7',
  green: '#059669',
  red: '#E11D48',
  amber: '#D97706',
};

export const money = (n: number | string | null | undefined) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(`${s}T00:00:00Z`).getTime());

export const isHm = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Format an ISO / YYYY-MM-DD date as DD/MM/YYYY without timezone drift. */
export const fmtDate = (v?: string | null) => {
  if (!v) return '—';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const STATUS: Record<string, { color: string; label: string }> = {
  pending: { color: C.amber, label: 'Pending' },
  approved: { color: C.green, label: 'Approved' },
  rejected: { color: C.red, label: 'Rejected' },
  closed: { color: C.muted, label: 'Closed' },
};

export function StatusChip({ status }: { status?: string }) {
  const s = STATUS[String(status || '').toLowerCase()] || { color: C.muted, label: status || '—' };
  return (
    <View style={[ui.chip, { backgroundColor: s.color + '1A' }]}>
      <Text style={[ui.chipText, { color: s.color }]}>{s.label}</Text>
    </View>
  );
}

export function Btn({
  label,
  onPress,
  color = C.primary,
  icon,
  outline,
  disabled,
  loading,
  small,
}: {
  label: string;
  onPress: () => void;
  color?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  outline?: boolean;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        ui.btn,
        small && ui.btnSmall,
        outline ? { borderWidth: 1.5, borderColor: color, backgroundColor: '#FFF' } : { backgroundColor: color },
        off && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={outline ? color : '#FFF'} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 14 : 16} color={outline ? color : '#FFF'} /> : null}
          <Text style={[ui.btnText, small && { fontSize: 13 }, { color: outline ? color : '#FFF' }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={ui.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[ui.segItem, on && ui.segItemOn]}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
          >
            <Text style={[ui.segText, on && { color: C.primary }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Sheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={ui.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <SheetView style={ui.sheet}>
          <View style={ui.grabber} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[ui.sheetTitle, { flex: 1 }]}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={C.muted} />
            </Pressable>
          </View>
          {subtitle ? <Text style={ui.sheetSub}>{subtitle}</Text> : null}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingTop: 6 }}>
            {children}
          </ScrollView>
        </SheetView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function StateView({
  loading,
  error,
  empty,
  onRetry,
}: {
  loading?: boolean;
  error?: string | null;
  empty?: string | null;
  onRetry?: () => void;
}) {
  if (loading) {
    return (
      <View style={ui.state}>
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }
  if (error) {
    return (
      <View style={ui.state}>
        <Ionicons name="alert-circle-outline" size={22} color={C.red} />
        <Text style={[ui.muted, { textAlign: 'center' }]}>{error}</Text>
        {onRetry ? <Btn small outline label="Retry" icon="refresh" onPress={onRetry} /> : null}
      </View>
    );
  }
  if (empty) {
    return (
      <View style={ui.state}>
        <Ionicons name="file-tray-outline" size={22} color={C.faint} />
        <Text style={ui.muted}>{empty}</Text>
      </View>
    );
  }
  return null;
}

export const ui = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  h: { fontSize: 15, fontWeight: '800', color: C.text },
  title: { fontSize: 14, fontWeight: '700', color: C.text },
  muted: { fontSize: 12, color: C.muted },
  label: { fontSize: 11, fontWeight: '700', color: C.muted, letterSpacing: 1, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  chipText: { fontSize: 11, fontWeight: '800' },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  btnText: { fontWeight: '800', fontSize: 14 },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: C.text,
    backgroundColor: C.soft,
  },
  helper: { fontSize: 12, color: C.muted, lineHeight: 17 },
  seg: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 12, padding: 3 },
  segItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  segItemOn: { backgroundColor: '#FFF', shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 4, elevation: 1 },
  segText: { fontSize: 13, fontWeight: '700', color: C.muted },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    gap: 6,
    maxHeight: '88%',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 6 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  sheetSub: { fontSize: 13, color: C.muted },
  state: { alignItems: 'center', justifyContent: 'center', paddingVertical: 20, gap: 8 },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: C.green },
});
