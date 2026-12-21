"use client"

import React, { useState } from 'react'
import { AlertCircle, Check, RefreshCw, X } from 'lucide-react'
import { fetchApi } from '@/lib/api'
import HisabDateInput from '@/components/hisab/HisabDateInput'
import PrivateFileField from '@/components/files/PrivateFileField'
import { CLAIM_FIELDS, CLAIM_SECTIONS, ClaimField, claimToForm, splitRefs } from './claimFields'

const INPUT =
  'w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500'

interface Props {
  /** Claim to complete or correct; leave out for a new one. */
  claim?: any
  defaultEmail?: string
  onClose: () => void
  onSaved: (claim: any) => void
}

/** The 24-question claim form. Only the starred questions are needed to save; the rest can follow later. */
export default function ClaimForm({ claim, defaultEmail = '', onClose, onSaved }: Props) {
  const [initial] = useState(() => {
    const f = claimToForm(claim)
    return claim ? f : { ...f, email: defaultEmail }
  })
  const [form, setForm] = useState(initial)
  const [uploads, setUploads] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }))

  const close = () => {
    const changed = CLAIM_FIELDS.some((f) => form[f.key] !== initial[f.key])
    if (!changed || confirm('Close without saving? What you entered will be lost.')) onClose()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    // The date box is text, so the browser's own "required" cannot tell a wrong date from an empty one
    const missing = CLAIM_FIELDS.filter((f) => f.required && !form[f.key].trim())
    if (missing.length) return setError(`Please fill: ${missing.map((f) => f.label).join(', ')}.`)
    setSaving(true)
    try {
      const body = claim
        ? { id: claim.id, ...Object.fromEntries(CLAIM_FIELDS.filter((f) => form[f.key] !== initial[f.key]).map((f) => [f.key, form[f.key]])) }
        : form
      onSaved(await fetchApi('/api/v1/claims', { method: claim ? 'PATCH' : 'POST', body: JSON.stringify(body) }, 1))
    } catch (err: any) {
      setError(err.message || 'Could not save the claim')
      setSaving(false)
    }
  }

  const input = (f: ClaimField) => {
    const id = `claim-${f.key}`
    const value = form[f.key]
    const onChange = (e: { target: { value: string } }) => set(f.key, e.target.value)
    switch (f.type) {
      case 'file':
        return (
          <PrivateFileField
            ariaLabel={f.label}
            value={splitRefs(value)}
            onChange={(refs) => set(f.key, refs.join('\n'))}
            target={{ scope: 'claims', field: f.key }}
            {...f.file!}
            onBusy={(busy) => setUploads((n) => n + (busy ? 1 : -1))}
          />
        )
      case 'select': {
        // Keep an older value that is no longer in the list
        const options = value && !f.options!.includes(value) ? [value, ...f.options!] : f.options!
        return (
          <select id={id} value={value} onChange={onChange} className={INPUT}>
            <option value="">Choose</option>
            {options.map((o) => <option key={o}>{o}</option>)}
          </select>
        )
      }
      case 'date':
        return <HisabDateInput value={value} onChange={(iso) => set(f.key, iso)} className={INPUT} ariaLabel={f.label} />
      case 'textarea':
        return <textarea id={id} rows={2} value={value} onChange={onChange} className={INPUT} />
      default:
        return (
          <input
            id={id}
            type={f.type === 'mobile' ? 'tel' : f.type}
            min={f.type === 'number' ? 0 : undefined}
            step={f.key === 'estimatedLoss' ? 'any' : undefined}
            value={value}
            onChange={(e) => set(f.key, f.key === 'vehicleRegNumber' ? e.target.value.toUpperCase() : e.target.value)}
            placeholder={f.placeholder}
            className={INPUT}
          />
        )
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/60">
      <form
        onSubmit={submit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-form-title"
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-gray-200 flex items-start justify-between gap-4">
          <div>
            <h2 id="claim-form-title" className="text-lg font-bold text-gray-900">{claim ? 'Complete / edit claim' : 'New claim form'}</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Questions marked <span className="text-rose-600 font-bold">*</span> are needed now. The rest can be added later and stay &quot;Pending&quot; until then.
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-7 overflow-y-auto overscroll-contain">
          {CLAIM_SECTIONS.map((s) => (
            <fieldset key={s.title}>
              <legend className="w-full text-sm font-bold text-gray-900 border-b border-gray-100 pb-2 mb-4">{s.title}</legend>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {s.fields.map((f) => (
                  <div key={f.key} className={f.key === 'spotPhotosVideosUrl' ? 'md:col-span-2' : ''}>
                    <label htmlFor={`claim-${f.key}`} className="block text-xs font-semibold text-gray-700 mb-1.5">
                      {f.label} {f.required && <span className="text-rose-600">*</span>}
                    </label>
                    {input(f)}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-gray-200 bg-gray-50">
          {error && (
            <p role="alert" className="mb-3 text-xs font-semibold text-rose-700 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0" /> {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={close} className="px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploads > 0}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {saving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={16} />}
              {saving ? 'Saving…' : uploads > 0 ? 'Uploading…' : claim ? 'Save changes' : 'Save claim'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
