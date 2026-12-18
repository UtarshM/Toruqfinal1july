'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, FilterChips, Modal, Field,
  inputCls, btnApprove, btnReject, btnGhost, btnPrimary, errMsg, fmtMoney,
} from './hrUi'

type Kind = 'leave' | 'outdoor' | 'advance' | 'correction'
type Item = {
  kind: Kind
  id: string
  userId: string
  userName: string
  title: string
  details: string
  status: string
  level: string
  createdAt: string
  amount?: number
  months?: number
  advanceKind?: 'advance' | 'loan'
}

const KIND_LABEL: Record<Kind, string> = { leave: 'Leave', outdoor: 'Outdoor', advance: 'Advance / Loan', correction: 'Correction' }

const nextMonth = () => {
  const ist = new Date(Date.now() + 5.5 * 3600_000)
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export default function ApprovalsTab() {
  const [items, setItems] = useState<Item[]>([])
  const [twoLevel, setTwoLevel] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState<Kind | 'all'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<{ item: Item; remarks: string } | null>(null)
  const [advance, setAdvance] = useState<{ item: Item; amount: string; months: string; startMonth: string } | null>(null)

  const load = useCallback(() => {
    return fetchApi('/api/v1/hr/approvals')
      .then((res) => {
        setItems(res?.items || [])
        setTwoLevel(!!res?.twoLevel)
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

  const shown = useMemo(() => (filter === 'all' ? items : items.filter((i) => i.kind === filter)), [items, filter])
  const count = (k: Kind) => items.filter((i) => i.kind === k).length

  const run = async (item: Item, fn: () => Promise<unknown>) => {
    setBusyId(item.id)
    setError('')
    setNotice('')
    try {
      await fn()
      await load()
      return true
    } catch (e) {
      setError(errMsg(e))
      return false
    } finally {
      setBusyId(null)
    }
  }

  const approve = (item: Item) => {
    if (item.kind === 'advance') {
      const isLoan = item.advanceKind === 'loan'
      setAdvance({
        item,
        amount: String(item.amount || ''),
        months: String(isLoan ? item.months || 6 : 1),
        startMonth: nextMonth(),
      })
      return
    }
    run(item, async () => {
      const res = await fetchApi('/api/v1/hr/approvals', {
        method: 'PATCH',
        body: JSON.stringify({ kind: item.kind, id: item.id, action: 'approve', remarks: '' }),
      })
      setNotice(res?.status === 'l1_approved' ? `${item.userName}: approved at L1, now waiting for HR.` : `${item.userName}: approved.`)
    })
  }

  const confirmReject = async () => {
    if (!rejecting) return
    const { item, remarks } = rejecting
    if (!window.confirm(`Reject ${item.userName}'s ${KIND_LABEL[item.kind].toLowerCase()} request?`)) return
    const ok = await run(item, async () => {
      if (item.kind === 'advance') {
        await fetchApi('/api/v1/hr/advances', { method: 'PATCH', body: JSON.stringify({ id: item.id, action: 'reject', remarks: remarks.trim() }) })
      } else {
        await fetchApi('/api/v1/hr/approvals', {
          method: 'PATCH',
          body: JSON.stringify({ kind: item.kind, id: item.id, action: 'reject', remarks: remarks.trim() }),
        })
      }
      setNotice(`${item.userName}: rejected.`)
    })
    if (ok) setRejecting(null)
  }

  const isLoan = advance?.item.advanceKind === 'loan'
  const maxMonths = isLoan ? 24 : 3
  const advAmount = Number(advance?.amount || 0)
  const advMonths = Math.min(maxMonths, Math.max(1, Math.floor(Number(advance?.months || 1))))
  const advValid = !!advance && advAmount > 0 && Number(advance.months) >= 1 && Number(advance.months) <= maxMonths && /^\d{4}-\d{2}$/.test(advance.startMonth)

  const confirmAdvance = async () => {
    if (!advance || !advValid) return
    const ok = await run(advance.item, async () => {
      await fetchApi('/api/v1/hr/advances', {
        method: 'PATCH',
        body: JSON.stringify({ id: advance.item.id, action: 'approve', amount: advAmount, months: advMonths, startMonth: advance.startMonth }),
      })
      setNotice(`${advance.item.userName}: ${isLoan ? 'loan' : 'advance'} approved.`)
    })
    if (ok) setAdvance(null)
  }

  return (
    <Panel>
      <PanelHeader>
        <FilterChips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All (${items.length})` },
            ...(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: `${KIND_LABEL[k]} (${count(k)})` })),
          ]}
        />
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-gray-400">{twoLevel ? 'Two-level approval (L1 manager → L2 HR)' : 'Single-level approval'}</span>
          <button className={btnGhost} onClick={() => { setLoading(true); load() }}>Refresh</button>
        </div>
      </PanelHeader>
      <ErrorBanner message={error} onClose={() => setError('')} />
      {notice && (
        <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-bold">{notice}</div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100">
              <Th>Employee</Th>
              <Th>Request</Th>
              <Th>Level</Th>
              <Th>Submitted</Th>
              <Th right>Action</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <StateRow colSpan={5} kind="loading" text="Loading approvals…" />
            ) : loadError ? (
              <StateRow colSpan={5} kind="error" text={loadError} />
            ) : shown.length === 0 ? (
              <StateRow colSpan={5} kind="empty" text="Nothing waiting for your approval." />
            ) : (
              shown.map((i) => (
                <tr key={`${i.kind}-${i.id}`} className="text-sm align-top">
                  <td className="px-6 py-4 font-bold text-gray-900">{i.userName}</td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-[9px] font-black uppercase tracking-wider">{KIND_LABEL[i.kind]}</span>
                    <p className="font-bold text-gray-800 mt-1">{i.title}</p>
                    {i.details && <p className="text-xs text-gray-500 mt-0.5">{i.details}</p>}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-3 py-1 border rounded-full text-[10px] font-black uppercase tracking-wider inline-block ${
                        i.level.includes('L2') ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {i.level}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-xs font-medium text-gray-500">{formatDateDMY(i.createdAt)}</td>
                  <td className="px-6 py-4 text-right whitespace-nowrap space-x-2">
                    <button className={btnApprove} disabled={busyId === i.id} onClick={() => approve(i)}>Approve</button>
                    <button className={btnReject} disabled={busyId === i.id} onClick={() => setRejecting({ item: i, remarks: '' })}>Reject</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {rejecting && (
        <Modal title={`Reject ${KIND_LABEL[rejecting.item.kind].toLowerCase()} request`} onClose={() => setRejecting(null)}>
          <p className="text-xs text-gray-600"><b>{rejecting.item.userName}</b> · {rejecting.item.title}</p>
          <Field label="Remarks (optional)">
            <textarea className={`${inputCls} w-full`} rows={3} value={rejecting.remarks} onChange={(e) => setRejecting({ ...rejecting, remarks: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setRejecting(null)}>Cancel</button>
            <button className={btnReject} disabled={busyId === rejecting.item.id} onClick={confirmReject}>Reject</button>
          </div>
        </Modal>
      )}

      {advance && (
        <Modal title={`Approve ${isLoan ? 'loan' : 'salary advance'}`} onClose={() => setAdvance(null)}>
          <p className="text-xs text-gray-600">
            <b>{advance.item.userName}</b> requested {fmtMoney(advance.item.amount)}
            {isLoan ? ` over ${advance.item.months} months` : ''}.
          </p>
          <Field label="Amount (₹)">
            <input type="number" min={1} className={`${inputCls} w-full`} value={advance.amount} onChange={(e) => setAdvance({ ...advance, amount: e.target.value })} />
          </Field>
          <Field label={`Months (1–${maxMonths})`}>
            <input type="number" min={1} max={maxMonths} className={`${inputCls} w-full`} value={advance.months} onChange={(e) => setAdvance({ ...advance, months: e.target.value })} />
          </Field>
          <Field label="Recovery starts (month)">
            <input type="month" className={`${inputCls} w-full`} value={advance.startMonth} onChange={(e) => setAdvance({ ...advance, startMonth: e.target.value })} />
          </Field>
          <div className="px-4 py-3 bg-gray-50 rounded-xl text-xs font-bold text-gray-700">
            EMI: {advValid ? `${fmtMoney(Math.round(advAmount / advMonths))} × ${advMonths} month(s)` : '—'}
          </div>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setAdvance(null)}>Cancel</button>
            <button className={btnPrimary} disabled={!advValid || busyId === advance.item.id} onClick={confirmAdvance}>Approve</button>
          </div>
        </Modal>
      )}
    </Panel>
  )
}
