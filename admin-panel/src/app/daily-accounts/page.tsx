"use client"

import React, { useState, useEffect, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { useAuth } from '@/context/AuthContext'
import { fetchApi } from '@/lib/api'
import { Receipt, Lock, Plus, Edit3, CheckCircle2, Search, X, Trash2, Download, ChevronLeft, ChevronRight, History } from 'lucide-react'
import HisabChangeLog, { HisabEntryHistoryDialog } from '@/components/hisab/HisabChangeLog'
import HisabSummaryCards, { HisabSummary, inr } from '@/components/hisab/HisabSummaryCards'
import HisabApprovals, { type HisabRequest } from '@/components/hisab/HisabApprovals'
import HisabStaffTable from '@/components/hisab/HisabStaffTable'
import HisabDateInput, { isoToDmy } from '@/components/hisab/HisabDateInput'
import HisabEntryForm, {
  HisabFormValues,
  StaffOption,
  CategoryOption,
  emptyHisabForm,
  todayIST,
} from '@/components/hisab/HisabEntryForm'

interface HisabItem {
  id: string
  entryDate: string
  entryType: 'INCOME' | 'EXPENSE'
  amount: number
  category: string
  description: string
  note: string
  gadiNumber: string
  staffName: string
  staffUserId: string | null
  paymentMode: 'Cash' | 'Online' | 'Other'
  createdByName: string
  createdAt: string
}

const PAGE_SIZE = 50
const API = '/api/v1/finance/daily-accounts'

const toPayload = (v: HisabFormValues) => ({
  entryDate: v.entryDate,
  entryType: v.entryType,
  amount: Number(v.amount),
  category: v.category,
  description: v.description.trim(),
  staffName: v.staffName.trim(),
  staffUserId: v.staffUserId,
  paymentMode: v.paymentMode,
})

/** DD/MM/YYYY, HH:MM in IST — Hisab always uses Indian date order. */
const fmtDateTime = (v: string) => {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString()
  return `${isoToDmy(ist)}, ${ist.slice(11, 16)}`
}

const csvCell = (s: unknown) => {
  let t = String(s ?? '')
  if (/^[=+\-@]/.test(t)) t = `'${t}` // avoid spreadsheet formula injection
  return `"${t.replace(/"/g, '""')}"`
}

export default function DailyAccountsPage() {
  const { user, permissions } = useAuth()
  const roleUpper = (user?.role?.name || (typeof user?.role === 'string' ? user.role : '') || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isAdmin = roleUpper === 'ADMIN' || roleUpper.includes('ADMIN')
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isAccountant =
    roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE')
  const byRole = isSuperAdmin || isAdmin || isManager || isAccountant
  const canView = byRole || permissions.includes('hisab.view')
  const canEdit = byRole || permissions.includes('hisab.edit')
  // Everyone else's edits and deletes wait for a Manager or Admin
  const canApprove = isSuperAdmin || isAdmin || isManager
  // "Hisab: add only" shows just the form: no entries, no totals
  const canAdd = canEdit || permissions.includes('hisab.add')

  const [date, setDateState] = useState(todayIST())
  const [summary, setSummary] = useState<HisabSummary | null>(null)
  const [items, setItems] = useState<HisabItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [staff, setStaff] = useState<StaffOption[]>([])
  const [categories, setCategories] = useState<CategoryOption[]>([])
  const [banner, setBanner] = useState('')
  const [editing, setEditing] = useState<HisabItem | null>(null)
  const [exporting, setExporting] = useState(false)
  const [staffFilter, setStaffFilter] = useState<{ key: string; label: string } | null>(null)
  const [logKey, setLogKey] = useState(0)
  const [requests, setRequests] = useState<HisabRequest[]>([])
  const [historyId, setHistoryId] = useState<string | null>(null)
  const bumpLog = () => setLogKey((k) => k + 1)

  const setDate = (d: string) => {
    setDateState(d)
    setPage(1)
    setStaffFilter(null)
  }
  const shiftDay = (days: number) => {
    const d = new Date(`${date}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + days)
    const next = d.toISOString().slice(0, 10)
    if (next <= todayIST()) setDate(next)
  }
  const selectStaff = (key: string, label: string) => {
    setStaffFilter({ key, label })
    setPage(1)
  }
  const clearStaff = () => {
    setStaffFilter(null)
    setPage(1)
  }
  const staffKey = staffFilter?.key || ''

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    if (!canView && !canAdd) return
    // All active staff (not just a manager's own team). Free text stays allowed in the form.
    fetchApi(`${API}/staff`)
      .then((res: unknown) => {
        const list = ((res as { items?: { id?: string; name?: string }[] } | null)?.items || [])
        setStaff(list.filter((u) => u?.id && u.name).map((u) => ({ id: String(u.id), fullName: String(u.name) })))
      })
      .catch(() => setStaff([]))
    fetchApi(`${API}/categories`)
      .then((res: unknown) => setCategories(((res as { items?: CategoryOption[] } | null)?.items || [])))
      .catch(() => setCategories([]))
  }, [canView, canAdd])

  const load = useCallback(async () => {
    if (!canView) return
    setLoading(true)
    try {
      const qs = new URLSearchParams({ date, page: String(page), pageSize: String(PAGE_SIZE) })
      if (debouncedSearch) qs.set('search', debouncedSearch)
      if (staffKey) qs.set('staff', staffKey)
      const [list, sum, waiting] = await Promise.all([
        fetchApi(`${API}?${qs.toString()}`),
        fetchApi(`${API}/summary?date=${date}`),
        fetchApi(`${API}/requests`),
      ])
      setItems(list?.items || [])
      setTotal(list?.total || 0)
      setSummary(sum || null)
      setRequests(waiting?.items || [])
    } catch (e) {
      console.error('Failed to load hisab:', e)
    } finally {
      setLoading(false)
    }
  }, [canView, date, page, debouncedSearch, staffKey])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  const handleCreate = async (v: HisabFormValues) => {
    setBanner('')
    await fetchApi(API, { method: 'POST', body: JSON.stringify(toPayload(v)) })
    setBanner('Hisab entry saved.')
    bumpLog()
    if (v.entryDate !== date) setDate(v.entryDate)
    else load()
  }

  const handleEdit = async (v: HisabFormValues) => {
    if (!editing) return
    const res = await fetchApi(API, { method: 'PATCH', body: JSON.stringify({ id: editing.id, ...toPayload(v) }) })
    setEditing(null)
    if (res?.pending) alert(res.message)
    bumpLog()
    load()
  }

  const handleDelete = async (item: HisabItem) => {
    const what = `this ${item.entryType === 'EXPENSE' ? 'expense' : 'income'} entry of ${inr(item.amount)}`
    const ok = window.confirm(canApprove ? `Delete ${what}? This cannot be undone.` : `Ask the Manager to delete ${what}?`)
    if (!ok) return
    try {
      const res = await fetchApi(`${API}?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      if (res?.pending) alert(res.message)
      bumpLog()
      load()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to delete entry')
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const all: HisabItem[] = []
      for (let p = 1; p <= 50; p++) {
        const qs = new URLSearchParams({ date, page: String(p), pageSize: '500' })
        if (debouncedSearch) qs.set('search', debouncedSearch)
        if (staffKey) qs.set('staff', staffKey)
        const res = await fetchApi(`${API}?${qs.toString()}`)
        all.push(...(res?.items || []))
        if (p >= (res?.totalPages || 1)) break
      }
      const header = ['Date', 'Type', 'Amount', 'Payment Mode', 'Category', 'Description', 'Staff Name', 'Gadi Number', 'Note', 'Entered By', 'Entered At']
      const lines = [header.map(csvCell).join(',')]
      for (const r of all) {
        lines.push(
          [
            isoToDmy(r.entryDate),
            r.entryType === 'EXPENSE' ? 'Expense' : 'Income',
            r.amount,
            r.paymentMode,
            r.category,
            r.description,
            r.staffName,
            r.gadiNumber,
            r.note,
            r.createdByName,
            fmtDateTime(r.createdAt),
          ]
            .map(csvCell)
            .join(',')
        )
      }
      if (summary) {
        lines.push('')
        lines.push([`Hisab for ${isoToDmy(date)}`].map(csvCell).join(','))
        lines.push(['', 'Cash', 'Online', 'Other', 'Total'].map(csvCell).join(','))
        for (const [label, b] of [
          ['Opening (carried forward)', summary.opening],
          ['Total Income', summary.income],
          ['Total Expense', summary.expense],
          ['Net Balance', summary.closing],
        ] as const) {
          lines.push([label, b.cash, b.online, b.other, b.total].map(csvCell).join(','))
        }
        if (summary.byStaff?.length) {
          lines.push('')
          lines.push(
            ['Staff-wise', 'Income Cash', 'Income Online', 'Income Other', 'Income Total', 'Expense Cash', 'Expense Online', 'Expense Other', 'Expense Total', 'Net']
              .map(csvCell)
              .join(',')
          )
          for (const s of summary.byStaff) {
            lines.push(
              [s.staffName, s.income.cash, s.income.online, s.income.other, s.income.total, s.expense.cash, s.expense.online, s.expense.other, s.expense.total, s.net]
                .map(csvCell)
                .join(',')
            )
          }
        }
      }
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `hisab-${isoToDmy(date).replace(/\//g, '-')}${staffFilter ? `-${staffFilter.label.replace(/[^\w]+/g, '_')}` : ''}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <AdminLayout>
      <div className="max-w-6xl mx-auto space-y-6 pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#002FA7] text-white flex items-center justify-center shadow-sm">
              <Receipt size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Hisab{canView ? <span className="text-slate-500 font-bold text-lg"> for {isoToDmy(date)}</span> : null}
              </h1>
              <p className="text-xs font-medium text-slate-500">
                Daily income &amp; expense — Cash, Online and Other. Opening balance carries over from the previous day.
              </p>
            </div>
          </div>
          {canView ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftDay(-1)}
                aria-label="Previous day"
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="w-40">
                <HisabDateInput
                  value={date}
                  max={todayIST()}
                  onChange={(iso) => iso && iso !== date && setDate(iso)}
                  ariaLabel="Hisab date"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-[#002FA7]"
                />
              </div>
              <button
                type="button"
                onClick={() => shiftDay(1)}
                disabled={date >= todayIST()}
                aria-label="Next day"
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-700 cursor-pointer disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
              {date !== todayIST() && (
                <button
                  type="button"
                  onClick={() => setDate(todayIST())}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Today
                </button>
              )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
              <Lock size={13} /> {canAdd ? 'Add only' : 'No access'}
            </span>
          )}
        </div>

        {canView && <HisabSummaryCards summary={summary} loading={loading && !summary} />}

        {canView && (
          <HisabApprovals items={requests} canApprove={canApprove} onDone={() => { bumpLog(); load() }} />
        )}

        {canView && summary && (
          <HisabStaffTable
            rows={summary.byStaff || []}
            activeKey={staffKey}
            onSelect={selectStaff}
            onClear={clearStaff}
          />
        )}

        {/* Entry form */}
        {canAdd && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Plus size={16} className="text-[#002FA7]" />
              New Hisab Entry
            </h2>
          </div>
          {banner && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl flex items-center gap-2">
              <CheckCircle2 size={15} /> {banner}
            </div>
          )}
          <HisabEntryForm
            key={`create-${date}`}
            initial={emptyHisabForm(date)}
            staff={staff}
            categories={categories}
            submitLabel="Save Entry"
            onSubmit={handleCreate}
            resetOnSuccess
          />
        </div>
        )}

        {!canView ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <Lock size={24} className="mx-auto text-slate-400" />
            <div className="text-sm font-black text-slate-800">Hisab Records Are Private</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {canAdd ? 'You can add entries. ' : ''}Only <strong>Admin</strong>, <strong>Manager</strong> and <strong>Accountant</strong> can see them.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search description, staff, gadi number..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium outline-none focus:border-[#002FA7]"
                />
              </div>
              {staffFilter && (
                <button
                  type="button"
                  onClick={clearStaff}
                  title="Show all staff"
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-blue-50 border border-blue-200 text-[#002FA7] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Staff: {staffFilter.label} <X size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={exportCsv}
                disabled={exporting || total === 0}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download size={14} /> {exporting ? 'Exporting...' : 'Export CSV'}
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase">
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Mode</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4">Staff</th>
                      <th className="py-3 px-4">Entered By</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {loading && items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400 font-bold">Loading entries...</td>
                      </tr>
                    ) : items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400 font-bold">No entries for this date.</td>
                      </tr>
                    ) : (
                      items.map((item) => {
                        const isExp = item.entryType === 'EXPENSE'
                        const waiting = requests.find((r) => r.entryId === item.id)
                        return (
                          <tr key={item.id} className="hover:bg-slate-50">
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold ${
                                  isExp ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
                                }`}
                              >
                                {isExp ? 'Expense' : 'Income'}
                              </span>
                            </td>
                            <td className={`py-3 px-4 font-black ${isExp ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {isExp ? '−' : '+'}
                              {inr(item.amount)}
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded-md font-bold bg-blue-50 text-[#002FA7]">{item.paymentMode}</span>
                            </td>
                            <td className="py-3 px-4">
                              {item.category && (
                                <span className="inline-block mb-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700">{item.category}</span>
                              )}
                              {waiting && (
                                <div className="text-[11px] font-bold text-amber-800">{waiting.action === 'delete' ? 'Delete' : 'Edit'} waiting for approval</div>
                              )}
                              <div className="font-bold text-slate-800">{item.description || item.note || (item.category ? '' : '—')}</div>
                              {(item.gadiNumber || (item.description && item.note)) && (
                                <div className="text-[11px] text-slate-500">
                                  {[item.gadiNumber, item.description ? item.note : ''].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-700 font-semibold">{item.staffName || '—'}</td>
                            <td className="py-3 px-4 text-slate-600">
                              <div className="font-semibold">{item.createdByName || 'Staff'}</div>
                              <div className="text-[10px] text-slate-400">{fmtDateTime(item.createdAt)}</div>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {canEdit && <button
                                type="button"
                                onClick={() => setEditing(item)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 size={12} /> Edit
                              </button>}
                              <button
                                type="button"
                                onClick={() => setHistoryId(item.id)}
                                title="History"
                                className="ml-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <History size={12} /> History
                              </button>
                              {canEdit && <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                aria-label="Delete entry"
                                className="ml-1.5 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg font-bold inline-flex items-center cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs font-bold text-slate-600">
                  <span>
                    Page {page} of {totalPages} · {total} entries
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="p-1.5 rounded-lg bg-slate-100 disabled:opacity-40 cursor-pointer"
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="p-1.5 rounded-lg bg-slate-100 disabled:opacity-40 cursor-pointer"
                      aria-label="Next page"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <HisabChangeLog date={date} refreshKey={logKey} />
          </div>
        )}

        {historyId && (
          <HisabEntryHistoryDialog entryId={historyId} refreshKey={logKey} onClose={() => setHistoryId(null)} />
        )}

        {editing && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-sm font-black text-slate-900">Edit Hisab Entry</h3>
                <button type="button" onClick={() => setEditing(null)} className="cursor-pointer" aria-label="Close">
                  <X size={18} className="text-slate-400" />
                </button>
              </div>
              <HisabEntryForm
                key={editing.id}
                initial={{
                  entryDate: editing.entryDate,
                  entryType: editing.entryType,
                  amount: String(editing.amount),
                  category: editing.category || '',
                  description: editing.description,
                  staffName: editing.staffName,
                  staffUserId: editing.staffUserId,
                  paymentMode: editing.paymentMode,
                }}
                staff={staff}
                categories={categories}
                submitLabel={canApprove ? 'Save Changes' : 'Send for Approval'}
                onSubmit={handleEdit}
                onCancel={() => setEditing(null)}
              />
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
