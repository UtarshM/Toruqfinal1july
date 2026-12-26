import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal, View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, StyleSheet, PanResponder, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { api } from '../utils/api';
import { Colors, Spacing, FontSize, BorderRadius } from '../utils/theme';
import DatePickerSelector from './DatePickerSelector';

interface Question { key: string; text: string; type: 'yn' | 'yna' | 'date' | 'premium'; skip: string[]; noIsFine?: boolean; onlyIfYes?: string }
interface Form {
  clientName?: string;
  month: string; regNo: string; category: string; gvw: string; answers: Record<string, string>; notes: Record<string, string>;
  quotationPremium: string; specialNote: string; checkerName: string; checkDate: string; signature: number[][];
}
type Result = 'CHECKED' | 'PROBLEM';
interface Data {
  leadId: string; /** Never filled in the app: its PDF is added here. */ outside: boolean; pdfRef: string;
  clientName: string; categories: string[]; questions: Question[]; premiumLimit: number; signBox: { width: number; height: number };
  form: Form; last: { form: Form; result: Result } | null; pdfChanged: boolean; noPolicyPdf?: boolean; papers: { label: string; url: string }[];
  history: { result: Result; problems: number; by: string; at: string }[];
}

const NA = 'N.A.';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const amount = (v?: string) => {
  const t = String(v || '').replace(/[₹,\s]/g, '');
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};
const dmy = (v: string) => {
  const d = new Date(v);
  const p = (n: number) => String(n).padStart(2, '0');
  return isNaN(d.getTime()) ? '' : `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Draws strokes ([x, y, x, y, …] in the server's box) as thin lines; no drawing library needed. */
const Stroke = memo(function Stroke({ points, scale }: { points: number[]; scale: number }) {
  const lines = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const last = i + 3 >= points.length;
    if (last && i > 0) break;
    const [x1, y1] = [points[i] * scale, points[i + 1] * scale];
    const [x2, y2] = last ? [x1, y1] : [points[i + 2] * scale, points[i + 3] * scale];
    const len = Math.hypot(x2 - x1, y2 - y1) + 2.5;
    lines.push(
      <View key={i} style={{
        position: 'absolute', backgroundColor: '#0f172a', borderRadius: 2, width: len, height: 2.5,
        left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1.25, transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
      }} />
    );
  }
  return <>{lines}</>;
});

function SignBox({ strokes, box, onChange }: { strokes: number[][]; box: { width: number; height: number }; onChange?: (s: number[][]) => void }) {
  const [width, setWidth] = useState(0);
  const now = useRef({ strokes, onChange, scale: 1 });
  now.current = { strokes, onChange, scale: width / box.width || 1 };
  const pan = useMemo(() => {
    const at = (e: any) => [e.nativeEvent.locationX / now.current.scale, e.nativeEvent.locationY / now.current.scale];
    const push = (next: number[][]) => { now.current.strokes = next; now.current.onChange?.(next); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !!now.current.onChange,
      onMoveShouldSetPanResponder: () => !!now.current.onChange,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => push([...now.current.strokes, at(e)]),
      onPanResponderMove: (e) => {
        const all = now.current.strokes;
        const cur = all[all.length - 1];
        const [x, y] = at(e);
        if (!cur || Math.hypot(x - cur[cur.length - 2], y - cur[cur.length - 1]) < 2) return;
        push([...all.slice(0, -1), [...cur, x, y]]);
      },
    });
  }, []);
  return (
    <View
      {...(onChange ? pan.panHandlers : {})}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel="Signature"
      style={[s.signBox, { aspectRatio: box.width / box.height }]}
    >
      {/* The lines never take the touch, so positions stay relative to the box */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {width > 0 && strokes.map((p, i) => <Stroke key={i} points={p} scale={width / box.width} />)}
      </View>
    </View>
  );
}

/** Sends the PDF straight to private storage and returns the reference to save. */
async function uploadPdf(file: DocumentPicker.DocumentPickerAsset): Promise<string> {
  const web = Platform.OS === 'web' ? await (await fetch(file.uri)).blob() : null;
  const info = web ? null : await FileSystem.getInfoAsync(file.uri);
  const size = web ? web.size : file.size || (info?.exists ? info.size : 0);
  const { ref, uploadUrl } = await api.post<{ ref: string; uploadUrl: string }>('/manager/policy-check/pdf', { fileName: file.name, size });
  const headers = { 'Content-Type': 'application/pdf' };
  const { status } = web
    ? await fetch(uploadUrl, { method: 'PUT', headers, body: web })
    : await FileSystem.uploadAsync(uploadUrl, file.uri, { httpMethod: 'PUT', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers });
  if (status >= 300) throw new Error('Could not add the PDF. Please check your internet and try again.');
  return ref;
}

/** leadId "new" checks a policy that has no form in the app. Policy Check Form: the issued policy is checked against the RC book, quotation and old policy, then signed. */
export default function PolicyCheckSheet({ leadId, onOpenPaper, onClose }: {
  leadId: string | null; onOpenPaper: (url: string) => void; onClose: (saved: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pdf, setPdf] = useState<{ ref: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  /** The blank white page for signing; null while it is closed. */
  const [signing, setSigning] = useState<number[][] | null>(null);

  useEffect(() => {
    if (!leadId) return;
    let alive = true;
    setData(null); setForm(null); setError(''); setSigning(null); setPdf(null); setUploading(false);
    api.get<Data>(`/manager/policy-check?leadId=${encodeURIComponent(leadId)}`)
      .then((j) => { if (alive) { setData(j); setForm(j.form); if (j.pdfRef) setPdf({ ref: j.pdfRef, name: 'Policy PDF' }); } })
      .catch((e: any) => alive && setError(e?.message || 'Could not open the check form.'));
    return () => { alive = false; };
  }, [leadId]);

  const set = (change: Partial<Form>) => setForm((f) => f && { ...f, ...change });
  const answer = (key: string, v: string) => setForm((f) => f && { ...f, answers: { ...f.answers, [key]: v } });

  const addPdf = async () => {
    setError('');
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
      const file = res.canceled ? null : res.assets[0];
      if (!file) return;
      setUploading(true);
      setPdf({ ref: await uploadPdf(file), name: file.name });
    } catch (e: any) {
      setError(e?.message || 'Could not add the PDF. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const openPdf = async () => {
    try {
      onOpenPaper((await api.get<{ url: string }>(`/manager/policy-check/pdf?ref=${encodeURIComponent(pdf!.ref)}`)).url);
    } catch (e: any) {
      setError(e?.message || 'Could not open the PDF. Please try again.');
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api.post('/manager/policy-check', { leadId: data?.leadId || leadId, form, pdfRef: pdf?.ref });
      onClose(true);
    } catch (e: any) {
      setError(e?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  /** Asks first when something was filled and not saved. */
  const close = () => {
    const changed = uploading || (!!data && ((pdf?.ref || '') !== (data.pdfRef || '') || JSON.stringify(form) !== JSON.stringify(data.form)));
    if (!changed) return onClose(false);
    const [title, text] = ['Close without saving?', 'What you filled in this form will be lost.'];
    if (Platform.OS === 'web') { if (window.confirm(`${title}\n${text}`)) onClose(false); return; }
    Alert.alert(title, text, [
      { text: 'Keep filling', style: 'cancel' },
      { text: 'Close', style: 'destructive', onPress: () => onClose(false) },
    ]);
  };

  // Same rules as the server's policy-check.ts, which checks everything again on save
  const asked = data && form?.category
    ? data.questions.filter((q) => !q.skip.includes(form.category) && (!q.onlyIfYes || form.answers[q.onlyIfYes] === 'YES')) : [];
  const [policyRs, quoteRs] = [amount(form?.answers.premium), amount(form?.quotationPremium)];
  const difference = policyRs === null || quoteRs === null ? null : Math.round((policyRs - quoteRs) * 100) / 100;
  const isProblem = (q: Question) => q.type === 'premium'
    ? Math.abs(difference ?? 0) > (data?.premiumLimit ?? 200)
    : !q.noIsFine && form?.answers[q.key] === 'NO';
  const problems = asked.filter(isProblem).length;

  const [mm, yyyy] = (form?.month || '01/2026').split('/').map(Number);
  const moveMonth = (by: number) => {
    const d = new Date(yyyy, mm - 1 + by, 1);
    set({ month: `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` });
  };

  const choice = (label: string, on: boolean, color: string, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[s.choice, on && { backgroundColor: color, borderColor: color }]}>
      <Text style={[s.choiceText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );

  const outside = !!data?.outside;
  const cannotSave = !form || saving || uploading || (outside && !form.category);
  const category = data && form ? (
    <View>
      <Text style={s.label}>{outside ? 'VEHICLE CATEGORY' : 'CATEGORY'}</Text>
      <View style={s.wrap}>{data.categories.map((c) => choice(c, form.category === c, Colors.primary, () => set({ category: c })))}</View>
    </View>
  ) : null;

  return (
    <Modal visible={!!leadId} animationType="slide" onRequestClose={() => (signing ? setSigning(null) : close())}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.page, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Policy Check Form</Text>
            {data ? <Text style={s.sub}>{outside ? 'Policy not filled in the app' : data.clientName}</Text> : null}
          </View>
          <Pressable onPress={() => close()} hitSlop={10} accessibilityLabel="Close"><Ionicons name="close" size={24} color={Colors.textMuted} /></Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md }} keyboardShouldPersistTaps="handled">
          {!form && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} /> : null}
          {form && data ? (
            <>
              {data.noPolicyPdf ? <Text style={s.warn}>The policy PDF is not uploaded yet. After it is uploaded, this form must be checked again.</Text> : null}
              {data.pdfChanged ? <Text style={s.warn}>A new policy PDF was uploaded after the last check. Please check it again.</Text> : null}

              {outside ? category : null}
              {outside && !form.category ? <Text style={s.sub}>Choose the vehicle category first. Then add the policy PDF and fill the checklist.</Text> : null}

              {!outside ? <View>
                <Text style={s.label}>OPEN THE PAPERS</Text>
                <View style={s.wrap}>
                  {data.papers.map((p, i) => (
                    <Pressable key={i} style={[s.paper, i === 0 && { backgroundColor: Colors.successBg, borderColor: '#A7F3D0' }]} onPress={() => onOpenPaper(p.url)}>
                      <Ionicons name="document-text-outline" size={14} color={Colors.text} />
                      <Text style={s.paperText}>{p.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View> : null}

              {!outside || form.category ? <>
              {outside ? (
                <>
                  <View>
                    <Text style={s.label}>POLICY PDF</Text>
                    <View style={s.wrap}>
                      {pdf ? (
                        <Pressable style={[s.paper, { backgroundColor: Colors.successBg, borderColor: '#A7F3D0' }]} onPress={openPdf} accessibilityRole="button">
                          <Ionicons name="document-text-outline" size={14} color={Colors.text} />
                          <Text style={s.paperText} numberOfLines={1}>{pdf.name}</Text>
                        </Pressable>
                      ) : null}
                      <Pressable style={[s.paper, { borderStyle: 'dashed', borderColor: Colors.primary }, uploading && { opacity: 0.6 }]} onPress={addPdf} disabled={uploading} accessibilityRole="button">
                        {uploading ? <ActivityIndicator size="small" color={Colors.primary} /> : <Ionicons name="cloud-upload-outline" size={16} color={Colors.primary} />}
                        <Text style={[s.paperText, { color: Colors.primary }]}>{uploading ? 'Adding…' : pdf ? 'Change PDF' : 'Add policy PDF'}</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View>
                    <Text style={s.label}>CUSTOMER NAME (OPTIONAL)</Text>
                    <TextInput style={s.input} value={form.clientName || ''} maxLength={120} onChangeText={(v) => set({ clientName: v })} />
                  </View>
                </>
              ) : category}

              <View>
                <Text style={s.label}>MONTH & YEAR</Text>
                <View style={s.month}>
                  <Pressable onPress={() => moveMonth(-1)} hitSlop={10} accessibilityLabel="Previous month"><Ionicons name="chevron-back" size={20} color={Colors.primary} /></Pressable>
                  <Text style={s.monthText}>{MONTHS[mm - 1]} {yyyy}</Text>
                  <Pressable onPress={() => moveMonth(1)} hitSlop={10} accessibilityLabel="Next month"><Ionicons name="chevron-forward" size={20} color={Colors.primary} /></Pressable>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: Spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>REG NO.</Text>
                  <TextInput style={s.input} value={form.regNo} maxLength={20} autoCapitalize="characters" onChangeText={(v) => set({ regNo: v.toUpperCase() })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>GVW</Text>
                  <TextInput style={s.input} value={form.gvw} maxLength={20} onChangeText={(v) => set({ gvw: v })} />
                </View>
              </View>

              {form.category ? <Text style={s.title}>{form.category} checklist: {asked.length} questions</Text>
                : <Text style={s.sub}>Choose the category to see its checklist.</Text>}

              {asked.map((q, i) => {
                const v = form.answers[q.key] || '';
                const bad = isProblem(q);
                return (
                  <View key={q.key} style={[s.question, bad && { borderColor: '#FDA4AF', backgroundColor: Colors.errorBg }]}>
                    <Text style={s.qText}>{i + 1}. {q.text}</Text>
                    {q.type === 'date' ? (
                      <DatePickerSelector label="" value={v === NA ? '' : v} onChange={(d) => answer(q.key, d)} placeholder="DD/MM/YYYY" format="DD/MM/YYYY" maxYear={new Date().getFullYear() + 20} />
                    ) : null}
                    {q.type === 'premium' ? (
                      <View style={{ flexDirection: 'row', gap: Spacing.md }}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.label}>QUOTATION ₹</Text>
                          <TextInput style={s.input} keyboardType="decimal-pad" value={form.quotationPremium} onChangeText={(t) => set({ quotationPremium: t.replace(/[^\d.]/g, '') })} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.label}>POLICY ₹</Text>
                          <TextInput style={s.input} keyboardType="decimal-pad" value={v === NA ? '' : v} onChangeText={(t) => answer(q.key, t.replace(/[^\d.]/g, ''))} />
                        </View>
                      </View>
                    ) : null}
                    <View style={s.wrap}>
                      {q.type === 'yn' || q.type === 'yna' ? (
                        <>
                          {choice('YES', v === 'YES', '#047857', () => answer(q.key, 'YES'))}
                          {choice('NO', v === 'NO', q.noIsFine ? '#334155' : Colors.error, () => answer(q.key, 'NO'))}
                        </>
                      ) : null}
                      {q.type !== 'yn' ? choice(NA, v === NA, '#334155', () => answer(q.key, NA)) : null}
                    </View>
                    {q.type === 'premium' && difference !== null ? (
                      <Text style={[s.diff, { color: bad ? Colors.error : '#047857' }]}>Difference: ₹{difference}{bad ? ` (more than ₹${data.premiumLimit}, please report it)` : ''}</Text>
                    ) : null}
                    {bad ? (
                      <TextInput style={s.input} placeholder="What is the problem?" placeholderTextColor={Colors.textMuted} maxLength={500} value={form.notes[q.key] || ''}
                        onChangeText={(t) => set({ notes: { ...form.notes, [q.key]: t } })} />
                    ) : null}
                  </View>
                );
              })}

              <View>
                <Text style={s.label}>SPECIAL NOTE</Text>
                <TextInput style={[s.input, { minHeight: 64, textAlignVertical: 'top' }]} multiline maxLength={1000} value={form.specialNote} onChangeText={(t) => set({ specialNote: t })} />
              </View>
              <View>
                <Text style={s.label}>ચેક કરનારનું નામ (CHECKED BY)</Text>
                <TextInput style={s.input} value={form.checkerName} maxLength={80} onChangeText={(t) => set({ checkerName: t })} />
              </View>
              <DatePickerSelector label="તારીખ (Date)" value={form.checkDate} onChange={(d) => set({ checkDate: d })} format="DD/MM/YYYY" />
              <View>
                <Text style={s.label}>સહી (SIGNATURE)</Text>
                <Pressable onPress={() => setSigning(form.signature)} accessibilityRole="button" accessibilityLabel="Open the page to sign">
                  <View pointerEvents="none"><SignBox strokes={form.signature} box={data.signBox} /></View>
                  <Text style={s.signLink}>{form.signature.length ? 'Tap to sign again' : 'Tap to sign'}</Text>
                </Pressable>
              </View>

              </> : null}

              {data.last ? (
                <View style={s.earlier}>
                  <Text style={s.label}>EARLIER CHECKS</Text>
                  {data.history.map((h, i) => (
                    <Text key={i} style={s.sub}>{dmy(h.at)}: {h.by}, {h.result === 'CHECKED' ? 'Checked' : `Problem found (${h.problems})`}</Text>
                  ))}
                  <Text style={[s.sub, { marginTop: 8, marginBottom: 4 }]}>Last signature: {data.last.form.checkerName}, {data.last.form.checkDate}</Text>
                  <View style={{ width: 180 }}><SignBox strokes={data.last.form.signature} box={data.signBox} /></View>
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>

        <View style={s.footer}>
          {error ? <Text style={s.error}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable style={[s.btn, { backgroundColor: Colors.surfaceMuted }]} onPress={() => close()}><Text style={[s.btnText, { color: Colors.textMuted }]}>Cancel</Text></Pressable>
            <Pressable style={[s.btn, { backgroundColor: problems ? Colors.error : '#047857' }, cannotSave && { opacity: 0.5 }]} disabled={cannotSave} onPress={save}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.btnText}>{problems ? `Save: ${problems} problem${problems > 1 ? 's' : ''} found` : 'Save as Checked'}</Text>}
            </Pressable>
          </View>
        </View>

        {signing && data ? (
          <View style={[s.signPage, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
            <Text style={s.title}>સહી (Sign with your finger)</Text>
            <View style={{ flex: 1, justifyContent: 'center' }}><SignBox strokes={signing} box={data.signBox} onChange={setSigning} /></View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable style={[s.btn, { backgroundColor: Colors.surfaceMuted }]} onPress={() => setSigning([])}><Text style={[s.btnText, { color: Colors.textMuted }]}>Clear</Text></Pressable>
              <Pressable style={[s.btn, { backgroundColor: Colors.primary }]} onPress={() => { set({ signature: signing }); setSigning(null); }}><Text style={s.btnText}>Done</Text></Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 2 },
  warn: { fontSize: FontSize.sm, fontWeight: '600', color: '#92400E', backgroundColor: Colors.warningBg, padding: 10, borderRadius: BorderRadius.md },
  label: { fontSize: 11, fontWeight: '800', color: Colors.textMuted, marginBottom: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  paper: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 8, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  paperText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text, flexShrink: 1 },
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.md, padding: 10 },
  monthText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  input: { borderWidth: 1, borderColor: Colors.borderDark, borderRadius: BorderRadius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: FontSize.md, color: Colors.text, backgroundColor: '#fff' },
  question: { borderWidth: 1, borderColor: Colors.border, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: 10 },
  qText: { fontSize: FontSize.md, lineHeight: 21, fontWeight: '600', color: Colors.text },
  choice: { minWidth: 60, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.borderDark, backgroundColor: '#fff' },
  choiceText: { fontSize: FontSize.sm, fontWeight: '800', color: Colors.textMuted },
  diff: { fontSize: FontSize.sm, fontWeight: '700' },
  signBox: { width: '100%', backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.borderDark, borderRadius: BorderRadius.md, overflow: 'hidden' },
  signLink: { marginTop: 6, fontSize: FontSize.sm, fontWeight: '700', color: Colors.primary },
  signPage: { ...StyleSheet.absoluteFillObject, backgroundColor: '#fff', paddingHorizontal: Spacing.lg },
  earlier: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.md },
  footer: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, gap: 8 },
  error: { color: Colors.error, fontSize: FontSize.sm, fontWeight: '700' },
  btn: { flex: 1, minHeight: 46, borderRadius: BorderRadius.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: FontSize.md, fontWeight: '800', color: '#fff' },
});
