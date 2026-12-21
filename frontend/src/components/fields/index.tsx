/** Inputs shared by the claim form and the forms made in the form builder. */
import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BorderRadius, Colors, FontSize, Spacing } from '../../utils/theme';
import { SheetView } from '../SheetView';

export { default as PrivateFileField } from './PrivateFileField';

/** Label, help text and error around one input. */
export function Field({ label, required, help, error, children }: {
  label: string; required?: boolean; help?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={f.label}>{label}{required && <Text style={{ color: Colors.error }}> *</Text>}</Text>
      {!!help && <Text style={f.help}>{help}</Text>}
      {children}
      {!!error && <Text style={f.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

export function TextField({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      {...props}
      placeholderTextColor={Colors.textLight}
      style={[f.input, props.multiline && { height: 96, paddingTop: Spacing.md, textAlignVertical: 'top' }, style]}
    />
  );
}

/** Dropdown that opens a list from the bottom. */
export function SelectField({ label, value, options, onChange }: {
  label: string; value: string; options: string[]; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={[f.input, f.row]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${value || 'not chosen'}`}>
        <Text style={[f.inputText, !value && { color: Colors.textLight }]} numberOfLines={1}>{value || 'Choose'}</Text>
        <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={f.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel="Close" accessibilityRole="button" />
          <SheetView style={f.sheet}>
            <Text style={f.sheetTitle}>{label}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {options.map((o) => (
                <Pressable key={o} style={f.option} onPress={() => { onChange(o); setOpen(false); }}>
                  <Text style={[f.inputText, o === value && { color: Colors.primary, fontWeight: '700' }]}>{o}</Text>
                  {o === value && <Ionicons name="checkmark" size={20} color={Colors.primary} />}
                </Pressable>
              ))}
            </ScrollView>
          </SheetView>
        </View>
      </Modal>
    </>
  );
}

/** Hour, minute and AM/PM. Gives 'HH:MM' (24 hour), or '' until the time is complete. */
export function TimeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [h24, m0] = /^\d{2}:\d{2}$/.test(value) ? value.split(':').map(Number) : [NaN, NaN];
  const [hour, setHour] = useState(Number.isNaN(h24) ? '' : String(h24 % 12 || 12));
  const [minute, setMinute] = useState(Number.isNaN(m0) ? '' : String(m0).padStart(2, '0'));
  const [pm, setPm] = useState(h24 >= 12);

  const update = (h: string, m: string, isPm: boolean) => {
    setHour(h); setMinute(m); setPm(isPm);
    const ok = +h >= 1 && +h <= 12 && m.length === 2 && +m <= 59;
    onChange(ok ? `${String((+h % 12) + (isPm ? 12 : 0)).padStart(2, '0')}:${m}` : '');
  };
  const digits = (t: string) => t.replace(/\D/g, '').slice(0, 2);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
      <TextField style={f.time} keyboardType="number-pad" placeholder="HH" value={hour} onChangeText={(t) => update(digits(t), minute, pm)} accessibilityLabel="Hour" />
      <Text style={f.inputText}>:</Text>
      <TextField style={f.time} keyboardType="number-pad" placeholder="MM" value={minute} onChangeText={(t) => update(hour, digits(t), pm)} accessibilityLabel="Minute" />
      {[false, true].map((isPm) => (
        <Pressable key={String(isPm)} onPress={() => update(hour, minute, isPm)} accessibilityRole="radio" accessibilityState={{ selected: pm === isPm }}
          style={[f.ampm, pm === isPm && { backgroundColor: Colors.primary, borderColor: Colors.primary }]}>
          <Text style={[f.inputText, pm === isPm && { color: Colors.white, fontWeight: '700' }]}>{isPm ? 'PM' : 'AM'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Radio buttons or checkboxes. */
export function OptionList({ options, selected, multi, onPress }: {
  options: string[]; selected: string[]; multi?: boolean; onPress: (o: string) => void;
}) {
  return (
    <View>
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <Pressable key={o} style={f.choice} onPress={() => onPress(o)} accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }}>
            <Ionicons
              name={multi ? (on ? 'checkbox' : 'square-outline') : on ? 'radio-button-on' : 'radio-button-off'}
              size={22} color={on ? Colors.primary : Colors.textMuted}
            />
            <Text style={[f.inputText, { flex: 1 }]}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function RatingField({ value, max, onChange }: { value: string; max: number; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <Pressable key={n} style={{ padding: 6 }} onPress={() => onChange(value === String(n) ? '' : String(n))} accessibilityRole="button" accessibilityLabel={`${n} of ${max}`}>
          <Ionicons name={n <= Number(value) ? 'star' : 'star-outline'} size={32} color={n <= Number(value) ? Colors.warning : Colors.borderDark} />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Covers the current screen, with a title bar and an optional button fixed at
 * the bottom. A plain view, not a Modal: iOS cannot swap one Modal for another
 * or open the camera while a Modal is closing.
 */
export function FullScreen({ title, subtitle, onClose, footer, scrollRef, children }: {
  title: string; subtitle?: string; onClose: () => void; footer?: React.ReactNode;
  scrollRef?: React.RefObject<ScrollView | null>; children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const latestClose = useRef(onClose);
  useEffect(() => { latestClose.current = onClose; });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { latestClose.current(); return true; });
    return () => sub.remove();
  }, []);

  return (
    <KeyboardAvoidingView style={[StyleSheet.absoluteFill, { zIndex: 20, backgroundColor: Colors.background, paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={f.header}>
        <View style={{ flex: 1 }}>
          <Text style={f.title} numberOfLines={2}>{title}</Text>
          {!!subtitle && <Text style={f.help}>{subtitle}</Text>}
        </View>
        <Pressable hitSlop={10} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"><Ionicons name="close" size={26} color={Colors.text} /></Pressable>
      </View>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.xl, paddingBottom: footer ? Spacing.xxxl : insets.bottom + Spacing.xxxl }}
      >
        {children}
      </ScrollView>
      {!!footer && <SheetView style={f.footer} gap={12}>{footer}</SheetView>}
    </KeyboardAvoidingView>
  );
}

export function PrimaryButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [f.primary, (disabled || pressed) && { opacity: 0.6 }]}>
      <Text style={{ color: Colors.white, fontSize: FontSize.lg, fontWeight: '700' }}>{title}</Text>
    </Pressable>
  );
}

export const f = StyleSheet.create({
  label: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  help: { fontSize: FontSize.sm, color: Colors.textMuted, lineHeight: 17 },
  error: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.error },
  input: { minHeight: 50, borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, backgroundColor: Colors.surface, paddingHorizontal: Spacing.md, fontSize: FontSize.lg, color: Colors.text },
  inputText: { fontSize: FontSize.lg, color: Colors.text },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  time: { width: 64, textAlign: 'center' },
  ampm: { minHeight: 50, minWidth: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 44 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: Colors.white, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, maxHeight: '75%', paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  sheetTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text, marginBottom: Spacing.sm },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, borderBottomWidth: 1, borderBottomColor: Colors.surfaceMuted },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: FontSize.xl, fontWeight: '800', color: Colors.text },
  footer: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, gap: Spacing.sm },
  primary: { minHeight: 52, borderRadius: BorderRadius.md, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.primary },
});
