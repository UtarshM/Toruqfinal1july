"use client"
import React, { useMemo, useRef, useState } from 'react'
import { CheckCircle2, ImagePlus, Loader2, Save, Trash2, AlertCircle } from 'lucide-react'
import { fetchApi, getValidAccessToken } from '@/lib/api'
import BannerPreview from './BannerPreview'
import { SLOT_LABELS, SWATCHES, toForm, type Banner, type BannerForm } from './types'

const MAX_MB = 15
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

interface Props {
  banner: Banner
  onSaved: (updated: Banner) => void
}

const inputCls =
  'w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100'

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-gray-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-gray-400">{hint}</span>}
    </label>
  )
}

export default function BannerEditorCard({ banner, onSaved }: Props) {
  const initial = useMemo(() => toForm(banner), [banner])
  const [form, setForm] = useState<BannerForm>(initial)
  const [prevInitial, setPrevInitial] = useState(initial)
  if (initial !== prevInitial) {
    setPrevInitial(initial)
    setForm(initial)
  }
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const dirty = (Object.keys(form) as (keyof BannerForm)[]).some((k) => form[k] !== initial[k])
  const set = <K extends keyof BannerForm>(key: K, value: BannerForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setMessage(null)
  }

  const validate = () => {
    const img = form.imageUrl.trim()
    if (img && !/^https:\/\//i.test(img)) return 'Image URL must start with https://'
    const link = form.ctaLink.trim()
    if (link && !/^(\/|https:\/\/)/.test(link)) return 'Button link must start with / or https://'
    return null
  }

  const handleUpload = async (file: File) => {
    if (!ALLOWED_TYPES.includes(file.type)) {
      setMessage({ type: 'error', text: 'Only JPG, PNG or WEBP images are allowed' })
      return
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setMessage({ type: 'error', text: `Image must be ${MAX_MB} MB or smaller` })
      return
    }
    setUploading(true)
    setMessage(null)
    try {
      const data = new FormData()
      data.append('file', file)
      data.append('folder', 'banners')
      const token = (await getValidAccessToken()) || ''
      const res = await fetch('/api/v1/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: data,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.url) throw new Error(json.error || 'Image upload failed')
      set('imageUrl', json.url)
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Image upload failed' })
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleSave = async () => {
    const err = validate()
    if (err) {
      setMessage({ type: 'error', text: err })
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const payload = { ...form, imageUrl: form.imageUrl.trim(), ctaLink: form.ctaLink.trim() }
      await fetchApi('/api/v1/home/banners', {
        method: 'PUT',
        body: JSON.stringify({ slot: banner.slot, ...payload }),
      })
      onSaved({ ...banner, ...payload, updatedAt: new Date().toISOString() })
      setMessage({ type: 'success', text: 'Saved. The mobile Home screen will show the new slide.' })
    } catch (e) {
      setMessage({ type: 'error', text: e instanceof Error ? e.message : 'Failed to save banner' })
    } finally {
      setSaving(false)
    }
  }

  const isRates = banner.kind === 'rates'
  const isSocial = banner.kind === 'social'
  const lastUpdated = banner.updatedAt ? new Date(banner.updatedAt) : null

  return (
    <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm md:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">{SLOT_LABELS[banner.slot] || `Slide ${banner.slot}`}</h2>
          <p className="text-xs text-gray-400">
            Last updated: {lastUpdated && !isNaN(lastUpdated.getTime()) ? lastUpdated.toLocaleString() : '—'}
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-700">
          <span>Active</span>
          <button
            type="button"
            role="switch"
            aria-checked={form.isActive}
            onClick={() => set('isActive', !form.isActive)}
            className={`relative h-6 w-11 rounded-full transition-colors ${form.isActive ? 'bg-green-500' : 'bg-gray-300'}`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.isActive ? 'left-[22px]' : 'left-0.5'}`}
            />
          </button>
        </label>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="lg:w-[320px] lg:shrink-0">
          <BannerPreview kind={banner.kind} form={form} rateChanges={banner.rates?.changes} />
        </div>

        <div className="flex-1 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title">
              <input className={inputCls} maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} />
            </Field>
            <Field label="Subtitle">
              <input className={inputCls} maxLength={200} value={form.subtitle} onChange={(e) => set('subtitle', e.target.value)} />
            </Field>
          </div>

          <Field
            label="Body"
            hint={isRates ? 'Leave the text empty to show the latest rate changes automatically' : undefined}
          >
            <textarea
              className={`${inputCls} min-h-[80px]`}
              maxLength={1000}
              value={form.body}
              onChange={(e) => set('body', e.target.value)}
            />
          </Field>

          <Field label="Image" hint="JPG, PNG or WEBP up to 15 MB, or paste an https:// URL">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleUpload(f)
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                {uploading ? 'Uploading...' : 'Upload'}
              </button>
              <input
                className={`${inputCls} min-w-[180px] flex-1`}
                placeholder="https://..."
                value={form.imageUrl}
                onChange={(e) => set('imageUrl', e.target.value)}
              />
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => set('imageUrl', '')}
                  className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={16} /> Remove
                </button>
              )}
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Button label">
              <input className={inputCls} maxLength={40} value={form.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} />
            </Field>
            <Field label="Button link">
              <input
                className={inputCls}
                maxLength={300}
                placeholder="/(protected)/rate-calculator or https://..."
                value={form.ctaLink}
                onChange={(e) => set('ctaLink', e.target.value)}
              />
            </Field>
          </div>

          {isSocial && (
            <Field label="Share text" hint="Sent along with the image when staff share to WhatsApp or social media">
              <textarea
                className={`${inputCls} min-h-[70px]`}
                maxLength={1000}
                value={form.shareText}
                onChange={(e) => set('shareText', e.target.value)}
              />
            </Field>
          )}

          <div>
            <span className="mb-1 block text-xs font-semibold text-gray-600">Background colour</span>
            <div className="flex flex-wrap gap-2">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  onClick={() => set('bgColor', c)}
                  className={`h-8 w-8 rounded-full border-2 transition-transform ${
                    form.bgColor.toUpperCase() === c ? 'scale-110 border-gray-900' : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
            <div className="min-h-[20px] text-sm">
              {message && (
                <span className={`inline-flex items-center gap-1.5 ${message.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                  {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                  {message.text}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saving || uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
