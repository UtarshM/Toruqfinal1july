"use client"

import React, { useCallback, useEffect, useState } from 'react'
import AdminLayout from '@/components/layout/AdminLayout'
import { useAuth } from '@/context/AuthContext'
import { fetchApi } from '@/lib/api'
import { Tags, Lock, Plus, Edit3, Check, X, RotateCcw, Trash2 } from 'lucide-react'
import { formatDateDMY } from '@/lib/date-format'

interface Category { id: string; name: string; type: 'INCOME' | 'EXPENSE' | 'BOTH'; active: boolean; createdByName: string; createdAt: string }

const API = '/api/v1/finance/daily-accounts/categories'
const TYPE_LABEL = { INCOME: 'Income', EXPENSE: 'Expense', BOTH: 'Both' } as const
const TYPE_CLS = {
  INCOME: 'bg-emerald-50 text-emerald-700',
  EXPENSE: 'bg-rose-50 text-rose-700',
  BOTH: 'bg-blue-50 text-[#002FA7]',
} as const
const inputCls = 'bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#002FA7]'

function TypePicker({ value, onChange }: { value: Category['type']; onChange: (t: Category['type']) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Category type">
      {(['INCOME', 'EXPENSE', 'BOTH'] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={value === t}
          onClick={() => onChange(t)}
          className={`px-3 py-2 rounded-xl text-xs font-black border cursor-pointer ${
            value === t ? 'bg-[#002FA7] border-[#002FA7] text-white' : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          {TYPE_LABEL[t]}
        </button>
      ))}
    </div>
  )
}

/** Admin and Manager make the categories the Accountant picks from when adding Hisab. */
export default function HisabCategoriesPage() {
  const { user, permissions } = useAuth()
  const role = String(user?.role?.name || (typeof user?.role === 'string' ? user.role : '')).toUpperCase()
  const canManage =
    role.includes('SUPER') || role === 'ADMIN' || (role.includes('MANAGER') && !role.includes('HR')) ||
    permissions.includes('*') || permissions.includes('hisab.categories')

  const [items, setItems] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [type, setType] = useState<Category['type']>('EXPENSE')
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editType, setEditType] = useState<Category['type']>('BOTH')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = (await fetchApi(`${API}?all=1`)) as { items?: Category[] }
      setItems(res?.items || [])
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not load categories.' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (canManage) load()
    else setLoading(false)
  }, [canManage, load])

  const send = async (method: 'POST' | 'PATCH', body: object, okText: string) => {
    setBusy(true)
    setMsg(null)
    try {
      const res = (await fetchApi(API, { method, body: JSON.stringify(body) })) as { items?: Category[] }
      if (res?.items) setItems(res.items)
      setMsg({ ok: true, text: okText })
      return true
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' })
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setMsg({ ok: false, text: 'Enter a category name.' })
    if (await send('POST', { name, type }, `Category "${name.trim()}" added.`)) setName('')
  }

  const saveEdit = async () => {
    if (!editId) return
    if (await send('PATCH', { id: editId, name: editName, type: editType }, 'Category saved.')) setEditId(null)
  }

  if (!canManage) {
    return (
      <AdminLayout>
        <div className="max-w-lg mx-auto mt-20 text-center space-y-3">
          <Lock className="mx-auto text-slate-400" size={32} />
          <h1 className="text-lg font-black text-slate-900">Hisab Categories</h1>
          <p className="text-sm text-slate-500">Only Admin and Manager can make Hisab categories.</p>
        </div>
      </AdminLayout>
    )
  }

  const active = items.filter((c) => c.active)
  const removed = items.filter((c) => !c.active)

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center">
            <Tags size={20} className="text-[#002FA7]" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Hisab Categories</h1>
            <p className="text-xs text-slate-500">These show in a drop-down when anyone adds a Hisab entry.</p>
          </div>
        </div>

        {msg && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs font-bold border ${
              msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={add} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Plus size={16} className="text-[#002FA7]" /> New category
          </h2>
          <div className="grid sm:grid-cols-[1fr_auto_auto] gap-3 items-end">
            <div>
              <label htmlFor="cat-name" className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Name *</label>
              <input
                id="cat-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                placeholder="e.g. Petrol, Office rent, Policy commission"
                className={`${inputCls} w-full`}
              />
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-600 uppercase block mb-1">Used for</span>
              <TypePicker value={type} onChange={setType} />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 bg-[#002FA7] hover:bg-blue-800 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-60"
            >
              Add
            </button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 text-sm font-black text-slate-900">
            Categories ({active.length})
          </div>
          {loading ? (
            <p className="p-5 text-xs text-slate-500">Loading…</p>
          ) : active.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No categories yet. Add the first one above.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {active.map((c) => (
                <li key={c.id} className="px-5 py-3 flex flex-wrap items-center gap-3">
                  {editId === c.id ? (
                    <>
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        maxLength={60}
                        aria-label="Category name"
                        className={`${inputCls} flex-1 min-w-[180px]`}
                      />
                      <TypePicker value={editType} onChange={setEditType} />
                      <button type="button" onClick={saveEdit} disabled={busy} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer" aria-label="Save">
                        <Check size={16} />
                      </button>
                      <button type="button" onClick={() => setEditId(null)} className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg cursor-pointer" aria-label="Cancel">
                        <X size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 min-w-[180px] font-bold text-slate-800 text-sm">{c.name}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${TYPE_CLS[c.type]}`}>{TYPE_LABEL[c.type]}</span>
                      <span className="text-[11px] text-slate-400 hidden sm:inline">
                        {c.createdByName} · {formatDateDMY(c.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setEditId(c.id); setEditName(c.name); setEditType(c.type) }}
                        className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                        aria-label={`Edit ${c.name}`}
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => send('PATCH', { id: c.id, active: false }, `"${c.name}" removed. Old entries keep it.`)}
                        disabled={busy}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        aria-label={`Remove ${c.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {removed.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 text-sm font-black text-slate-500">Removed ({removed.length})</div>
            <ul className="divide-y divide-slate-100">
              {removed.map((c) => (
                <li key={c.id} className="px-5 py-3 flex items-center gap-3">
                  <span className="flex-1 text-sm text-slate-500 line-through">{c.name}</span>
                  <button
                    type="button"
                    onClick={() => send('PATCH', { id: c.id, active: true }, `"${c.name}" is back.`)}
                    disabled={busy}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#002FA7] hover:bg-blue-50 rounded-lg cursor-pointer"
                  >
                    <RotateCcw size={13} /> Bring back
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
