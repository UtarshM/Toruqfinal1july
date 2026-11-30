"use client"

import React, { useState, useEffect, useCallback } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { useAuth } from '@/context/AuthContext'
import { fetchApi } from '@/lib/api'
import { Receipt, Lock, Plus, Edit3, CheckCircle2, Search, X } from 'lucide-react'

interface DailyAccountItem {
  id: string
  gadiNumber: string
  note: string
  description: string
  amount: number
  paymentMode: 'Online' | 'Cash' | 'Check'
  createdByName: string
  createdAt: string
}

export default function DailyAccountsPage() {
  const { user } = useAuth()
  const roleUpper = (user?.role?.name || (typeof user?.role === 'string' ? user.role : '') || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    user?.email?.toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isAccountant =
    roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE')
  const canViewAndEdit = isSuperAdmin || isManager || isAccountant

  // Form state (available to all staff)
  const [gadiNumber, setGadiNumber] = useState('')
  const [note, setNote] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMode, setPaymentMode] = useState<'Online' | 'Cash' | 'Check'>('Online')
  const [submitting, setSubmitting] = useState(false)
  const [submitBanner, setSubmitBanner] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  // Ledger state (ONLY Super Admin, Manager, Accountant)
  const [items, setItems] = useState<DailyAccountItem[]>([])
  const [totals, setTotals] = useState({ total: 0, online: 0, cash: 0, check: 0 })
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'ALL' | 'Online' | 'Cash' | 'Check'>('ALL')

  // Edit Modal
  const [editingItem, setEditingItem] = useState<DailyAccountItem | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const loadLedger = useCallback(async () => {
    if (!canViewAndEdit) return
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (filterMode !== 'ALL') qs.set('mode', filterMode)
      if (search.trim()) qs.set('search', search.trim())
      const res = await fetchApi(`/api/v1/finance/daily-accounts?${qs.toString()}`)
      setItems(res?.items || [])
      setTotals(res?.totals || { total: 0, online: 0, cash: 0, check: 0 })
    } catch (e: any) {
      console.error('Failed to load daily accounts:', e)
    } finally {
      setLoading(false)
    }
  }, [canViewAndEdit, filterMode, search])

  useEffect(() => {
    loadLedger()
  }, [loadLedger])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    setSubmitBanner('')
    if (!gadiNumber.trim() || !amount.trim() || Number(amount) <= 0) {
      setErrorMsg('Please enter valid Gadi Number and Amount.')
      return
    }
    setSubmitting(true)
    try {
      await fetchApi('/api/v1/finance/daily-accounts', {
        method: 'POST',
        body: JSON.stringify({
          gadiNumber: gadiNumber.trim().toUpperCase(),
          note: note.trim(),
          description: description.trim(),
          amount: Number(amount),
          paymentMode,
        }),
      })
      setGadiNumber('')
      setNote('')
      setDescription('')
      setAmount('')
      setPaymentMode('Online')
      setSubmitBanner('Daily account entry submitted securely.')
      if (canViewAndEdit) loadLedger()
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit entry.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveEdit = async () => {
    if (!editingItem) return
    setSavingEdit(true)
    try {
      await fetchApi('/api/v1/finance/daily-accounts', {
        method: 'PATCH',
        body: JSON.stringify(editingItem),
      })
      setEditingItem(null)
      loadLedger()
    } catch (err: any) {
      alert(err?.message || 'Failed to update entry')
    } finally {
      setSavingEdit(false)
    }
  }

  return (
    <AdminLayout>
      <div className="max-w-6xl mx-auto space-y-6 pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
              <Receipt size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">Daily Accounts</h1>
              <p className="text-xs font-medium text-slate-500">
                Submit Gadi payment entries (Online / Cash / Check). Viewing &amp; editing restricted to Super Admin, Manager &amp; Accountant.
              </p>
            </div>
          </div>
          {!canViewAndEdit && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
              <Lock size={13} /> Submit-Only Access
            </span>
          )}
        </div>

        {/* Add Daily Account Entry Form (Available to all staff) */}
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Plus size={16} className="text-blue-700" />
              New Daily Account Entry
            </h2>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl">
              {errorMsg}
            </div>
          )}
          {submitBanner && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl flex items-center gap-2">
              <CheckCircle2 size={15} /> {submitBanner}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Gadi Number *</label>
              <input
                type="text"
                value={gadiNumber}
                onChange={(e) => setGadiNumber(e.target.value.toUpperCase())}
                placeholder="e.g. GJ03AB1234"
                required
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Amount (₹) *</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 15000"
                required
                min="1"
                step="0.01"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Payment Mode *</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as any)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
              >
                <option value="Online">Online</option>
                <option value="Cash">Cash</option>
                <option value="Check">Check</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Short note / reference..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Full payment description..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Daily Account Entry'}
            </button>
          </div>
        </form>

        {/* Strict Privacy Notice for General Staff */}
        {!canViewAndEdit ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <Lock size={24} className="mx-auto text-slate-400" />
            <div className="text-sm font-black text-slate-800">Daily Account Records Are Private</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Only <strong>Super Admin</strong>, <strong>Manager</strong>, and <strong>Accountant</strong> can view, check, or edit submitted Daily Account entries.
            </p>
          </div>
        ) : (
          /* Ledger View (Super Admin, Manager, Accountant ONLY) */
          <div className="space-y-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-slate-500 uppercase">Total</div>
                <div className="text-xl font-black text-slate-900 mt-1">₹{totals.total.toLocaleString()}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-blue-600 uppercase">Online</div>
                <div className="text-xl font-black text-blue-700 mt-1">₹{totals.online.toLocaleString()}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-emerald-600 uppercase">Cash</div>
                <div className="text-xl font-black text-emerald-700 mt-1">₹{totals.cash.toLocaleString()}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-amber-600 uppercase">Check</div>
                <div className="text-xl font-black text-amber-700 mt-1">₹{totals.check.toLocaleString()}</div>
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Gadi number, note, description, or staff..."
                  className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium outline-none focus:border-blue-600"
                />
              </div>
              {(['ALL', 'Online', 'Cash', 'Check'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer border ${
                    filterMode === m
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Table */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase">
                      <th className="py-3 px-4">Gadi Number</th>
                      <th className="py-3 px-4">Mode</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Note &amp; Description</th>
                      <th className="py-3 px-4">Submitted By</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 font-bold">
                          Loading entries...
                        </td>
                      </tr>
                    ) : items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 font-bold">
                          No Daily Account entries found.
                        </td>
                      </tr>
                    ) : (
                      items.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-black text-slate-900">{item.gadiNumber}</td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-md font-bold bg-blue-50 text-blue-700">
                              {item.paymentMode}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-black text-emerald-700">
                            ₹{Number(item.amount).toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-800">{item.note || '—'}</div>
                            {item.description && (
                              <div className="text-[11px] text-slate-500">{item.description}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            <div className="font-semibold">{item.createdByName || 'Staff'}</div>
                            <div className="text-[10px] text-slate-400">
                              {new Date(item.createdAt).toLocaleString('en-IN')}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setEditingItem({ ...item })}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 size={12} /> Edit
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editingItem && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-sm font-black text-slate-900">Edit Daily Account Entry</h3>
                <button type="button" onClick={() => setEditingItem(null)} className="cursor-pointer">
                  <X size={18} className="text-slate-400" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Gadi Number</label>
                  <input
                    type="text"
                    value={editingItem.gadiNumber}
                    onChange={(e) => setEditingItem({ ...editingItem, gadiNumber: e.target.value.toUpperCase() })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    value={editingItem.amount}
                    onChange={(e) => setEditingItem({ ...editingItem, amount: Number(e.target.value) })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Payment Mode</label>
                  <select
                    value={editingItem.paymentMode}
                    onChange={(e) => setEditingItem({ ...editingItem, paymentMode: e.target.value as any })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold"
                  >
                    <option value="Online">Online</option>
                    <option value="Cash">Cash</option>
                    <option value="Check">Check</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Note</label>
                  <input
                    type="text"
                    value={editingItem.note}
                    onChange={(e) => setEditingItem({ ...editingItem, note: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">Description</label>
                  <input
                    type="text"
                    value={editingItem.description}
                    onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={savingEdit}
                  className="px-4 py-2 bg-blue-700 text-white rounded-xl text-xs font-black cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
