import { randomUUID } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase-admin'

/**
 * Private uploads (claim files, form answers, policy check PDFs).
 *
 * The browser / phone uploads straight to a private Supabase bucket with a
 * one-time signed URL (Vercel only accepts ~4.5 MB per request). The database
 * keeps a reference like "private:claims/<userId>/<uuid>/<name>", never a link;
 * /api/v1/files/view checks access and returns a short-lived link.
 */
const BUCKET = 'private-files'
const PREFIX = 'private:'
const MB = 1024 * 1024
const WANTED_LIMIT = 100 * MB
/** Largest file the Supabase free plan accepts. */
const FREE_PLAN_LIMIT = 50 * MB

const IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']
const VIDEO = ['mp4', 'mov', 'm4v', '3gp', 'webm', 'mkv']
const AUDIO = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'amr', '3gp', 'mp4', 'webm']
const DOCUMENT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv']

export type FileKind = 'any' | 'image' | 'video' | 'audio' | 'document' | 'media' | 'pdf'
const KINDS: Record<FileKind, string[]> = {
  any: [...new Set([...IMAGE, ...VIDEO, ...AUDIO, ...DOCUMENT])],
  image: IMAGE,
  video: VIDEO,
  audio: AUDIO,
  document: DOCUMENT,
  pdf: ['pdf'],
  media: [...new Set([...IMAGE, ...VIDEO])],
}

let bucketLimit = 0
/** Creates the bucket on first use and returns the largest file it accepts, in bytes. */
export async function maxUploadBytes(): Promise<number> {
  if (bucketLimit) return bucketLimit
  const { data } = await supabaseAdmin.storage.getBucket(BUCKET)
  if (data?.file_size_limit && data.file_size_limit >= WANTED_LIMIT) return (bucketLimit = data.file_size_limit)

  // Try 100 MB first; a project on the free plan refuses it and gets 50 MB.
  for (const limit of [WANTED_LIMIT, FREE_PLAN_LIMIT]) {
    const options = { public: false, fileSizeLimit: limit }
    const { error } = data
      ? await supabaseAdmin.storage.updateBucket(BUCKET, options)
      : await supabaseAdmin.storage.createBucket(BUCKET, options)
    if (!error) return (bucketLimit = limit)
    // Another request created it at the same moment.
    if (/already exists/i.test(error.message)) {
      const again = await supabaseAdmin.storage.getBucket(BUCKET)
      if (again.data?.file_size_limit) return (bucketLimit = again.data.file_size_limit)
    }
  }
  if (data?.file_size_limit) return (bucketLimit = data.file_size_limit)
  throw new Error('File storage is not available right now. Please try again.')
}

export class FileError extends Error {
  constructor(message: string, public status = 400) {
    super(message)
  }
}

/** One-time upload link for a new file under `folder` (e.g. "claims/<userId>"). */
export async function createUpload(opts: {
  folder: string
  fileName: string
  size: number
  kind: FileKind
  maxMb: number
}) {
  const ext = opts.fileName.split('.').pop()?.toLowerCase() || ''
  if (!opts.fileName.includes('.') || !KINDS[opts.kind].includes(ext)) {
    throw new FileError(`This file type is not allowed here. Allowed: ${KINDS[opts.kind].join(', ')}.`, 415)
  }
  if (!Number.isFinite(opts.size) || opts.size <= 0) throw new FileError('This file is empty.')
  const max = Math.min(opts.maxMb * MB, await maxUploadBytes())
  if (opts.size > max) throw new FileError(`File is too large. Maximum is ${Math.floor(max / MB)} MB.`, 413)

  const base = opts.fileName.slice(0, -(ext.length + 1)).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'file'
  const path = `${opts.folder}/${randomUUID()}/${base}.${ext}`
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path)
  if (error || !data) throw new Error(error?.message || 'Could not start the upload')
  return { ref: `${PREFIX}${path}`, uploadUrl: data.signedUrl }
}

export const isPrivateRef = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith(PREFIX) && !v.includes('..') && !v.includes('\n')

export const refIsIn = (ref: string, folder: string) => isPrivateRef(ref) && ref.startsWith(`${PREFIX}${folder}/`)

/** Confirms the upload really finished and is within the limit. */
export async function assertUploaded(ref: string, maxMb: number) {
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).info(ref.slice(PREFIX.length))
  if (error || !data) throw new FileError('A file did not finish uploading. Please remove it and upload again.')
  if (Number(data.size || 0) > maxMb * MB) throw new FileError(`A file is larger than ${maxMb} MB.`, 413)
}

/** Link that opens the file for 30 minutes. */
export async function signedViewUrl(ref: string): Promise<string> {
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(ref.slice(PREFIX.length), 60 * 30)
  if (error || !data) throw new FileError('File not found.', 404)
  return data.signedUrl
}
