'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, FilterChips, StatusBadge, Modal, Field,
  inputCls, btnApprove, btnReject, btnGhost, btnPrimary, fmtMoney, errMsg,
} from './hrUi'

type Status = 'pending' | 'approved' | 'rejected' | 'closed'
type Advance = {
  id: string
  userId: string
  userName: string
  kind: 'advance' | 'loan'
  amount: number
  reason: string | null
  status: Status
  months: number | null
  emiAmount: number | null
  startMonth: string | null
  recovered: number
  outstanding: number
  remarks: string | null
  createdAt: string
}

const nextMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function AdvancesTab() {
  const [items, setItems] = useState<Advance[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Status | 'all'>('pending')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [approving, setApproving] = useState<{ item: Advance; amount: string; months: string; startMonth: string } | null>(null)
  const [rejecting, setRejecting] = useState<{ item: Advance; remarks: string } | null>(null)
  const [adding, setAdding] = useState<{ userId: string; kind: 'advance' | 'loan'; amount: string; months: string; startMonth: string; reason: string } | null>(null)
  const [employees, setEmployees] = useState<{ userId: string; fullName: string }[]>([])
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    return fetchApi('/api/v1/hr/advances?all=1')
      .then((res) => {
        setItems(res?.items || [])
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

  useEffect(() => {
    if (!adding || employees.length) return
    fetchApi('/api/v1/hr/salary-structure')
      .then((res) => setEmployees((res?.items || []).map((i: any) => ({ userId: i.userId, fullName: i.fullName }))))
      .catch(() => {})
  }, [adding, employees.length])

  const addMax = adding?.kind === 'loan' ? 24 : 3
  const addAmount = Number(adding?.amount || 0)
  const addMonths = Number(adding?.months || 0)
  const addValid = !!adding && !!adding.userId && addAmount > 0 && Number.isInteger(addMonths) && addMonths >= 1 && addMonths <= addMax && /^\d{4}-\d{2}$/.test(adding.startMonth) && !!adding.reason.trim()

  const submitAdd = async () => {
    if (!adding || !addValid) return
    setSaving(true)
    setError('')
    try {
      await fetchApi('/api/v1/hr/advances', {
        method: 'POST',
        body: JSON.stringify({ userId: adding.userId, kind: adding.kind, amount: addAmount, months: addMonths, startMonth: adding.startMonth, reason: adding.reason.trim() }),
      })
      setAdding(null)
      setFilter('approved')
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const filtered = useMemo(() => (filter === 'all' ? items : items.filter((i) => i.status === filter)), [items, filter])
  const pendingCount = items.filter((i) => i.status === 'pending').length
  const totalOutstanding = items.filter((i) => i.status === 'approved').reduce((s, i) => s + Number(i.outstanding || 0), 0)

  const act = async (id: string, body: Record<string, unknown>) => {
    setBusyId(id)
    setError('')
    try {
      await fetchApi('/api/v1/hr/advances', { method: 'PATCH', body: JSON.stringify({ id, ...body }) })
      await load()
      return true
    } catch (e) {
      setError(errMsg(e))
      return false
    } finally {
      setBusyId(null)
    }
  }

  const maxMonths = approving?.item.kind === 'loan' ? 24 : 3
  const apAmount = Number(approving?.amount || 0)
  const apMonths = Number(approving?.months || 0)
  const apValid = !!approving && apAmount > 0 && Number.isInteger(apMonths) && apMonths >= 1 && apMonths <= maxMonths && /^\d{4}-\d{2}$/.test(approving.startMonth)
  const emiPreview = apValid ? Math.round(apAmount / apMonths) : 0

  const submitApprove = async () => {
    if (!approving || !apValid) return
    const ok = await act(approving.item.id, { action: 'approve', amount: apAmount, months: apMonths, startMonth: approving.startMonth })
    if (ok) setApproving(null)
  }

  const submitReject = async () => {
    if (!rejecting) return
    if (!window.confirm(`Reject ${rejecting.item.userName}'s ${rejecting.item.kind} request of ${fmtMoney(rejecting.item.amount)}?`)) return
    const ok = await act(rejecting.item.id, { action: 'reject', remarks: rejecting.remarks.trim() })
    if (ok) setRejecting(null)
  }

  const close = async (a: Advance) => {
    const msg =
      Number(a.outstanding) > 0
        ? `Close ${a.userName}'s ${a.kind}? ${fmtMoney(a.outstanding)} is still outstanding and will no longer be recovered.`
        : `Close ${a.userName}'s ${a.kind}?`
    if (!window.confirm(msg)) return
    await act(a.id, { action: 'close' })
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-wider text-amber-500">Pending Requests</p>
          <h3 className="text-2xl font-black text-amber-600 mt-1">{loading ? '—' : pendingCount}</h3>
        </div>
        <div className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-wider text-indigo-500">Total Outstanding</p>
          <h3 className="text-2xl font-black text-indigo-600 mt-1">{loading ? '—' : fmtMoney(totalOutstanding)}</h3>
        </div>
      </div>

      <Panel>
        <PanelHeader>
          <FilterChips
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'pending', label: '⏳ Pending' },
              { value: 'approved', label: '✅ Approved' },
              { value: 'rejected', label: '❌ Rejected' },
              { value: 'closed', label: '🔒 Closed' },
              { value: 'all', label: 'All' },
            ]}
          />
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-gray-500">{filtered.length} record{filtered.length === 1 ? '' : 's'}</span>
            <button
              className={btnPrimary}
              onClick={() => setAdding({ userId: '', kind: 'advance', amount: '', months: '1', startMonth: nextMonth(), reason: '' })}
            >
              + Add Upaad / Loan
            </button>
          </div>
        </PanelHeader>
        <ErrorBanner message={error} onClose={() => setError('')} />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50">
                <Th>Employee</Th>
                <Th>Type & Reason</Th>
                <Th>Amount</Th>
                <Th>Repayment</Th>
                <Th>Status</Th>
                <Th right>Action</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <StateRow colSpan={6} kind="loading" text="Loading advances & loans..." />
              ) : loadError ? (
                <StateRow colSpan={6} kind="error" text={loadError} />
              ) : filtered.length === 0 ? (
                <StateRow colSpan={6} kind="empty" text="No requests in this status." />
              ) : (
                filtered.map((a) => {
                  const pct = a.amount > 0 ? Math.min(100, Math.round((Number(a.recovered || 0) / a.amount) * 100)) : 0
                  return (
                    <tr key={a.id} className="hover:bg-gray-50/50 transition-colors align-top">
                      <td className="px-6 py-4">
                        <div className="font-bold text-sm text-gray-900">{a.userName || 'Unknown'}</div>
                        <div className="text-[11px] text-gray-400">{formatDateDMY(a.createdAt)}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-lg border border-slate-200 inline-block mb-1">
                          {a.kind}
                        </span>
                        <p className="text-xs text-gray-600 font-medium line-clamp-2 max-w-xs">{a.reason || 'No reason provided'}</p>
                        {a.remarks && <p className="text-[11px] text-gray-400 italic mt-1 max-w-xs">HR: {a.remarks}</p>}
                      </td>
                      <td className="px-6 py-4 text-sm font-black text-gray-900 whitespace-nowrap">{fmtMoney(a.amount)}</td>
                      <td className="px-6 py-4 min-w-[180px]">
                        {a.status === 'approved' || a.status === 'closed' ? (
                          <div className="space-y-1">
                            <div className="text-[11px] text-gray-500 font-medium">
                              {a.months ? `${a.months} × ${fmtMoney(a.emiAmount)}` : ''}{a.startMonth ? ` from ${a.startMonth.split('-').reverse().join('/')}` : ''}
                            </div>
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                            </div>
                            <div className="text-[11px] font-bold text-gray-600">
                              {fmtMoney(a.recovered)} / {fmtMoney(a.amount)} recovered
                            </div>
                            <div className="text-[11px] font-bold text-indigo-600">Outstanding: {fmtMoney(a.outstanding)}</div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4"><StatusBadge status={a.status} /></td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        {a.status === 'pending' && (
                          <div className="flex justify-end gap-2">
                            <button
                              disabled={busyId === a.id}
                              className={btnApprove}
                              onClick={() => setApproving({ item: a, amount: String(a.amount), months: String(a.months || 1), startMonth: a.startMonth || nextMonth() })}
                            >
                              Approve
                            </button>
                            <button disabled={busyId === a.id} className={btnReject} onClick={() => setRejecting({ item: a, remarks: '' })}>
                              Reject
                            </button>
                          </div>
                        )}
                        {a.status === 'approved' && (
                          <button disabled={busyId === a.id} className={btnGhost} onClick={() => close(a)}>
                            {busyId === a.id ? '...' : 'Close'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {approving && (
        <Modal title={`Approve ${approving.item.kind} — ${approving.item.userName}`} onClose={() => setApproving(null)}>
          <p className="text-xs text-gray-500">Requested: {fmtMoney(approving.item.amount)}</p>
          <Field label="Approved amount (₹)">
            <input type="number" min={1} value={approving.amount} onChange={(e) => setApproving({ ...approving, amount: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <Field label={`Months (1–${maxMonths})`}>
            <input type="number" min={1} max={maxMonths} step={1} value={approving.months} onChange={(e) => setApproving({ ...approving, months: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <Field label="Recovery start month">
            <input type="month" value={approving.startMonth} onChange={(e) => setApproving({ ...approving, startMonth: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-xs font-bold text-blue-700">
            {apValid ? `EMI: ${fmtMoney(emiPreview)} / month for ${apMonths} month${apMonths > 1 ? 's' : ''}` : `Enter a valid amount and 1–${maxMonths} months`}
          </div>
          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setApproving(null)}>Cancel</button>
            <button className={btnPrimary} disabled={!apValid || busyId === approving.item.id} onClick={submitApprove}>
              {busyId === approving.item.id ? 'Approving...' : 'Approve'}
            </button>
          </div>
        </Modal>
      )}

      {adding && (
        <Modal title="Add Upaad (advance) / Loan" onClose={() => setAdding(null)}>
          <p className="text-xs text-gray-500">Added by HR is approved straight away. The monthly amount is cut from salary from the start month.</p>
          <Field label="Employee">
            <select value={adding.userId} onChange={(e) => setAdding({ ...adding, userId: e.target.value })} className={`${inputCls} w-full`}>
              <option value="">{employees.length ? 'Select employee' : 'Loading...'}</option>
              {employees.map((e) => (
                <option key={e.userId} value={e.userId}>{e.fullName}</option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <select
              value={adding.kind}
              onChange={(e) => setAdding({ ...adding, kind: e.target.value as 'advance' | 'loan', months: e.target.value === 'loan' ? '6' : '1' })}
              className={`${inputCls} w-full`}
            >
              <option value="advance">Upaad (salary advance)</option>
              <option value="loan">Loan</option>
            </select>
          </Field>
          <Field label="Amount (₹)">
            <input type="number" min={1} inputMode="numeric" value={adding.amount} onChange={(e) => setAdding({ ...adding, amount: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <Field label={`Months (1–${addMax})`}>
            <input type="number" min={1} max={addMax} step={1} inputMode="numeric" value={adding.months} onChange={(e) => setAdding({ ...adding, months: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <Field label="Deduct from month">
            <input type="month" value={adding.startMonth} onChange={(e) => setAdding({ ...adding, startMonth: e.target.value })} className={`${inputCls} w-full`} />
          </Field>
          <Field label="Reason">
            <input type="text" value={adding.reason} onChange={(e) => setAdding({ ...adding, reason: e.target.value })} placeholder="e.g. Medical, family function" className={`${inputCls} w-full`} />
          </Field>
          <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-xs font-bold text-blue-700">
            {addValid ? `${fmtMoney(Math.round(addAmount / addMonths))} / month for ${addMonths} month${addMonths > 1 ? 's' : ''}` : 'Fill in employee, amount, months and reason'}
          </div>
          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setAdding(null)}>Cancel</button>
            <button className={btnPrimary} disabled={!addValid || saving} onClick={submitAdd}>
              {saving ? 'Saving...' : 'Add'}
            </button>
          </div>
        </Modal>
      )}

      {rejecting && (
        <Modal title={`Reject ${rejecting.item.kind} — ${rejecting.item.userName}`} onClose={() => setRejecting(null)}>
          <Field label="Remarks">
            <textarea
              rows={3}
              value={rejecting.remarks}
              onChange={(e) => setRejecting({ ...rejecting, remarks: e.target.value })}
              placeholder="Reason for rejection"
              className={`${inputCls} w-full`}
            />
          </Field>
          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setRejecting(null)}>Cancel</button>
            <button
              className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
              disabled={busyId === rejecting.item.id}
              onClick={submitReject}
            >
              {busyId === rejecting.item.id ? 'Rejecting...' : 'Reject'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
