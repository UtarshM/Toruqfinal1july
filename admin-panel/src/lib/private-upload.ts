import { fetchApi } from '@/lib/api'
import type { FileAccept } from '@/lib/form-logic'

export type UploadTarget = { scope: 'claims'; field: string } | { scope: 'forms'; formId: string; questionId: string }

export const ACCEPT_ATTR: Record<FileAccept, string> = {
  any: 'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.amr,.opus,.heic',
  image: 'image/*,.heic',
  video: 'video/*,.mkv',
  audio: 'audio/*,.amr,.opus,.m4a',
  document: '.pdf,.doc,.docx,.xls,.xlsx,.csv',
  media: 'image/*,video/*,.heic,.mkv',
}

/** Uploads straight to private storage and returns the reference to save. */
export async function uploadPrivate(file: File, target: UploadTarget, onProgress: (pct: number) => void): Promise<string> {
  const { ref, uploadUrl } = await fetchApi('/api/v1/files/upload-url', {
    method: 'POST',
    body: JSON.stringify({ ...target, fileName: file.name, size: file.size }),
  }, 1)
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error('Upload failed. Please try again.')))
    xhr.onerror = () => reject(new Error('Upload failed. Check your internet and try again.'))
    xhr.send(file)
  })
  return ref
}

export const fileNameOf = (ref: string) => decodeURIComponent(ref.split('?')[0].split('/').pop() || 'File')

/** Opens a saved file in a new tab. Private files get a short-lived link first. */
export async function openFile(ref: string) {
  if (!ref.startsWith('private:')) {
    // Older claims hold a normal link; never follow anything but http(s) or our own path
    if (/^(https?:\/\/|\/uploads\/)/i.test(ref)) window.open(ref, '_blank', 'noopener,noreferrer')
    return
  }
  // The tab has to open inside the click, before the request, or the browser blocks it
  const tab = window.open('', '_blank')
  try {
    const { url } = await fetchApi(`/api/v1/files/view?ref=${encodeURIComponent(ref)}`)
    if (tab) {
      tab.opener = null
      tab.location.href = url
    } else window.location.href = url
  } catch (e: any) {
    tab?.close()
    alert(e.message || 'Could not open the file')
  }
}

let maxMb: Promise<number> | null = null
/** Largest upload the storage accepts right now, in MB. */
export function storageMaxMb(): Promise<number> {
  maxMb ??= fetchApi('/api/v1/files/config').then((r) => r.maxMb as number).catch(() => { maxMb = null; return 50 })
  return maxMb
}
