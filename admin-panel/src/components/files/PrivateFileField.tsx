"use client"

import React, { useEffect, useRef, useState } from 'react'
import { ExternalLink, FileText, RefreshCw, Upload, X } from 'lucide-react'
import { ACCEPT_ATTR, UploadTarget, fileNameOf, openFile, storageMaxMb, uploadPrivate } from '@/lib/private-upload'
import type { FileAccept } from '@/lib/form-logic'

interface Props {
  ariaLabel: string
  value: string[]
  onChange: (refs: string[]) => void
  target: UploadTarget
  accept?: FileAccept
  maxMb: number
  maxFiles: number
  /** Called with true while a file is uploading, so the form can hold its Save button. */
  onBusy?: (busy: boolean) => void
  /** Preview mode: shows the box but uploads nothing. */
  disabled?: boolean
}

/** Upload box for private files: one or more files, with progress, open and remove. */
export default function PrivateFileField({ ariaLabel, value, onChange, target, accept = 'any', maxMb, maxFiles, onBusy, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null)
  const [error, setError] = useState('')
  const [storageMb, setStorageMb] = useState(50)
  const limit = Math.min(maxMb, storageMb)

  useEffect(() => { storageMaxMb().then(setStorageMb) }, [])

  const add = async (files: File[]) => {
    setError('')
    const room = maxFiles - value.length
    if (files.length > room) setError(`Only ${maxFiles} file${maxFiles > 1 ? 's' : ''} allowed. The extra ones were skipped.`)
    onBusy?.(true)
    let refs = value
    try {
      for (const file of files.slice(0, room)) {
        if (file.size > limit * 1024 * 1024) throw new Error(`${file.name} is larger than ${limit} MB.`)
        setProgress({ name: file.name, pct: 0 })
        const ref = await uploadPrivate(file, target, (pct) => setProgress({ name: file.name, pct }))
        refs = [...refs, ref]
        onChange(refs)
      }
    } catch (e: any) {
      setError(e.message || 'Upload failed')
    } finally {
      setProgress(null)
      onBusy?.(false)
    }
  }

  return (
    <div className="space-y-2">
      {value.map((ref) => (
        <div key={ref} className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0 text-xs font-semibold text-emerald-800">
            <FileText size={14} className="shrink-0" />
            <span className="truncate">{fileNameOf(ref)}</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={() => openFile(ref)} className="px-2 py-1 text-[11px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
              Open <ExternalLink size={11} />
            </button>
            <button
              type="button"
              disabled={!!progress}
              onClick={() => onChange(value.filter((r) => r !== ref))}
              aria-label={`Remove ${fileNameOf(ref)}`}
              className="p-1.5 text-gray-400 hover:text-rose-600 cursor-pointer disabled:opacity-40"
            >
              <X size={14} />
            </button>
          </span>
        </div>
      ))}

      {value.length < maxFiles && (
        <button
          type="button"
          disabled={!!progress || disabled}
          onClick={() => inputRef.current?.click()}
          aria-label={`Upload ${ariaLabel}`}
          className="w-full p-3 bg-gray-50 border-2 border-dashed border-gray-200 rounded-xl hover:bg-blue-50/30 hover:border-blue-400 transition-colors flex items-center gap-2.5 text-left cursor-pointer disabled:cursor-default"
        >
          <span className="p-2 rounded-lg bg-white border border-gray-200 text-gray-500">
            {progress ? <RefreshCw size={14} className="animate-spin text-blue-600" /> : <Upload size={14} />}
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-gray-700 truncate">
              {progress ? `Uploading ${progress.name}… ${progress.pct}%` : value.length ? 'Add another file' : 'Choose file to upload'}
            </span>
            <span className="block text-[11px] text-gray-500">
              Up to {maxFiles} file{maxFiles > 1 ? 's' : ''}, max {limit} MB each
            </span>
          </span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={maxFiles > 1}
        accept={ACCEPT_ATTR[accept]}
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          e.target.value = ''
          if (files.length) add(files)
        }}
      />
      {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
    </div>
  )
}
