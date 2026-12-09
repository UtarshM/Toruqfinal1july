'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, FilterChips, StatusBadge, Modal, Field,
  inputCls, btnApprove, btnReject, btnGhost, errMsg,
} from './hrUi'

type Status = 'pending' | 'approved' | 'rejected'
type Outdoor = {
  id: string
  userId: string
  userName: string
  kind: 'outdoor_duty' | 'outdoor_lunch'
  date: string
  fromTime: string | null
  toTime: string | null
  place: string | null
  purpose: string | null
  status: Status
  remarks: string | null
  createdAt: string
}

const KIND_LABEL: Record<string, string> = { outdoor_duty: 'Outdoor Duty', outdoor_lunch: 'Outdoor Lunch' }
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

export default function OutdoorTab() {
  const [items, setItems] = useState<Outdoor[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Status | 'all'>('pending')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deciding, setDeciding] = useState<{ item: Outdoor; action: 'approve' | 'reject'; remarks: string } | null>(null)

  const load = useCallback(() => {
    const q = filter === 'all' ? '' : `&status=${filter}`
    return fetchApi(`/api/v1/hr/outdoor?all=1${q}`)
      .then((res) => {
        setItems(res?.items || [])
        setLoadError('')
      })
      .catch((e) => {
        setLoadError(errMsg(e))
        setItems([])
      })
      .finally(() => setLoading(false))
  }, [filter])

  useEffect(() => {
    load()
  }, [load])

  const submit = async () => {
    if (!deciding) return
    const { item, action, remarks } = deciding
    if (action === 'reject' && !window.confirm(`Reject ${item.userName}'s ${KIND_LABEL[item.kind] || item.kind} request on ${formatDateDMY(item.date)}?`)) return
    setBusyId(item.id)
    setError('')
    try {
      await fetchApi('/api/v1/hr/outdoor', { method: 'PATCH', body: JSON.stringify({ id: item.id, action, remarks: remarks.trim() }) })
      setDeciding(null)
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Panel>
      <PanelHeader>
        <FilterChips
          value={filter}
          onChange={(v) => { if (v !== filter) { setLoading(true); setFilter(v) } }}
          options={[
            { value: 'pending', label: '⏳ Pending' },
            { value: 'approved', label: '✅ Approved' },
            { value: 'rejected', label: '❌ Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
        <span className="text-xs font-bold text-gray-500">{items.length} request{items.length === 1 ? '' : 's'}</span>
      </PanelHeader>
      <ErrorBanner message={deciding ? '' : error} onClose={() => setError('')} />
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50/50">
              <Th>Employee</Th>
              <Th>Type</Th>
              <Th>Date & Time</Th>
              <Th>Place & Purpose</Th>
              <Th>Status</Th>
              <Th right>Action</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <StateRow colSpan={6} kind="loading" text="Loading outdoor requests..." />
            ) : loadError ? (
              <StateRow colSpan={6} kind="error" text={loadError} />
            ) : items.length === 0 ? (
              <StateRow colSpan={6} kind="empty" text="No outdoor requests found." />
            ) : (
              items.map((o) => (
                <tr key={o.id} className="hover:bg-gray-50/50 transition-colors align-top">
                  <td className="px-6 py-4">
                    <div className="font-bold text-sm text-gray-900">{o.userName || 'Unknown'}</div>
                    <div className="text-[11px] text-gray-400">Applied {formatDateDMY(o.createdAt)}</div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider rounded-lg border border-slate-200 inline-block whitespace-nowrap">
                      {KIND_LABEL[o.kind] || o.kind}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-xs font-bold text-gray-900">{formatDateDMY(o.date)}</div>
                    {(o.fromTime || o.toTime) && (
                      <div className="text-[11px] text-gray-500">{hhmm(o.fromTime)} → {hhmm(o.toTime)}</div>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-xs font-bold text-gray-700">{o.place || '—'}</div>
                    <p className="text-xs text-gray-500 line-clamp-2 max-w-xs">{o.purpose || ''}</p>
                    {o.remarks && <p className="text-[11px] text-gray-400 italic mt-1 max-w-xs">HR: {o.remarks}</p>}
                  </td>
                  <td className="px-6 py-4"><StatusBadge status={o.status} /></td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    {o.status === 'pending' && (
                      <div className="flex justify-end gap-2">
                        <button disabled={busyId === o.id} className={btnApprove} onClick={() => setDeciding({ item: o, action: 'approve', remarks: '' })}>
                          Approve
                        </button>
                        <button disabled={busyId === o.id} className={btnReject} onClick={() => setDeciding({ item: o, action: 'reject', remarks: '' })}>
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {deciding && (
        <Modal
          title={`${deciding.action === 'approve' ? 'Approve' : 'Reject'} — ${deciding.item.userName}`}
          onClose={() => setDeciding(null)}
        >
          <p className="text-xs text-gray-500">
            {KIND_LABEL[deciding.item.kind] || deciding.item.kind} on {formatDateDMY(deciding.item.date)}
            {deciding.item.place ? ` at ${deciding.item.place}` : ''}
          </p>
          <Field label="Remarks (optional)">
            <textarea
              rows={3}
              value={deciding.remarks}
              onChange={(e) => setDeciding({ ...deciding, remarks: e.target.value })}
              className={`${inputCls} w-full`}
            />
          </Field>
          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setDeciding(null)}>Cancel</button>
            <button
              className={
                deciding.action === 'approve'
                  ? 'px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-50'
                  : 'px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50'
              }
              disabled={busyId === deciding.item.id}
              onClick={submit}
            >
              {busyId === deciding.item.id ? 'Saving...' : deciding.action === 'approve' ? 'Approve' : 'Reject'}
            </button>
          </div>
        </Modal>
      )}
    </Panel>
  )
}
