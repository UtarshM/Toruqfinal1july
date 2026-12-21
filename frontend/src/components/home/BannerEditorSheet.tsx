import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { api, BASE_URL } from '../../utils/api';
import { supabase } from '../../lib/supabase';
import type { HomeBanner } from './HomeBanners';
import { HC } from './homeUi';
import { SheetView } from '../SheetView';

const SWATCHES = ['#002FA7', '#059669', '#7C3AED', '#D97706', '#E11D48', '#0F172A'];

const SLOT_LABEL: Record<number, string> = {
  1: 'Announcement',
  2: 'Rate update',
  3: 'Social post',
  4: 'Birthday',
};

type Form = Pick<
  HomeBanner,
  'slot' | 'title' | 'subtitle' | 'body' | 'imageUrl' | 'ctaLabel' | 'ctaLink' | 'shareText' | 'bgColor' | 'isActive'
>;

const toForm = (b: HomeBanner): Form => ({
  slot: b.slot,
  title: b.title || '',
  subtitle: b.subtitle || '',
  // For the rate slide an empty body means "show latest rate changes automatically".
  body: b.body || '',
  imageUrl: b.imageUrl || '',
  ctaLabel: b.ctaLabel || '',
  ctaLink: b.ctaLink || '',
  shareText: b.shareText || '',
  bgColor: b.bgColor || '#002FA7',
  isActive: b.isActive !== false,
});

/** Uploads a local image to /api/v1/upload (folder = banners) and returns its public URL. */
async function uploadBannerImage(uri: string, name: string, mimeType: string): Promise<string> {
  const uploadUrl = `${BASE_URL}/api/v1/upload`;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;

  let body: any;
  if (Platform.OS !== 'web') {
    const res = await FileSystem.uploadAsync(uploadUrl, uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      parameters: { folder: 'banners' },
    });
    try {
      body = JSON.parse(res.body);
    } catch {
      body = {};
    }
    if (res.status < 200 || res.status >= 300) throw new Error(body.error || `Upload failed (${res.status})`);
  } else {
    const form = new FormData();
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob as any, name);
    form.append('folder', 'banners');
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      body: form,
    });
    body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Upload failed');
  }
  let url: string = body.url || '';
  if (url.startsWith('/')) url = `${BASE_URL}${url}`;
  if (!url) throw new Error('Upload did not return a URL');
  return url;
}

interface Props {
  visible: boolean;
  initialSlot: number;
  onClose: () => void;
  onSaved: () => void;
}

