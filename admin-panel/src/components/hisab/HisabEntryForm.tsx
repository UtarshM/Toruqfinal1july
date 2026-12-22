"use client"

import React, { useState } from 'react'
import HisabDateInput from './HisabDateInput'

export type HisabMode = 'Cash' | 'Online' | 'Other'
export type HisabType = 'INCOME' | 'EXPENSE'

export interface HisabFormValues {
  entryDate: string
  entryType: HisabType
  amount: string
  category: string
  description: string
  staffName: string
  staffUserId: string | null
  paymentMode: HisabMode
}

export interface CategoryOption {
  name: string
  type: 'INCOME' | 'EXPENSE' | 'BOTH'
}

export interface StaffOption {
  id: string
  fullName: string
}

export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
}

export const emptyHisabForm = (date?: string): HisabFormValues => ({
  entryDate: date || todayIST(),
  entryType: 'INCOME',
  amount: '',
  category: '',
  description: '',
  staffName: '',
  staffUserId: null,
  paymentMode: 'Cash',
})

const inputCls =
  'w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#002FA7]'
const labelCls = 'text-[11px] font-bold text-slate-600 uppercase block mb-1'

interface Props {
  initial: HisabFormValues
  staff: StaffOption[]
  /** Categories made by Admin / Manager (Hisab Categories page) */
  categories?: CategoryOption[]
  submitLabel: string
  onSubmit: (values: HisabFormValues) => Promise<void>
  onCancel?: () => void
  /** Reset the form after a successful submit (create mode). */
  resetOnSuccess?: boolean
}

export default function HisabEntryForm({ initial, staff, categories = [], submitLabel, onSubmit, onCancel, resetOnSuccess }: Props) {
  const [v, setV] = useState<HisabFormValues>(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const listId = React.useId()

  // Only categories for this type; keep an old category on an entry being edited
  const typeCats = categories.filter((c) => c.type === 'BOTH' || c.type === v.entryType)
  const catNames = typeCats.map((c) => c.name)
  if (v.category && !catNames.includes(v.category)) catNames.unshift(v.category)

  const set = <K extends keyof HisabFormValues>(k: K, val: HisabFormValues[K]) => setV((p) => ({ ...p, [k]: val }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    const amt = Number(v.amount)
    if (!Number.isFinite(amt) || amt <= 0) return setErr('Enter an amount greater than 0.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.entryDate)) return setErr('Enter a valid date as DD/MM/YYYY (not in the future).')
    if (v.entryDate > todayIST()) return setErr('Date cannot be in the future.')
    if (typeCats.length > 0 && !v.category) return setErr('Pick a category.')
    setBusy(true)
    try {
      await onSubmit(v)
      if (resetOnSuccess) setV({ ...emptyHisabForm(v.entryDate), entryType: v.entryType, paymentMode: v.paymentMode })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save entry.')
    } finally {
      setBusy(false)
    }
  }

  const onStaffChange = (name: string) => {
    const match = staff.find((s) => s.fullName.toLowerCase() === name.trim().toLowerCase())
    setV((p) => ({ ...p, staffName: name, staffUserId: match?.id || null }))
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {err && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl">{err}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className={labelCls}>Date (DD/MM/YYYY) *</label>
          <HisabDateInput value={v.entryDate} max={todayIST()} onChange={(iso) => set('entryDate', iso)} className={inputCls} ariaLabel="Entry date" />
        </div>

        <div>
          <label className={labelCls}>Type *</label>
          <div className="grid grid-cols-2 gap-2">
            {(['INCOME', 'EXPENSE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setV((p) => {
                  const ok = categories.some((c) => c.name === p.category && (c.type === 'BOTH' || c.type === t))
                  return { ...p, entryType: t, category: ok ? p.category : '' }
                })}
                aria-pressed={v.entryType === t}
                className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                  v.entryType === t
                    ? t === 'INCOME'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {t === 'INCOME' ? 'Income' : 'Expense'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls}>Amount (₹) *</label>
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={v.amount}
            onChange={(e) => set('amount', e.target.value)}
            placeholder="e.g. 1500"
            className={inputCls}
            required
          />
        </div>

        <div>
          <label className={labelCls}>Payment Mode *</label>
          <div className="grid grid-cols-3 gap-2">
            {(['Cash', 'Online', 'Other'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => set('paymentMode', m)}
                aria-pressed={v.paymentMode === m}
                className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                  v.paymentMode === m ? 'bg-[#002FA7] border-[#002FA7] text-white' : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor={`${listId}-cat`} className={labelCls}>Category{typeCats.length > 0 ? ' *' : ''}</label>
          <select
            id={`${listId}-cat`}
            value={v.category}
            onChange={(e) => set('category', e.target.value)}
            className={inputCls}
          >
            <option value="">{catNames.length ? '— Pick category —' : 'No categories yet'}</option>
            {catNames.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>Staff Name</label>
          <input
            type="text"
            list={listId}
            value={v.staffName}
            onChange={(e) => onStaffChange(e.target.value)}
            placeholder="Pick or type a name"
            className={inputCls}
          />
          <datalist id={listId}>
            {staff.map((s) => (
              <option key={s.id} value={s.fullName} />
            ))}
          </datalist>
        </div>

        <div className="sm:col-span-2 lg:col-span-1">
          <label className={labelCls}>Description</label>
          <input
            type="text"
            value={v.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="What is this for?"
            className={inputCls}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 bg-[#002FA7] hover:bg-blue-800 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-60"
        >
          {busy ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  )
}
