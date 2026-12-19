"use client"

import React, { useCallback, useEffect, useState } from 'react'
import { History, X } from 'lucide-react'
import { fetchApi } from '@/lib/api'

export interface HisabLogChange {
  field: string
  label: string
  from: string
  to: string
}

export interface HisabLogItem {
  id: string
  entryId: string
  action: 'create' | 'update' | 'delete'
  changedBy: string
  changedAt: string
  entryDate: string
  summary: string
  changes: HisabLogChange[]
}

const LOG_API = '/api/v1/finance/daily-accounts/logs'

/** ISO timestamp -> 'DD/MM/YYYY, hh:mm AM/PM' in IST. */
export const fmtLogTime = (v: string) => {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  const h = ist.getUTCHours()
  const h12 = h % 12 || 12
  return `${p(ist.getUTCDate())}/${p(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()}, ${p(h12)}:${p(ist.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`
}

const BADGE: Record<HisabLogItem['action'], { label: string; cls: string }> = {
  create: { label: 'Added', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  update: { label: 'Edited', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  delete: { label: 'Deleted', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
}

/** Fetches and pages the log for one day (date=YYYY-MM-DD) or one entry (entryId). */
function useHisabLog(query: string, refreshKey: number) {
  const [items, setItems] = useState<HisabLogItem[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const fetchPage = useCallback(
    async (p: number) => {
      setLoading(true)
      setError('')
      try {
        const res = await fetchApi(`${LOG_API}?${query}&page=${p}`)
        const list: HisabLogItem[] = res?.items || []
        setItems((prev) => (p === 1 ? list : [...prev, ...list]))
        setPage(p)
        setHasMore(Boolean(res?.hasMore))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load change log')
      } finally {
        setLoading(false)
      }
    },
    [query]
  )

  useEffect(() => {
    const t = setTimeout(() => fetchPage(1), 0)
    return () => clearTimeout(t)
  }, [fetchPage, refreshKey])

  return { items, hasMore, loading, error, loadMore: () => fetchPage(page + 1) }
}

function LogRows({ items, loading, error, hasMore, onMore, showEntryDate }: {
  items: HisabLogItem[]
  loading: boolean
  error: string
  hasMore: boolean
  onMore: () => void
  showEntryDate?: boolean
}) {
  return (
    <>
      {error && <div className="px-4 py-3 text-xs font-bold text-rose-600">{error}</div>}
      {items.length === 0 && !error ? (
        <div className="py-6 text-center text-xs text-slate-400 font-bold">
          {loading ? 'Loading changes...' : 'No changes recorded.'}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((it) => {
            const b = BADGE[it.action] || BADGE.update
            return (
              <li key={it.id} className="px-4 py-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-md border font-bold ${b.cls}`}>{b.label}</span>
                  <span className="font-bold text-slate-800">{it.changedBy || 'Staff'}</span>
                  <span className="text-[11px] text-slate-400">{fmtLogTime(it.changedAt)}</span>
                  {showEntryDate && it.entryDate && (
                    <span className="text-[11px] text-slate-500">· Entry date {it.entryDate}</span>
                  )}
                </div>
                <div className="font-semibold text-slate-700">{it.summary}</div>
                {it.action === 'update' && it.changes.length > 0 && (
                  <ul className="space-y-0.5 pl-1">
                    {it.changes.map((c) => (
                      <li key={c.field} className="text-[11px] text-slate-600">
                        <span className="font-bold text-slate-700">{c.label}:</span>{' '}
                        <span className="line-through text-slate-400">{c.from || '—'}</span>
                        {' → '}
                        <span className="font-semibold text-slate-800">{c.to || '—'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {hasMore && (
        <div className="px-4 py-3 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onMore}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Load more'}
          </button>
        </div>
      )}
    </>
  )
}

/** "Change log" card for one day (date is ISO YYYY-MM-DD). Bump refreshKey after add/edit/delete. */
export default function HisabChangeLog({ date, refreshKey }: { date: string; refreshKey: number }) {
  const log = useHisabLog(`date=${encodeURIComponent(date)}`, refreshKey)
  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <History size={16} className="text-[#002FA7]" /> Change log
        </h2>
      </div>
      <LogRows {...log} onMore={log.loadMore} />
    </div>
  )
}

/** Dialog with the full history of one entry. */
export function HisabEntryHistoryDialog({ entryId, refreshKey = 0, onClose }: {
  entryId: string
  refreshKey?: number
  onClose: () => void
}) {
  const log = useHisabLog(`entryId=${encodeURIComponent(entryId)}`, refreshKey)
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Entry history"
        className="bg-white rounded-2xl max-w-xl w-full max-h-[80vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <History size={16} className="text-[#002FA7]" /> Entry history
          </h3>
          <button type="button" onClick={onClose} className="cursor-pointer" aria-label="Close">
            <X size={18} className="text-slate-400" />
          </button>
        </div>
        <div className="overflow-y-auto">
          <LogRows {...log} onMore={log.loadMore} showEntryDate />
        </div>
      </div>
    </div>
  )
}
