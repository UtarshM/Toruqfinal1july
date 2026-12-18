'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import {
  Panel, PanelHeader, Th, StateRow, Modal, Field,
  inputCls, btnPrimary, btnGhost, fmtMoney, errMsg,
} from './hrUi'
import { thisMonth } from './csv'

type Arrear = { userId: string; userName: string; held: number; paid: number; outstanding: number }
type Emp = { userId: string; fullName: string }
type Form = { userId: string; kind: 'held' | 'paid'; amount: string; month: string; note: string }

export default function ArrearsTab() {
  const [items, setItems] = useState<Arrear[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [employees, setEmployees] = useState<Emp[] | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [search, setSearch] = useState('')

  const load = useCallback(
    () =>
      fetchApi('/api/v1/hr/arrears?all=1')
        .then((res) => {
          setItems(res?.items || [])
          setLoadError('')
        })
        .catch((e) => {
          setLoadError(errMsg(e))
          setItems([])
        })
        .finally(() => setLoading(false)),
    []
  )

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? items.filter((i) => (i.userName || '').toLowerCase().includes(q)) : items
  }, [items, search])
  const totals = filtered.reduce((t, i) => ({ held: t.held + Number(i.held || 0), paid: t.paid + Number(i.paid || 0), outstanding: t.outstanding + Number(i.outstanding || 0) }), { held: 0, paid: 0, outstanding: 0 })

  const openForm = (userId = '', kind: 'held' | 'paid' = 'held') => {
    setFormError('')
    setForm({ userId, kind, amount: '', month: thisMonth(), note: '' })
    if (!employees) {
      fetchApi('/api/v1/hr/salary-structure')
        .then((res) => setEmployees((res?.items || []).map((s: Emp) => ({ userId: s.userId, fullName: s.fullName }))))
        .catch((e) => {
          setEmployees([])
          setFormError(`Couldn't load employees: ${errMsg(e)}`)
        })
    }
  }

  const outstandingFor = (userId: string) => items.find((i) => i.userId === userId)?.outstanding || 0

  const save = async () => {
    if (!form) return
    const amount = Number(form.amount)
    if (!form.userId) return setFormError('Pick an employee')
    if (!Number.isFinite(amount) || amount <= 0) return setFormError('Enter a valid amount')
    if (!/^\d{4}-\d{2}$/.test(form.month)) return setFormError('Pick a month')
    if (form.kind === 'paid' && amount > outstandingFor(form.userId)) {
      return setFormError(`Only ${fmtMoney(outstandingFor(form.userId))} is outstanding for this employee`)
    }
    setSaving(true)
    setFormError('')
    try {
      await fetchApi('/api/v1/hr/arrears', {
        method: 'POST',
        body: JSON.stringify({ userId: form.userId, kind: form.kind, amount, month: form.month, note: form.note.trim() }),
      })
      setForm(null)
      await load()
    } catch (e) {
      setFormError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel>
      <PanelHeader>
        <div>
          <h2 className="text-lg font-black text-gray-900">Arrears</h2>
          <p className="text-xs text-gray-500">
            Salary held back and later released. Outstanding:{' '}
            <span className="font-black text-amber-700">{fmtMoney(totals.outstanding)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className={inputCls} placeholder="Search employee" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className={btnPrimary} onClick={() => openForm()}>+ Add arrears</button>
        </div>
      </PanelHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100">
              <Th>Employee</Th>
              <Th right>Held</Th>
              <Th right>Paid</Th>
              <Th right>Outstanding</Th>
              <Th right>Actions</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <StateRow colSpan={5} kind="loading" text="Loading arrears..." />
            ) : loadError ? (
              <StateRow colSpan={5} kind="error" text={loadError} />
            ) : filtered.length === 0 ? (
              <StateRow colSpan={5} kind="empty" text={search ? 'No employees match your search.' : 'No arrears recorded.'} />
            ) : (
              filtered.map((i) => (
                <tr key={i.userId} className="hover:bg-gray-50/50">
                  <td className="px-6 py-3 text-sm font-bold text-gray-900">{i.userName}</td>
                  <td className="px-6 py-3 text-right text-xs font-semibold text-rose-600">{fmtMoney(i.held)}</td>
                  <td className="px-6 py-3 text-right text-xs font-semibold text-emerald-700">{fmtMoney(i.paid)}</td>
                  <td className="px-6 py-3 text-right text-sm font-black text-gray-900">{fmtMoney(i.outstanding)}</td>
                  <td className="px-6 py-3 text-right space-x-2 whitespace-nowrap">
                    <button className={btnGhost} onClick={() => openForm(i.userId, 'held')}>Hold</button>
                    <button className={btnGhost} disabled={!i.outstanding} onClick={() => openForm(i.userId, 'paid')}>Release</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {!loading && !loadError && filtered.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50">
                <td className="px-6 py-3 text-xs font-black uppercase text-gray-500">Total</td>
                <td className="px-6 py-3 text-right text-xs font-black text-rose-600">{fmtMoney(totals.held)}</td>
                <td className="px-6 py-3 text-right text-xs font-black text-emerald-700">{fmtMoney(totals.paid)}</td>
                <td className="px-6 py-3 text-right text-sm font-black text-gray-900">{fmtMoney(totals.outstanding)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {form && (
        <Modal title="Add arrears" onClose={() => !saving && setForm(null)}>
          {formError && <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">{formError}</div>}
          <Field label="Employee">
            <select className={`${inputCls} w-full`} value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} disabled={!employees}>
              <option value="">{employees ? '— Select employee —' : 'Loading employees...'}</option>
              {(employees || []).map((e) => (
                <option key={e.userId} value={e.userId}>{e.fullName}</option>
              ))}
            </select>
          </Field>
          <Field label="Kind">
            <div className="flex gap-2">
              {(['held', 'paid'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setForm({ ...form, kind: k })}
                  className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${form.kind === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-gray-600 border-gray-200'}`}
                >
                  {k === 'held' ? 'Held (withhold from salary)' : 'Paid (release)'}
                </button>
              ))}
            </div>
          </Field>
          {form.kind === 'paid' && form.userId && (
            <p className="text-[11px] text-gray-500">Outstanding: <b>{fmtMoney(outstandingFor(form.userId))}</b></p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)">
              <input type="number" min={1} className={`${inputCls} w-full`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Payroll month">
              <input type="month" className={`${inputCls} w-full`} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} />
            </Field>
          </div>
          <Field label="Note">
            <textarea className={`${inputCls} w-full`} rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={() => setForm(null)} disabled={saving}>Cancel</button>
            <button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          </div>
        </Modal>
      )}
    </Panel>
  )
}
