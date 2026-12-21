import React, { useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { api } from '../../utils/api';
import { CLAIM_FIELDS, CLAIM_SECTIONS, ClaimField, claimToForm, splitRefs } from '../../utils/claimFields';
import { Spacing } from '../../utils/theme';
import DatePickerSelector from '../DatePickerSelector';
import { Field, FullScreen, PrimaryButton, PrivateFileField, SelectField, TextField, TimeField, f as styles } from '../fields';

interface Props {
  /** Claim to complete or correct; leave out for a new one. */
  claim?: any;
  defaultEmail?: string;
  onClose: () => void;
  onSaved: (claim: any) => void;
}

/** Asks before throwing away what was typed (Alert has no buttons on the web). */
export function confirmDiscard(onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm('Close without saving? What you entered will be lost.')) onYes();
    return;
  }
  Alert.alert('Close without saving?', 'What you entered will be lost.', [
    { text: 'Keep filling', style: 'cancel' },
    { text: 'Close', style: 'destructive', onPress: onYes },
  ]);
}

/** The 24-question claim form. Only the starred questions are needed to save. */
export default function ClaimForm({ claim, defaultEmail = '', onClose, onSaved }: Props) {
  const [initial] = useState(() => (claim ? claimToForm(claim) : { ...claimToForm(null), email: defaultEmail }));
  const [form, setForm] = useState(initial);
  const [uploads, setUploads] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const changed = CLAIM_FIELDS.filter((q) => form[q.key] !== initial[q.key]);
  const close = () => (saving ? undefined : changed.length ? confirmDiscard(onClose) : onClose());

  const save = async () => {
    const missing = CLAIM_FIELDS.filter((q) => q.required && !form[q.key].trim());
    if (missing.length) return setError(`Please fill: ${missing.map((q) => q.label).join(', ')}.`);
    setError('');
    setSaving(true);
    try {
      const saved = claim
        ? await api.patch('/claims', { id: claim.id, ...Object.fromEntries(changed.map((q) => [q.key, form[q.key]])) })
        : await api.post('/claims', form);
      onSaved(saved);
    } catch (e: any) {
      setError(e?.message || 'Could not save the claim. Please try again.');
      setSaving(false);
    }
  };

  const input = (q: ClaimField) => {
    const value = form[q.key];
    const onChange = (v: string) => set(q.key, v);
    switch (q.type) {
      case 'file':
        return (
          <PrivateFileField
            value={splitRefs(value)}
            onChange={(refs) => onChange(refs.join('\n'))}
            target={{ scope: 'claims', field: q.key }}
            {...q.file!}
            onBusy={(busy) => setUploads((n) => n + (busy ? 1 : -1))}
          />
        );
      case 'select':
        return <SelectField label={q.label} value={value} options={q.options!} onChange={onChange} />;
      case 'date':
        return <DatePickerSelector label="" value={value} onChange={onChange} maxYear={new Date().getFullYear()} placeholder="DD/MM/YYYY" />;
      case 'time':
        return <TimeField value={value} onChange={onChange} />;
      default:
        return (
          <TextField
            value={value}
            placeholder={q.placeholder}
            multiline={q.type === 'textarea'}
            keyboardType={{ mobile: 'phone-pad', number: 'numeric', email: 'email-address' }[q.type as string] as any}
            autoCapitalize={q.key === 'vehicleRegNumber' ? 'characters' : q.type === 'email' ? 'none' : 'sentences'}
            onChangeText={(t) => onChange(q.key === 'vehicleRegNumber' ? t.toUpperCase() : t)}
            accessibilityLabel={q.label}
          />
        );
    }
  };

  return (
    <FullScreen
      title={claim ? 'Complete / edit claim' : 'New claim form'}
      subtitle="* is needed now. The rest can be added later."
      onClose={close}
      footer={
        <>
          {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          <PrimaryButton title={saving ? 'Saving…' : uploads > 0 ? 'Uploading…' : claim ? 'Save changes' : 'Save claim'} onPress={save} disabled={saving || uploads > 0} />
        </>
      }
    >
      {CLAIM_SECTIONS.map((s) => (
        <View key={s.title} style={{ gap: Spacing.lg }}>
          <Text style={styles.section}>{s.title}</Text>
          {s.fields.map((q) => <Field key={q.key} label={q.label} required={q.required}>{input(q)}</Field>)}
        </View>
      ))}
    </FullScreen>
  );
}
