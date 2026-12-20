'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, Modal, Field,
  inputCls, btnPrimary, btnGhost, btnReject, errMsg,
} from './hrUi'
import { downloadCsv, addDays, ymd } from './csv'

type Shift = {
  id: string
  name: string
  startTime: string
  endTime: string
  isOpenShift: boolean
  graceMinutes: number
  breakMinutes: number
  workDays: number[]
  isDefault: boolean
  assigned: number
}
type Slot = { shiftId: string | null; isOff: boolean }
type Cell = Slot & { source: 'roster' | 'weekly' | 'default' }
type RosterRow = {
  userId: string
  fullName: string
  role: string
  defaultShiftId: string | null
  weekly: Record<string, Slot>
  cells: Record<string, Cell>
}
type RosterData = { dates: string[]; shifts: Pick<Shift, 'id' | 'name' | 'startTime' | 'endTime'>[]; rows: RosterRow[] }

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const OFF = 'off'
const AUTO = 'default'

const slotValue = (s: Slot | undefined) => (!s ? AUTO : s.isOff ? OFF : s.shiftId || AUTO)
const dowOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}
const mondayOf = (date: string) => addDays(date, -((dowOf(date) + 6) % 7))

const emptyShift = {
  id: '',
  name: '',
  startTime: '09:00',
  endTime: '18:00',
  graceMinutes: '10',
  breakMinutes: '60',
  workDays: [1, 2, 3, 4, 5, 6] as number[],
  isOpenShift: false,
  isDefault: false,
}
type ShiftForm = typeof emptyShift

// ---------------------------------------------------------------- Shifts