export default function BannerEditorSheet({ visible, initialSlot, onClose, onSaved }: Props) {
  const [banners, setBanners] = useState<HomeBanner[]>([]);
  const [slot, setSlot] = useState(initialSlot);
  const [form, setForm] = useState<Form | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ items: HomeBanner[] }>('/home/banners?all=1');
      const list = Array.isArray(res?.items) ? res.items : [];
      setBanners(list);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load banners');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  useEffect(() => {
    const b = banners.find((x) => x.slot === slot);
    setForm(b ? toForm(b) : null);
  }, [banners, slot]);

  const current = banners.find((x) => x.slot === slot);
  const kind = current?.kind;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const pickImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo access to pick a banner image.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: true,
        aspect: kind === 'social' ? [16, 9] : undefined,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setUploading(true);
      const name = asset.fileName || `banner_${slot}_${Date.now()}.jpg`;
      const url = await uploadBannerImage(asset.uri, name, asset.mimeType || 'image/jpeg');
      set('imageUrl', url);
    } catch (e: any) {
      Alert.alert('Upload failed', e?.message || 'Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!form) return;
    const img = form.imageUrl.trim();
    if (img && !/^https:\/\//i.test(img)) {
      Alert.alert('Invalid image URL', 'Image URL must start with https://');
      return;
    }
    const link = form.ctaLink.trim();
    if (link && !/^(\/|https:\/\/)/.test(link)) {
      Alert.alert('Invalid button link', 'Use an app path like /(protected)/rate-calculator or an https:// URL.');
      return;
    }
    setSaving(true);
    try {
      await api.put('/home/banners', { ...form, imageUrl: img, ctaLink: link });
      onSaved();
      await load();
      Alert.alert('Saved', `${SLOT_LABEL[form.slot] || 'Banner'} updated.`);
    } catch (e: any) {
      Alert.alert('Save failed', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close editor" />
        <SheetView style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Edit home banners</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={HC.ink} />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            {[1, 2, 3, 4].map((s) => {
              const b = banners.find((x) => x.slot === s);
              const active = s === slot;
              return (
                <Pressable
                  key={s}
                  onPress={() => setSlot(s)}
                  style={[styles.tab, active && styles.tabActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                    {s}. {SLOT_LABEL[s]}
                  </Text>
                  {b && !b.isActive && <Text style={styles.tabOff}>off</Text>}
                </Pressable>
              );
            })}
          </View>

          {loading && !form ? (
            <View style={styles.center}>
              <ActivityIndicator color={HC.primary} />
            </View>
          ) : loadError && !form ? (
            <View style={styles.center}>
              <Text style={styles.help}>{loadError}</Text>
              <Pressable onPress={load} style={styles.secondaryBtn}>
                <Text style={styles.secondaryText}>Retry</Text>
              </Pressable>
            </View>
          ) : !form ? (
            <View style={styles.center}>
              <Text style={styles.help}>This banner slot is not available.</Text>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Active</Text>
                  <Text style={styles.help}>Show this slide on everyone&apos;s Home screen</Text>
                </View>
                <Switch
                  value={form.isActive}
                  onValueChange={(v) => set('isActive', v)}
                  trackColor={{ true: HC.primary, false: '#CBD5E1' }}
                  accessibilityLabel="Active"
                />
              </View>

              <Field label="Title" value={form.title} onChange={(v) => set('title', v)} max={120} />
              <Field label="Subtitle" value={form.subtitle} onChange={(v) => set('subtitle', v)} max={200} />
              <Field
                label="Body"
                value={form.body}
                onChange={(v) => set('body', v)}
                max={1000}
                multiline
                help={kind === 'rates' ? 'Leave body empty to show the latest rate changes automatically.' : kind === 'birthday' ? 'Leave body empty to wish today\'s birthdays automatically (from employees\' date of birth).' : undefined}
              />

              <Text style={styles.label}>Image</Text>
              {form.imageUrl ? (
                <View style={styles.imageWrap}>
                  <Image source={{ uri: form.imageUrl }} style={styles.imagePreview} resizeMode="cover" />
                  <Pressable
                    onPress={() => set('imageUrl', '')}
                    style={styles.removeImg}
                    accessibilityRole="button"
                    accessibilityLabel="Remove image"
                  >
                    <Ionicons name="trash-outline" size={14} color={HC.white} />
                  </Pressable>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <Pressable
                  onPress={pickImage}
                  style={styles.secondaryBtn}
                  disabled={uploading}
                  accessibilityRole="button"
                  accessibilityLabel="Pick image from gallery"
                >
                  {uploading ? (
                    <ActivityIndicator size="small" color={HC.primary} />
                  ) : (
                    <Ionicons name="image-outline" size={15} color={HC.primary} />
                  )}
                  <Text style={styles.secondaryText}>{uploading ? 'Uploading…' : 'Pick from gallery'}</Text>
                </Pressable>
              </View>
              <TextInput
                value={form.imageUrl}
                onChangeText={(v) => set('imageUrl', v)}
                placeholder="or paste https:// image URL"
                placeholderTextColor={HC.light}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                accessibilityLabel="Image URL"
              />

              <Field label="Button label" value={form.ctaLabel} onChange={(v) => set('ctaLabel', v)} max={40} />
              <Field
                label="Button link"
                value={form.ctaLink}
                onChange={(v) => set('ctaLink', v)}
                max={300}
                placeholder="/(protected)/rate-calculator or https://…"
                autoCapitalize="none"
              />
              {kind === 'social' && (
                <Field
                  label="Share text"
                  value={form.shareText}
                  onChange={(v) => set('shareText', v)}
                  max={1000}
                  multiline
                  help="Sent with WhatsApp shares and when there is no image."
                />
              )}

              <Text style={styles.label}>Colour</Text>
              <View style={styles.swatches}>
                {SWATCHES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => set('bgColor', c)}
                    style={[styles.swatch, { backgroundColor: c }, form.bgColor.toUpperCase() === c && styles.swatchActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Colour ${c}`}
                    accessibilityState={{ selected: form.bgColor.toUpperCase() === c }}
                  >
                    {form.bgColor.toUpperCase() === c && <Ionicons name="checkmark" size={16} color={HC.white} />}
                  </Pressable>
                ))}
              </View>

              <Pressable
                onPress={save}
                disabled={saving || uploading}
                style={[styles.saveBtn, (saving || uploading) && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel="Save banner"
              >
                {saving ? <ActivityIndicator color={HC.white} /> : <Text style={styles.saveText}>Save</Text>}
              </Pressable>
            </ScrollView>
          )}
        </SheetView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChange,
  max,
  multiline,
  help,
  placeholder,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  multiline?: boolean;
  help?: string;
  placeholder?: string;
  autoCapitalize?: 'none' | 'sentences';
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      {help ? <Text style={[styles.help, { marginBottom: 6 }]}>{help}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={max}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={HC.light}
        autoCapitalize={autoCapitalize}
        style={[styles.input, multiline && { minHeight: 80, textAlignVertical: 'top' }]}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    backgroundColor: HC.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingBottom: 24,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1', marginTop: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: HC.ink },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: HC.surface,
    borderWidth: 1,
    borderColor: HC.border,
  },
  tabActive: { backgroundColor: HC.primary, borderColor: HC.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: HC.muted },
  tabTextActive: { color: HC.white },
  tabOff: { fontSize: 10, color: HC.amber, fontWeight: '800' },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: HC.ink, marginBottom: 6 },
  help: { fontSize: 12, color: HC.muted },
  input: {
    borderWidth: 1,
    borderColor: HC.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: HC.ink,
    backgroundColor: HC.surface,
    marginBottom: 12,
  },
  imageWrap: { marginBottom: 8 },
  imagePreview: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: HC.surface },
  removeImg: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(15,23,42,0.7)',
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
  },
  secondaryText: { color: HC.primary, fontWeight: '700', fontSize: 13 },
  swatches: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  swatchActive: { borderWidth: 3, borderColor: '#BFDBFE' },
  saveBtn: { backgroundColor: HC.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  saveText: { color: HC.white, fontWeight: '800', fontSize: 15 },
});
