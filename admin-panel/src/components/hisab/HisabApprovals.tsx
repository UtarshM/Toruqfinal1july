"use client"

import React, { useState } from 'react'
import { Clock, Check, X } from 'lucide-react'
import { fetchApi } from '@/lib/api'
import { fmtLogTime, type HisabLogChange } from './HisabChangeLog'

export interface HisabRequest {
  id: string
  entryId: string
  action: 'update' | 'delete'
  requestedBy: string
  requestedAt: string
  entryDate: string
  summary: string
  changes: HisabLogChange[]
}

/** Hisab edits and deletes that wait for a Manager / Admin. Others see the list without the buttons. */
export default function HisabApprovals({ items, canApprove, onDone }: { items: HisabRequest[]; canApprove: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState('')
  const [rejecting, setRejecting] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  if (items.length === 0) return null

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setBusy(id)
    setError('')
    try {
      await fetchApi('/api/v1/finance/daily-accounts/requests', { method: 'POST', body: JSON.stringify({ id, decision, reason: decision === 'reject' ? reason : '' }) })
      setRejecting('')
      setReason('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the decision.')
    } finally {
      setBusy('')
      onDone()
    }
  }

  return (
    <section aria-label="Waiting for approval" className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
      <h2 className="text-sm font-black text-amber-900 flex items-center gap-2">
        <Clock size={16} /> Waiting for approval ({items.length})
      </h2>
      {!canApprove && <p className="text-xs font-semibold text-amber-800">Nothing changes until a Manager or Admin approves.</p>}
      {error && <p role="alert" className="text-xs font-bold text-rose-700">{error}</p>}
      {items.map((r) => (
        <div key={r.id} className="bg-white border border-amber-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2 py-0.5 rounded-md font-bold ${r.action === 'delete' ? 'bg-rose-50 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
              {r.action === 'delete' ? 'Delete' : 'Edit'}
            </span>
            <span className="font-bold text-slate-900">{r.summary}</span>
            <span className="text-slate-600">Hisab of {r.entryDate}</span>
          </div>
          {r.changes.map((c) => (
            <div key={c.field} className="text-slate-700">
              <strong>{c.label}:</strong> <span className="line-through">{c.from || '(empty)'}</span> → <strong>{c.to || '(empty)'}</strong>
            </div>
          ))}
          <div className="text-slate-600">Asked by {r.requestedBy} · {fmtLogTime(r.requestedAt)}</div>
          {canApprove && (rejecting === r.id ? (
            <div className="flex flex-wrap gap-2">
              <input
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                aria-label="Reason for rejecting"
                placeholder="Reason *"
                className="flex-1 min-w-[180px] border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-[#002FA7]"
              />
              <button type="button" disabled={!reason.trim() || busy === r.id} onClick={() => decide(r.id, 'reject')} className="px-3 py-2 rounded-lg font-bold bg-rose-600 text-white cursor-pointer disabled:opacity-50">Reject</button>
              <button type="button" onClick={() => setRejecting('')} className="px-3 py-2 rounded-lg font-bold bg-slate-100 text-slate-800 cursor-pointer">Cancel</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" disabled={!!busy} onClick={() => decide(r.id, 'approve')} className="px-3 py-2 rounded-lg font-bold bg-emerald-700 text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"><Check size={13} /> Approve</button>
              <button type="button" disabled={!!busy} onClick={() => { setRejecting(r.id); setReason('') }} className="px-3 py-2 rounded-lg font-bold bg-white border border-rose-300 text-rose-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"><X size={13} /> Reject</button>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
