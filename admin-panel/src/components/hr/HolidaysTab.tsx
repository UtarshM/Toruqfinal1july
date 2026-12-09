'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import { Plus, Trash2 } from 'lucide-react'
import { Panel, PanelHeader, Th, StateRow, ErrorBanner, inputCls, btnPrimary, btnDark, errMsg } from './hrUi'

type Holiday = { id: string; date: string; name: string }
type LeaveType = { code: string; name: string; annual_quota: number; is_paid: boolean; is_active: boolean }

function HolidaysSection() {
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(currentYear)
  const [items, setItems] = useState<Holiday[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [form, setForm] = useState({ date: '', name: '' })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    return fetchApi(`/api/v1/hr/holidays?year=${year}`)
      .then((res) => {
        setItems(res?.items || [])
        setLoadError('')
      })
      .catch((e) => {
        setLoadError(errMsg(e))
        setItems([])
      })
      .finally(() => setLoading(false))
  }, [year])

  useEffect(() => {
    load()
  }, [load])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.date || !form.name.trim()) {
      setError('Date and name are required')
      return
    }
    setBusy(true)
    setError('')
    try {
      await fetchApi('/api/v1/hr/holidays', { method: 'POST', body: JSON.stringify({ date: form.date, name: form.name.trim() }) })
      setForm({ date: '', name: '' })
      await load()
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (h: Holiday) => {
    if (!window.confirm(`Delete holiday "${h.name}" on ${formatDateDMY(h.date)}?`)) return
    setBusy(true)
    setError('')
    try {
      await fetchApi(`/api/v1/hr/holidays?id=${encodeURIComponent(h.id)}`, { method: 'DELETE' })
      setItems((prev) => prev.filter((x) => x.id !== h.id))
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel>
      <PanelHeader>
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">🎉 Holidays</h3>
          <select value={year} onChange={(e) => { setLoading(true); setYear(Number(e.target.value)) }} className={inputCls}>
            {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} aria-label="Holiday date" />
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Holiday name"
            className={inputCls}
            aria-label="Holiday name"
          />
          <button type="submit" disabled={busy} className={`${btnPrimary} flex items-center gap-1`}>
            <Plus size={14} /> Add
          </button>
        </form>
      </PanelHeader>
      <ErrorBanner message={error} onClose={() => setError('')} />
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50/50">
              <Th>Date</Th>
              <Th>Name</Th>
              <Th right>Action</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <StateRow colSpan={3} kind="loading" text="Loading holidays..." />
            ) : loadError ? (
              <StateRow colSpan={3} kind="error" text={loadError} />
            ) : items.length === 0 ? (
              <StateRow colSpan={3} kind="empty" text={`No holidays added for ${year}.`} />
            ) : (
              items.map((h) => (
                <tr key={h.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 text-xs font-bold text-gray-900 whitespace-nowrap">
                    {formatDateDMY(h.date)}
                    <span className="ml-2 text-[10px] text-gray-400 font-medium">
                      {new Date(`${h.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm font-medium text-gray-700">{h.name}</td>
                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => remove(h)}
                      disabled={busy}
                      className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl cursor-pointer disabled:opacity-50"
                      aria-label={`Delete ${h.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

type EditableType = { code: string; name: string; annual_quota: string; is_paid: boolean; is_active: boolean; dirty?: boolean }

function LeaveTypesSection() {
  const [items, setItems] = useState<EditableType[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [savingCode, setSavingCode] = useState<string | null>(null)
  const [form, setForm] = useState({ code: '', name: '', quota: '', isPaid: true })
  const [adding, setAdding] = useState(false)

  const load = useCallback(() => {
    return fetchApi('/api/v1/hr/leave-types')
      .then((res) => {
        setItems(((res?.items || []) as LeaveType[]).map((t) => ({ ...t, annual_quota: String(t.annual_quota ?? 0) })))
        setLoadError('')
      })
      .catch((e) => {
        setLoadError(errMsg(e))
        setItems([])
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const patch = (code: string, changes: Partial<EditableType>) =>
    setItems((prev) => prev.map((t) => (t.code === code ? { ...t, ...changes, dirty: true } : t)))

  const save = async (t: EditableType) => {
    const quota = Number(t.annual_quota)
    if (!t.name.trim() || !Number.isFinite(quota) || quota < 0) {
      setError('Name is required and quota must be a non-negative number')
      return
    }
    setSavingCode(t.code)
    setError('')
    try {
      await fetchApi('/api/v1/hr/leave-types', {
        method: 'POST',
        body: JSON.stringify({ code: t.code, name: t.name.trim(), annualQuota: quota, isPaid: t.is_paid, isActive: t.is_active }),
      })
      setItems((prev) => prev.map((x) => (x.code === t.code ? { ...x, dirty: false } : x)))
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setSavingCode(null)
    }
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = form.code.trim().toUpperCase()
    const quota = Number(form.quota || 0)
    if (!code || !form.name.trim() || !Number.isFinite(quota) || quota < 0) {
      setError('Code, name and a non-negative quota are required')
      return
    }
    if (items.some((t) => t.code.toUpperCase() === code)) {
      setError(`Leave type ${code} already exists — edit it in the table`)
      return
    }
    setAdding(true)
    setError('')
    try {
      await fetchApi('/api/v1/hr/leave-types', {
        method: 'POST',
        body: JSON.stringify({ code, name: form.name.trim(), annualQuota: quota, isPaid: form.isPaid, isActive: true }),
      })
      setForm({ code: '', name: '', quota: '', isPaid: true })
      await load()
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setAdding(false)
    }
  }

  return (
    <Panel>
      <PanelHeader>
        <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">🗂️ Leave Types</h3>
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Code (e.g. CL)" className={`${inputCls} w-28`} aria-label="Leave type code" />
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className={`${inputCls} w-36`} aria-label="Leave type name" />
          <input type="number" min={0} step="0.5" value={form.quota} onChange={(e) => setForm({ ...form, quota: e.target.value })} placeholder="Quota" className={`${inputCls} w-20`} aria-label="Annual quota" />
          <label className="flex items-center gap-1 text-xs font-bold text-gray-600">
            <input type="checkbox" checked={form.isPaid} onChange={(e) => setForm({ ...form, isPaid: e.target.checked })} /> Paid
          </label>
          <button type="submit" disabled={adding} className={`${btnDark} flex items-center gap-1`}>
            <Plus size={14} /> Add leave type
          </button>
        </form>
      </PanelHeader>
      <ErrorBanner message={error} onClose={() => setError('')} />
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50/50">
              <Th>Code</Th>
              <Th>Name</Th>
              <Th>Annual Quota</Th>
              <Th>Paid</Th>
              <Th>Active</Th>
              <Th right>Action</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <StateRow colSpan={6} kind="loading" text="Loading leave types..." />
            ) : loadError ? (
              <StateRow colSpan={6} kind="error" text={loadError} />
            ) : items.length === 0 ? (
              <StateRow colSpan={6} kind="empty" text="No leave types configured." />
            ) : (
              items.map((t) => (
                <tr key={t.code} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-3 text-xs font-black text-gray-900">{t.code}</td>
                  <td className="px-6 py-3">
                    <input value={t.name} onChange={(e) => patch(t.code, { name: e.target.value })} className={`${inputCls} w-40`} aria-label={`${t.code} name`} />
                  </td>
                  <td className="px-6 py-3">
                    <input type="number" min={0} step="0.5" value={t.annual_quota} onChange={(e) => patch(t.code, { annual_quota: e.target.value })} className={`${inputCls} w-24`} aria-label={`${t.code} quota`} />
                  </td>
                  <td className="px-6 py-3">
                    <input type="checkbox" checked={t.is_paid} onChange={(e) => patch(t.code, { is_paid: e.target.checked })} aria-label={`${t.code} paid`} />
                  </td>
                  <td className="px-6 py-3">
                    <input type="checkbox" checked={t.is_active} onChange={(e) => patch(t.code, { is_active: e.target.checked })} aria-label={`${t.code} active`} />
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button onClick={() => save(t)} disabled={!t.dirty || savingCode === t.code} className={btnPrimary}>
                      {savingCode === t.code ? 'Saving...' : 'Save'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export default function HolidaysTab() {
  return (
    <div className="space-y-6">
      <HolidaysSection />
      <LeaveTypesSection />
    </div>
  )
}
