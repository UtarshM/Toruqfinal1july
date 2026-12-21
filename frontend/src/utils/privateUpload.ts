/**
 * Private files (claims, form answers): pick or shoot, upload straight to
 * private storage, open with a short-lived link. The saved value is a
 * reference like "private:claims/…", never a public link.
 */
import { Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as WebBrowser from 'expo-web-browser';
import { api } from './api';
import type { FileAccept } from './formLogic';

export type UploadTarget = { scope: 'claims'; field: string } | { scope: 'forms'; formId: string; questionId: string };
export interface PickedFile { uri: string; name: string; mime: string; size: number }
export type Source = 'photo' | 'video' | 'gallery' | 'file';

const DOCS = [
  'application/pdf', 'text/csv', 'text/comma-separated-values', 'application/msword', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
const MIME: Record<FileAccept, string[]> = {
  any: ['image/*', 'video/*', 'audio/*', ...DOCS],
  image: ['image/*'],
  video: ['video/*'],
  audio: ['audio/*'],
  document: DOCS,
  media: ['image/*', 'video/*'],
};

/** Buttons that make sense for a question. */
export function sourcesFor(accept: FileAccept): Source[] {
  const photo = accept === 'any' || accept === 'image' || accept === 'media';
  const video = accept === 'any' || accept === 'video' || accept === 'media';
  return [
    ...(photo ? (['photo'] as const) : []),
    ...(video ? (['video'] as const) : []),
    ...(photo || video ? (['gallery'] as const) : []),
    ...(accept === 'any' || accept === 'audio' || accept === 'document' ? (['file'] as const) : []),
  ];
}

async function sizeOf(uri: string, known?: number | null): Promise<number> {
  if (known) return known;
  if (Platform.OS === 'web') return (await (await fetch(uri)).blob()).size;
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? info.size : 0;
}

async function fromImagePicker(res: ImagePicker.ImagePickerResult): Promise<PickedFile[]> {
  if (res.canceled) return [];
  return Promise.all(
    res.assets.map(async (a, i) => {
      const video = a.type === 'video';
      // iPhones hand over a JPG while the name still says .HEIC, so trust the real file's ending
      const uriExt = Platform.OS === 'web' ? '' : a.uri.split('?')[0].match(/\.([a-z0-9]{2,5})$/i)?.[1];
      const ext = (uriExt || a.fileName?.match(/\.([a-z0-9]{2,5})$/i)?.[1] || (video ? 'mp4' : 'jpg')).toLowerCase();
      const base = a.fileName?.replace(/\.[^.]+$/, '') || `${video ? 'video' : 'photo'}_${Date.now()}_${i + 1}`;
      return {
        uri: a.uri,
        name: `${base}.${ext}`,
        mime: a.mimeType || (video ? 'video/mp4' : 'image/jpeg'),
        size: await sizeOf(a.uri, a.fileSize),
      };
    })
  );
}

export async function pickFiles(source: Source, accept: FileAccept, max: number): Promise<PickedFile[]> {
  if (source === 'file') {
    const res = await DocumentPicker.getDocumentAsync({ type: MIME[accept], copyToCacheDirectory: true, multiple: max > 1 });
    if (res.canceled) return [];
    return Promise.all(
      res.assets.slice(0, max).map(async (a) => ({
        uri: a.uri, name: a.name, mime: a.mimeType || 'application/octet-stream', size: await sizeOf(a.uri, a.size),
      }))
    );
  }
  // Smaller photos and 720p video: quick to send on mobile data, still clear
  const options: ImagePicker.ImagePickerOptions = {
    quality: 0.7,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
    videoMaxDuration: 180,
  };
  if (source === 'gallery') {
    const mediaTypes: ImagePicker.MediaType[] = accept === 'image' ? ['images'] : accept === 'video' ? ['videos'] : ['images', 'videos'];
    return fromImagePicker(
      await ImagePicker.launchImageLibraryAsync({ ...options, mediaTypes, allowsMultipleSelection: max > 1, selectionLimit: max })
    );
  }
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Camera is off', 'Please allow camera access for this app in your phone settings.');
    return [];
  }
  return fromImagePicker(await ImagePicker.launchCameraAsync({ ...options, mediaTypes: source === 'video' ? ['videos'] : ['images'] }));
}

/** Uploads one file and returns the reference to save. */
export async function uploadPrivate(file: PickedFile, target: UploadTarget, onProgress: (pct: number) => void): Promise<string> {
  const { ref, uploadUrl } = await api.post('/files/upload-url', { ...target, fileName: file.name, size: file.size });
  const headers = { 'Content-Type': file.mime };
  let status: number | undefined;
  if (Platform.OS === 'web') {
    const body = await (await fetch(file.uri)).blob();
    status = (await fetch(uploadUrl, { method: 'PUT', headers, body })).status;
  } else {
    const task = FileSystem.createUploadTask(
      uploadUrl,
      file.uri,
      { httpMethod: 'PUT', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers },
      (p) => p.totalBytesExpectedToSend > 0 && onProgress(Math.round((p.totalBytesSent / p.totalBytesExpectedToSend) * 100))
    );
    status = (await task.uploadAsync())?.status;
  }
  if (!status || status >= 300) throw new Error('Upload failed. Check your internet and try again.');
  return ref;
}

export const fileNameOf = (ref: string) => {
  const last = ref.split('?')[0].split('/').pop() || 'File';
  try { return decodeURIComponent(last); } catch { return last; }
};

export async function openFile(ref: string) {
  try {
    let url = ref;
    if (ref.startsWith('private:')) url = (await api.get(`/files/view?ref=${encodeURIComponent(ref)}`)).url;
    if (!/^https?:\/\//i.test(url)) throw new Error('This file cannot be opened.');
    if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
    else await WebBrowser.openBrowserAsync(url);
  } catch (e: any) {
    Alert.alert('Could not open the file', e?.message || 'Please try again.');
  }
}

let limit: Promise<number> | null = null;
/** Largest upload the storage accepts right now, in MB. */
export function storageMaxMb(): Promise<number> {
  limit ??= api.get('/files/config').then((r) => r.maxMb as number).catch(() => { limit = null; return 50; });
  return limit;
}