function ShiftsPanel({ shifts, loading, loadError, reload }: { shifts: Shift[]; loading: boolean; loadError: string; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<ShiftForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const open = (s?: Shift) =>
    setEditing(
      s
        ? {
            id: s.id,
            name: s.name,
            startTime: s.startTime,
            endTime: s.endTime,
            graceMinutes: String(s.graceMinutes ?? 0),
            breakMinutes: String(s.breakMinutes ?? 0),
            workDays: [...(s.workDays || [])],
            isOpenShift: s.isOpenShift,
            isDefault: s.isDefault,
          }
        : { ...emptyShift, workDays: [...emptyShift.workDays] }
    )

  const save = async () => {
    if (!editing) return
    if (!editing.name.trim()) return setError('Shift name is required')
    if (!editing.workDays.length) return setError('Pick at least one working day')
    setSaving(true)
    setError('')
    try {
      await fetchApi('/api/v1/hr/shifts', {
        method: 'POST',
        body: JSON.stringify({
          ...(editing.id ? { id: editing.id } : {}),
          name: editing.name.trim(),
          startTime: editing.startTime,
          endTime: editing.endTime,
          isOpenShift: editing.isOpenShift,
          graceMinutes: Math.max(0, Number(editing.graceMinutes) || 0),
          breakMinutes: Math.max(0, Number(editing.breakMinutes) || 0),
          workDays: [...editing.workDays].sort(),
          isDefault: editing.isDefault,
        }),
      })
      setEditing(null)
      await reload()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (s: Shift) => {
    if (!window.confirm(`Delete shift "${s.name}"? This cannot be undone.`)) return
    setBusyId(s.id)
    setError('')
    try {
      await fetchApi(`/api/v1/hr/shifts?id=${encodeURIComponent(s.id)}`, { method: 'DELETE' })
      await reload()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusyId(null)
    }
  }

  const toggleDay = (d: number) =>
    setEditing((f) => (f ? { ...f, workDays: f.workDays.includes(d) ? f.workDays.filter((x) => x !== d) : [...f.workDays, d] } : f))

  return (
    <Panel>
      <PanelHeader>
        <div>
          <h2 className="text-lg font-black text-gray-900">Shifts</h2>
          <p className="text-xs text-gray-500">Timings, grace, breaks and working days used by attendance and payroll.</p>
        </div>
        <button className={btnPrimary} onClick={() => open()}>+ New shift</button>
      </PanelHeader>
      <ErrorBanner message={error && !editing ? error : ''} onClose={() => setError('')} />
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100">
              <Th>Shift</Th>
              <Th>Timing</Th>
              <Th>Grace / Break</Th>
              <Th>Working days</Th>
              <Th>Assigned</Th>
              <Th right>Actions</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <StateRow colSpan={6} kind="loading" text="Loading shifts..." />
            ) : loadError ? (
              <StateRow colSpan={6} kind="error" text={loadError} />
            ) : shifts.length === 0 ? (
              <StateRow colSpan={6} kind="empty" text="No shifts yet. Create your first shift." />
            ) : (
              shifts.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50/50">
                  <td className="px-6 py-3">
                    <div className="text-sm font-bold text-gray-900">{s.name}</div>
                    <div className="flex gap-1 mt-1">
                      {s.isDefault && <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-blue-50 text-blue-700 border border-blue-200">Default</span>}
                      {s.isOpenShift && <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-purple-50 text-purple-700 border border-purple-200">Open shift</span>}
                    </div>
                  </td>
                  <td className="px-6 py-3 text-xs font-semibold text-gray-700">{s.isOpenShift ? 'Flexible' : `${s.startTime} – ${s.endTime}`}</td>
                  <td className="px-6 py-3 text-xs text-gray-600">{s.graceMinutes}m / {s.breakMinutes}m</td>
                  <td className="px-6 py-3">
                    <div className="flex gap-1">
                      {DOW.map((d, i) => (
                        <span key={d} className={`w-7 text-center py-0.5 rounded text-[10px] font-bold ${s.workDays?.includes(i) ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50 text-gray-300'}`}>
                          {d.slice(0, 2)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-6 py-3 text-xs font-bold text-gray-700">{s.assigned ?? 0}</td>
                  <td className="px-6 py-3 text-right space-x-2 whitespace-nowrap">
                    <button className={btnGhost} onClick={() => open(s)}>Edit</button>
                    <button className={btnReject} disabled={busyId === s.id} onClick={() => remove(s)}>
                      {busyId === s.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal title={editing.id ? 'Edit shift' : 'New shift'} onClose={() => !saving && setEditing(null)}>
          {error && <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">{error}</div>}
          <Field label="Name">
            <input className={`${inputCls} w-full`} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. General" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start">
              <input type="time" className={`${inputCls} w-full`} value={editing.startTime} onChange={(e) => setEditing({ ...editing, startTime: e.target.value })} />
            </Field>
            <Field label="End">
              <input type="time" className={`${inputCls} w-full`} value={editing.endTime} onChange={(e) => setEditing({ ...editing, endTime: e.target.value })} />
            </Field>
            <Field label="Grace (minutes)">
              <input type="number" min={0} className={`${inputCls} w-full`} value={editing.graceMinutes} onChange={(e) => setEditing({ ...editing, graceMinutes: e.target.value })} />
            </Field>
            <Field label="Break (minutes)">
              <input type="number" min={0} className={`${inputCls} w-full`} value={editing.breakMinutes} onChange={(e) => setEditing({ ...editing, breakMinutes: e.target.value })} />
            </Field>
          </div>
          <Field label="Working days">
            <div className="flex flex-wrap gap-1.5">
              {DOW.map((d, i) => (
                <label key={d} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${editing.workDays.includes(i) ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-gray-600 border-gray-200'}`}>
                  <input type="checkbox" className="sr-only" checked={editing.workDays.includes(i)} onChange={() => toggleDay(i)} />
                  {d}
                </label>
              ))}
            </div>
          </Field>
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <input type="checkbox" checked={editing.isOpenShift} onChange={(e) => setEditing({ ...editing, isOpenShift: e.target.checked })} />
              Open shift (no fixed timing, hours-based)
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <input type="checkbox" checked={editing.isDefault} onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })} />
              Default shift for employees without one
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
            <button className={btnPrimary} onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save shift'}</button>
          </div>
        </Modal>
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------- Roster grid

function RosterGrid({ shiftsVersion }: { shiftsVersion: number }) {
  const [from, setFrom] = useState(() => mondayOf(ymd(new Date())))
  const [data, setData] = useState<RosterData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<'dates' | 'weekly'>('dates')
  const [search, setSearch] = useState('')
  const [cellEdits, setCellEdits] = useState<Record<string, string>>({})
  const [weeklyEdits, setWeeklyEdits] = useState<Record<string, string>>({})
  const [defaultEdits, setDefaultEdits] = useState<Record<string, string>>({})

  const dirtyCount = Object.keys(cellEdits).length + Object.keys(weeklyEdits).length + Object.keys(defaultEdits).length

  const load = useCallback(
    () =>
      fetchApi(`/api/v1/hr/roster?from=${from}&days=7`)
        .then((res: RosterData) => {
          setData({ dates: res?.dates || [], shifts: res?.shifts || [], rows: res?.rows || [] })
          setLoadError('')
        })
        .catch((e) => {
          setLoadError(errMsg(e))
          setData(null)
        })
        .finally(() => setLoading(false)),
    [from]
  )

  useEffect(() => {
    load()
  }, [load, shiftsVersion])

  const discardOk = () => dirtyCount === 0 || window.confirm('Discard unsaved roster changes?')

  const shiftWeek = (n: number) => {
    if (!discardOk()) return
    setCellEdits({})
    setWeeklyEdits({})
    setDefaultEdits({})
    setLoading(true)
    setFrom((f) => addDays(f, n * 7))
  }

  const shiftName = useMemo(() => {
    const m = new Map<string, string>()
    data?.shifts.forEach((s) => m.set(s.id, s.name))
    return m
  }, [data])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const all = data?.rows || []
    return q ? all.filter((r) => `${r.fullName} ${r.role}`.toLowerCase().includes(q)) : all
  }, [data, search])

  const describe = (s: Slot | undefined) => (!s ? '—' : s.isOff ? 'Week off' : s.shiftId ? shiftName.get(s.shiftId) || 'Shift' : '—')

  const cellVal = (r: RosterRow, date: string) => {
    const k = `${r.userId}|${date}`
    if (k in cellEdits) return cellEdits[k]
    const c = r.cells[date]
    return c?.source === 'roster' ? slotValue(c) : AUTO
  }
  const weeklyVal = (r: RosterRow, dow: number) => {
    const k = `${r.userId}|${dow}`
    return k in weeklyEdits ? weeklyEdits[k] : slotValue(r.weekly?.[dow])
  }
  const defaultVal = (r: RosterRow) => (r.userId in defaultEdits ? defaultEdits[r.userId] : r.defaultShiftId || '')

  const setEdit = (
    setter: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    key: string,
    value: string,
    original: string
  ) =>
    setter((prev) => {
      const next = { ...prev }
      if (value === original) delete next[key]
      else next[key] = value
      return next
    })

  const save = async () => {
    if (!data || dirtyCount === 0) return
    const byId = new Map(data.rows.map((r) => [r.userId, r]))
    const roster: { userId: string; date: string; shiftId: string | null; isOff: boolean }[] = []
    const clear: { userId: string; date: string }[] = []
    Object.entries(cellEdits).forEach(([k, v]) => {
      const [userId, date] = k.split('|')
      if (v === AUTO) {
        if (byId.get(userId)?.cells[date]?.source === 'roster') clear.push({ userId, date })
      } else roster.push({ userId, date, shiftId: v === OFF ? null : v, isOff: v === OFF })
    })
    const weekly = Object.entries(weeklyEdits).map(([k, v]) => {
      const [userId, dow] = k.split('|')
      return { userId, dow: Number(dow), shiftId: v === OFF || v === AUTO ? null : v, isOff: v === OFF }
    })
    const defaultShift = Object.entries(defaultEdits)
      .filter(([, v]) => v)
      .map(([userId, shiftId]) => ({ userId, shiftId }))
    if (!roster.length && !clear.length && !weekly.length && !defaultShift.length) {
      setCellEdits({})
      setWeeklyEdits({})
      setDefaultEdits({})
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const res = await fetchApi('/api/v1/hr/roster', { method: 'PUT', body: JSON.stringify({ roster, weekly, clear, defaultShift }) })
      setCellEdits({})
      setWeeklyEdits({})
      setDefaultEdits({})
      setNotice(`Saved ${res?.saved ?? dirtyCount} change(s).`)
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const exportCsv = () => {
    if (!data) return
    if (mode === 'weekly') {
      downloadCsv(
        `roster-weekly-pattern.csv`,
        ['Employee', 'Role', 'Default shift', ...DOW],
        rows.map((r) => [
          r.fullName,
          r.role,
          shiftName.get(defaultVal(r)) || '',
          ...DOW.map((_, i) => {
            const v = weeklyVal(r, i)
            return v === OFF ? 'Week off' : v === AUTO ? 'Default' : shiftName.get(v) || ''
          }),
        ])
      )
      return
    }
    downloadCsv(
      `roster-${data.dates[0] || from}.csv`,
      ['Employee', 'Role', 'Default shift', ...data.dates],
      rows.map((r) => [
        r.fullName,
        r.role,
        shiftName.get(defaultVal(r)) || '',
        ...data.dates.map((d) => {
          const v = cellVal(r, d)
          if (v === OFF) return 'Week off'
          if (v === AUTO) return describe(r.cells[d])
          return shiftName.get(v) || ''
        }),
      ])
    )
  }

  const selCls = 'w-full min-w-[110px] px-2 py-1.5 rounded-lg text-[11px] font-semibold border focus:outline-none focus:ring-2 focus:ring-blue-500/20'
  const shiftOptions = (data?.shifts || []).map((s) => (
    <option key={s.id} value={s.id}>
      {s.name} ({s.startTime}–{s.endTime})
    </option>
  ))
  const columns = mode === 'weekly' ? DOW.map((d, i) => ({ key: String(i), label: d, sub: '' })) : (data?.dates || []).map((d) => ({ key: d, label: DOW[dowOf(d)], sub: d.slice(8) + '/' + d.slice(5, 7) }))

  return (
    <Panel>
      <PanelHeader>
        <div>
          <h2 className="text-lg font-black text-gray-900">Roster</h2>
          <p className="text-xs text-gray-500">
            Plan shifts per day, or set a repeating weekly pattern. Highlighted cells are planned overrides.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-gray-200 overflow-hidden">
            {(['dates', 'weekly'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-[11px] font-bold cursor-pointer ${mode === m ? 'bg-slate-900 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}
              >
                {m === 'dates' ? 'Dates' : 'Weekly pattern'}
              </button>
            ))}
          </div>
          {mode === 'dates' && (
            <div className="flex items-center gap-1">
              <button className={btnGhost} onClick={() => shiftWeek(-1)} aria-label="Previous week">‹ Prev</button>
              <span className="text-[11px] font-bold text-gray-600 px-2 whitespace-nowrap">
                {String(data?.dates?.[0] || from).split('-').reverse().join('/')} → {String(data?.dates?.[data.dates.length - 1] || addDays(from, 6)).split('-').reverse().join('/')}
              </span>
              <button className={btnGhost} onClick={() => shiftWeek(1)} aria-label="Next week">Next ›</button>
            </div>
          )}
          <input className={inputCls} placeholder="Search employee" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className={btnGhost} onClick={exportCsv} disabled={!data || rows.length === 0}>Export CSV</button>
          <button className={btnPrimary} onClick={save} disabled={saving || dirtyCount === 0}>
            {saving ? 'Saving...' : `Save changes${dirtyCount ? ` (${dirtyCount})` : ''}`}
          </button>
        </div>
      </PanelHeader>
      <ErrorBanner message={error} onClose={() => setError('')} />
      {notice && (
        <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-bold flex justify-between">
          <span>{notice}</span>
          <button className="cursor-pointer" onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}
      <div className="overflow-auto max-h-[70vh]">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-20 bg-gray-50">
            <tr className="border-b border-gray-100">
              <th className="sticky left-0 z-30 bg-gray-50 px-4 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider min-w-[200px]">Employee</th>
              <th className="px-3 py-3 text-xs font-bold text-gray-400 uppercase tracking-wider">Default shift</th>
              {columns.map((c) => (
                <th key={c.key} className="px-2 py-3 text-center text-xs font-bold text-gray-400 uppercase tracking-wider">
                  <div>{c.label}</div>
                  {c.sub && <div className="text-[10px] text-gray-500 normal-case">{c.sub}</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <StateRow colSpan={columns.length + 2 || 9} kind="loading" text="Loading roster..." />
            ) : loadError ? (
              <StateRow colSpan={9} kind="error" text={loadError} />
            ) : rows.length === 0 ? (
              <StateRow colSpan={columns.length + 2} kind="empty" text={search ? 'No employees match your search.' : 'No employees to roster.'} />
            ) : (
              rows.map((r) => {
                const dv = defaultVal(r)
                return (
                  <tr key={r.userId} className="hover:bg-gray-50/50">
                    <td className="sticky left-0 z-10 bg-white px-4 py-2 border-r border-gray-100">
                      <div className="font-bold text-gray-900">{r.fullName}</div>
                      <div className="text-[10px] uppercase text-gray-400">{r.role}</div>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Default shift for ${r.fullName}`}
                        className={`${selCls} ${r.userId in defaultEdits ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'}`}
                        value={dv}
                        onChange={(e) => setEdit(setDefaultEdits, r.userId, e.target.value, r.defaultShiftId || '')}
                      >
                        <option value="">— Company default —</option>
                        {shiftOptions}
                      </select>
                    </td>
                    {mode === 'weekly'
                      ? DOW.map((d, i) => {
                          const k = `${r.userId}|${i}`
                          const v = weeklyVal(r, i)
                          const edited = k in weeklyEdits
                          const set = !!r.weekly?.[i]
                          return (
                            <td key={d} className="px-1.5 py-2">
                              <select
                                aria-label={`${r.fullName} ${d}`}
                                className={`${selCls} ${edited ? 'border-amber-400 bg-amber-50' : set ? 'border-blue-300 bg-blue-50' : 'border-gray-200 bg-white'} ${v === OFF ? 'text-rose-600' : ''}`}
                                value={v}
                                onChange={(e) => setEdit(setWeeklyEdits, k, e.target.value, slotValue(r.weekly?.[i]))}
                              >
                                <option value={AUTO}>Default</option>
                                <option value={OFF}>Week off</option>
                                {shiftOptions}
                              </select>
                            </td>
                          )
                        })
                      : (data?.dates || []).map((date) => {
                          const k = `${r.userId}|${date}`
                          const c = r.cells[date]
                          const v = cellVal(r, date)
                          const edited = k in cellEdits
                          const planned = c?.source === 'roster'
                          return (
                            <td key={date} className="px-1.5 py-2">
                              <select
                                aria-label={`${r.fullName} ${date}`}
                                className={`${selCls} ${edited ? 'border-amber-400 bg-amber-50' : planned ? 'border-blue-300 bg-blue-50' : 'border-gray-200 bg-white'} ${v === OFF || (v === AUTO && c?.isOff) ? 'text-rose-600' : ''}`}
                                value={v}
                                onChange={(e) => setEdit(setCellEdits, k, e.target.value, planned ? slotValue(c) : AUTO)}
                              >
                                <option value={AUTO}>Default{c && !planned ? ` · ${describe(c)}` : ''}</option>
                                <option value={OFF}>Week off</option>
                                {shiftOptions}
                              </select>
                            </td>
                          )
                        })}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="px-6 py-3 border-t border-gray-100 flex flex-wrap gap-4 text-[10px] font-bold text-gray-500">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-50 border border-blue-300" /> Planned override</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-50 border border-amber-400" /> Unsaved change</span>
        <span>“Default” follows the weekly pattern, then the employee’s default shift.</span>
      </div>
    </Panel>
  )
}

export default function RosterTab() {
  const [shifts, setShifts] = useState<Shift[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [version, setVersion] = useState(0)

  const load = useCallback(
    () =>
      fetchApi('/api/v1/hr/shifts')
        .then((res) => {
          setShifts(res?.items || [])
          setLoadError('')
        })
        .catch((e) => {
          setLoadError(errMsg(e))
          setShifts([])
        })
        .finally(() => setLoading(false)),
    []
  )

  useEffect(() => {
    load()
  }, [load])

  const reload = async () => {
    await load()
    setVersion((v) => v + 1)
  }

  return (
    <div className="space-y-6">
      <ShiftsPanel shifts={shifts} loading={loading} loadError={loadError} reload={reload} />
      <RosterGrid shiftsVersion={version} />
    </div>
  )
}
