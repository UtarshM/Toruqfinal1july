'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import { Search } from 'lucide-react'
import { Panel, PanelHeader, Th, StateRow, ErrorBanner, inputCls, btnPrimary, btnGhost, errMsg } from './hrUi'

type LeaveType = { code: string; name: string; annual_quota: number; is_paid: boolean; is_active: boolean }
type Balance = { code: string; name: string; isPaid: boolean; quota: number; used: number; pending: number; remaining: number }
type Row = { userId: string; fullName: string; balances: Balance[] }

export default function LeaveBalanceTab() {
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(currentYear)
  const [types, setTypes] = useState<LeaveType[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<{ userId: string; code: string; value: string } | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(
    () =>
      fetchApi(`/api/v1/hr/leave-balance?all=1&year=${year}`)
        .then((res) => {
          setTypes(res?.types || [])
          setRows(res?.items || [])
          setError('')
        })
        .catch((e) => {
          setError(errMsg(e))
          setRows([])
        })
        .finally(() => setLoading(false)),
    [year]
  )

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? rows.filter((r) => r.fullName?.toLowerCase().includes(q)) : rows
  }, [rows, search])

  const saveQuota = async () => {
    if (!editing) return
    const quota = Number(editing.value)
    if (!Number.isFinite(quota) || quota < 0) {
      setError('Quota must be a non-negative number')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetchApi('/api/v1/hr/leave-balance', {
        method: 'PUT',
        body: JSON.stringify({ userId: editing.userId, code: editing.code, year, quota }),
      })
      const balances: Balance[] | undefined = res?.balances
      setRows((prev) =>
        prev.map((r) => {
          if (r.userId !== editing.userId) return r
          if (balances) return { ...r, balances }
          return { ...r, balances: r.balances.map((b) => (b.code === editing.code ? { ...b, quota, remaining: quota - b.used - b.pending } : b)) }
        })
      )
      setEditing(null)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1]

  return (
    <Panel>
      <PanelHeader>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Year:</span>
          <select value={year} onChange={(e) => { setLoading(true); setEditing(null); setYear(Number(e.target.value)) }} className={inputCls}>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee..."
            className={`${inputCls} pl-8 w-full sm:w-64`}
          />
        </div>
      </PanelHeader>
      <ErrorBanner message={rows.length ? error : ''} onClose={() => setError('')} />
      <p className="px-6 pt-4 text-[11px] text-gray-400 font-medium">Click a cell to edit that employee&apos;s quota for {year}.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50/50">
              <Th>Employee</Th>
              {types.map((t) => (
                <Th key={t.code}>
                  {t.name}
                  <span className="block text-[9px] text-gray-300 normal-case">{t.code}{t.is_paid ? '' : ' · unpaid'}</span>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <StateRow colSpan={types.length + 1} kind="loading" text="Loading leave balances..." />
            ) : error && rows.length === 0 ? (
              <StateRow colSpan={types.length + 1} kind="error" text={error} />
            ) : filtered.length === 0 ? (
              <StateRow colSpan={types.length + 1} kind="empty" text="No employees found." />
            ) : (
              filtered.map((r) => (
                <tr key={r.userId} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-6 py-4 font-bold text-sm text-gray-900 whitespace-nowrap">{r.fullName}</td>
                  {types.map((t) => {
                    const b = r.balances.find((x) => x.code === t.code)
                    const isEditing = editing?.userId === r.userId && editing?.code === t.code
                    if (isEditing) {
                      return (
                        <td key={t.code} className="px-6 py-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              autoFocus
                              value={editing.value}
                              onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveQuota()
                                if (e.key === 'Escape') setEditing(null)
                              }}
                              className={`${inputCls} w-20`}
                              aria-label={`Quota for ${t.name}`}
                            />
                            <button onClick={saveQuota} disabled={saving} className={btnPrimary}>{saving ? '...' : 'Save'}</button>
                            <button onClick={() => setEditing(null)} disabled={saving} className={btnGhost}>✕</button>
                          </div>
                        </td>
                      )
                    }
                    return (
                      <td
                        key={t.code}
                        className="px-6 py-4 cursor-pointer hover:bg-blue-50/50"
                        onClick={() => setEditing({ userId: r.userId, code: t.code, value: String(b?.quota ?? t.annual_quota ?? 0) })}
                        title="Click to edit quota"
                      >
                        {b ? (
                          <>
                            <div className={`text-sm font-black ${b.remaining < 0 ? 'text-rose-600' : 'text-gray-900'}`}>
                              {b.remaining} <span className="text-gray-400 font-bold">/ {b.quota}</span>
                            </div>
                            <div className="text-[10px] text-gray-400 font-medium">
                              used {b.used}{b.pending ? ` · pending ${b.pending}` : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-gray-300">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
