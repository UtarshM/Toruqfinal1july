'use client'
import React, { useEffect, useState } from 'react'
import { X, ShieldCheck, Lock } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { formatDateDMY } from '@/lib/date-format'

interface Right { key: string; group: string; label: string; hint: string; fromRole: boolean; given: boolean; canChange: boolean }
interface LogRow { at: string; by: string; right: string; action: 'GIVE' | 'TAKE' }
interface AccessData { user: { id: string; fullName: string; role: string }; note: string; rights: Right[]; log: LogRow[] }

/** Admin and Manager give or take back extra access for one staff member; the role stays the same. */
export default function ExtraAccessModal({ userId, onClose }: { userId: string; onClose: (changed: boolean) => void }) {
  const apiFetch = useApi()
  const [data, setData] = useState<AccessData | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    apiFetch(`/api/v1/users/${userId}/access`).then(async (res) => {
      const j = await res.json().catch(() => ({}))
      if (!alive) return
      if (!res.ok) { setError(j.error || 'Could not load access.'); return }
      setData(j)
      setPicked(new Set(j.rights.filter((r: Right) => r.given).map((r: Right) => r.key)))
    })
    return () => { alive = false }
  }, [apiFetch, userId])

  const save = async () => {
    setSaving(true)
    setError('')
    const res = await apiFetch(`/api/v1/users/${userId}/access`, { method: 'PUT', body: JSON.stringify({ keys: [...picked] }) })
    const j = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(j.error || 'Could not save.'); return }
    onClose(true)
  }

  const groups = data ? [...new Set(data.rights.map((r) => r.group))] : []

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Extra access">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-blue-600" />
            <div>
              <h3 className="font-bold text-gray-900 text-sm">Extra access{data ? `: ${data.user.fullName}` : ''}</h3>
              {data && <p className="text-xs text-gray-500">Role stays <strong>{data.user.role}</strong>. Tick what this person may also do.</p>}
            </div>
          </div>
          <button type="button" onClick={() => onClose(false)} className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg" aria-label="Close"><X size={16} /></button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {!data && !error && <p className="text-xs text-gray-500">Loading…</p>}
          {data?.note && <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{data.note}</p>}
          {groups.map((g) => (
            <div key={g}>
              <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-2">{g}</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {data!.rights.filter((r) => r.group === g).map((r) => {
                  const on = r.fromRole || picked.has(r.key)
                  return (
                    <label key={r.key} className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs ${r.canChange ? 'cursor-pointer border-gray-200 hover:border-blue-300' : 'border-gray-100 bg-gray-50'}`}>
                      <input
                        type="checkbox"
                        className="mt-0.5 w-4 h-4"
                        checked={on}
                        disabled={!r.canChange}
                        onChange={(e) => setPicked((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(r.key); else next.delete(r.key)
                          return next
                        })}
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-bold text-gray-800">
                          {r.label}
                          {r.fromRole && <span className="text-[10px] font-semibold text-gray-500 bg-gray-200 rounded px-1.5">from role</span>}
                          {!r.fromRole && !r.canChange && <Lock size={11} className="text-gray-400" aria-label="You can't change this" />}
                        </span>
                        <span className="block text-gray-500 mt-0.5">{r.hint}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          ))}

          {data && data.log.length > 0 && (
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-gray-400 mb-2">Changes</p>
              <ul className="text-xs text-gray-600 space-y-1">
                {data.log.map((l, i) => (
                  <li key={i}>{formatDateDMY(l.at)}: {l.by} {l.action === 'GIVE' ? 'gave' : 'took back'} <strong>{l.right}</strong></li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-gray-100">
          {error && <p className="text-xs font-semibold text-rose-600 mb-2">{error}</p>}
          <div className="flex gap-3">
            <button type="button" onClick={() => onClose(false)} className="flex-1 py-2.5 font-bold text-xs text-gray-500 hover:bg-gray-100 rounded-xl">Cancel</button>
            <button type="button" onClick={save} disabled={saving || !data || !!data.note} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs">
              {saving ? 'Saving…' : 'Save access'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
