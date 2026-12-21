import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { api } from '../../utils/api';
import { Answers, Question, validateAnswers, visibleQuestions } from '../../utils/formLogic';
import { Colors, Spacing } from '../../utils/theme';
import { confirmDiscard } from '../claims/ClaimForm';
import DatePickerSelector from '../DatePickerSelector';
import {
  Field, FullScreen, OptionList, PrimaryButton, PrivateFileField, RatingField, SelectField, TextField, TimeField, f as styles,
} from '../fields';

/** Fill one form made in the form builder. */
export default function FormFill({ formId, title, onClose, onSent }: { formId: string; title: string; onClose: () => void; onSent: () => void }) {
  const [form, setForm] = useState<{ title: string; description: string; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [uploads, setUploads] = useState(0);
  const [sending, setSending] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const tops = useRef<Record<string, number>>({});

  useEffect(() => {
    api.get(`/forms/${formId}`).then(setForm).catch((e) => setMessage(e.message));
  }, [formId]);

  const set = (id: string, v: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [id]: v }));
    // The mark goes away once the question is answered again; Submit checks everything
    setErrors(({ [id]: _, ...rest }) => rest);
    setMessage('');
  };
  const close = () => {
    if (sending) return;
    if (Object.values(answers).some((v) => v.length)) confirmDiscard(onClose);
    else onClose();
  };

  const send = async () => {
    if (!form) return;
    const found = validateAnswers(form.questions, answers);
    setErrors(found);
    const first = form.questions.find((q) => found[q.id]);
    if (first) {
      setMessage('Please check the marked questions.');
      scroll.current?.scrollTo({ y: Math.max(0, (tops.current[first.id] || 0) - 12), animated: true });
      return;
    }
    setMessage('');
    setSending(true);
    try {
      await api.post(`/forms/${formId}/responses`, { answers });
      Alert.alert('Response sent', form.title);
      onSent();
    } catch (e: any) {
      setMessage(e?.message || 'Could not send the form. Please try again.');
      setSending(false);
    }
  };

  const input = (q: Question) => {
    const value = answers[q.id];
    const text = typeof value === 'string' ? value : '';
    const list = Array.isArray(value) ? value : [];
    const change = (v: string) => set(q.id, v);
    switch (q.type) {
      case 'dropdown':
        return <SelectField label={q.title} value={text} options={q.options || []} onChange={change} />;
      case 'choice':
      case 'yesno':
        // Tapping the chosen answer again clears it
        return <OptionList options={q.type === 'yesno' ? ['Yes', 'No'] : q.options || []} selected={[text]} onPress={(o) => change(o === text ? '' : o)} />;
      case 'checkboxes':
        return <OptionList multi options={q.options || []} selected={list} onPress={(o) => set(q.id, list.includes(o) ? list.filter((x) => x !== o) : [...list, o])} />;
      case 'date':
        return <DatePickerSelector label="" value={text} onChange={change} placeholder="DD/MM/YYYY" />;
      case 'time':
        return <TimeField value={text} onChange={change} />;
      case 'rating':
        return <RatingField value={text} max={q.maxRating || 5} onChange={change} />;
      case 'file':
        return (
          <PrivateFileField
            value={list}
            onChange={(refs) => set(q.id, refs)}
            target={{ scope: 'forms', formId, questionId: q.id }}
            accept={q.accept || 'any'}
            maxMb={q.maxMb || 10}
            maxFiles={q.maxFiles || 1}
            onBusy={(busy) => setUploads((n) => n + (busy ? 1 : -1))}
          />
        );
      default:
        return (
          <TextField
            value={text}
            multiline={q.type === 'paragraph'}
            maxLength={q.type === 'mobile' ? 10 : undefined}
            keyboardType={{ number: 'numbers-and-punctuation', mobile: 'number-pad', email: 'email-address' }[q.type as string] as any}
            autoCapitalize={q.type === 'email' ? 'none' : 'sentences'}
            onChangeText={(t) => change(q.type === 'mobile' ? t.replace(/\D/g, '') : t)}
            accessibilityLabel={q.title}
          />
        );
    }
  };

  return (
    <FullScreen
      title={form?.title || title}
      onClose={close}
      scrollRef={scroll}
      footer={form && (
        <>
          {!!message && <Text style={styles.error} accessibilityRole="alert">{message}</Text>}
          <PrimaryButton title={sending ? 'Sending…' : uploads > 0 ? 'Uploading…' : 'Submit'} onPress={send} disabled={sending || uploads > 0} />
        </>
      )}
    >
      {!form ? (
        message ? <Text style={styles.error}>{message}</Text> : <ActivityIndicator color={Colors.primary} />
      ) : (
        <>
          {!!form.description && <Text style={styles.help}>{form.description}</Text>}
          {visibleQuestions(form.questions, answers).map((q) => (
            <View key={q.id} onLayout={(e) => { tops.current[q.id] = e.nativeEvent.layout.y; }}>
              {q.type === 'section' ? (
                <View style={{ gap: 4, paddingTop: Spacing.sm }}>
                  <Text style={styles.section}>{q.title}</Text>
                  {!!q.help && <Text style={styles.help}>{q.help}</Text>}
                </View>
              ) : (
                <Field label={q.title} required={q.required} help={q.help} error={errors[q.id]}>{input(q)}</Field>
              )}
            </View>
          ))}
        </>
      )}
    </FullScreen>
  );
}
