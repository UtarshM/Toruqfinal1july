'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, Field,
  inputCls, btnPrimary, btnGhost, btnReject, errMsg,
} from './hrUi'

type Perm = {
  userId: string
  fullName: string
  role: string
  mobilePunch: boolean
  geofence: boolean
  photoRequired: boolean
  autoPunchOut: boolean
  branchId: string | null
  branchName: string | null
}
type Branch = { id: string; name: string; lat: number; lng: number; radiusM: number }
type ToggleField = 'mobilePunch' | 'geofence' | 'photoRequired' | 'autoPunchOut'

const TOGGLES: { field: ToggleField; label: string }[] = [
  { field: 'mobilePunch', label: 'Mobile punch' },
  { field: 'geofence', label: 'Geofence' },
  { field: 'photoRequired', label: 'Photo' },
  { field: 'autoPunchOut', label: 'Auto punch-out' },
]

const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`
const emptyForm = { id: '', name: '', lat: '', lng: '', radiusM: '150' }

function Toggle({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-emerald-500' : 'bg-gray-300'
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  )
}

export default function AttendancePermissionTab() {
  const [items, setItems] = useState<Perm[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBranch, setBulkBranch] = useState('')

  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)

  const loadPerms = useCallback(() => {
    return fetchApi('/api/v1/hr/attendance-permissions')
      .then((res) => {
        setItems(res?.items || [])
        setLoadError('')
      })
      .catch((e) => setLoadError(errMsg(e)))
      .finally(() => setLoading(false))
  }, [])

  const loadBranches = useCallback(() => {
    return fetchApi('/api/v1/hr/branches')
      .then((res) => setBranches(res?.items || []))
      .catch((e) => setError(errMsg(e)))
  }, [])

  useEffect(() => {
    loadPerms()
    loadBranches()
  }, [loadPerms, loadBranches])

  const roles = useMemo(() => Array.from(new Set(items.map((i) => i.role))).sort(), [items])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter(
      (i) => (roleFilter === 'all' || i.role === roleFilter) && (!q || i.fullName?.toLowerCase().includes(q) || i.role?.toLowerCase().includes(q))
    )
  }, [items, search, roleFilter])

  const allShownSelected = shown.length > 0 && shown.every((i) => selected.has(i.userId))
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (allShownSelected) shown.forEach((i) => next.delete(i.userId))
      else shown.forEach((i) => next.add(i.userId))
      return next
    })
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const update = async (userIds: string[], patch: Partial<Record<ToggleField, boolean>> & { branchId?: string | null }) => {
    if (!userIds.length) return
    setBusy(true)
    setError('')
    try {
      await fetchApi('/api/v1/hr/attendance-permissions', { method: 'PUT', body: JSON.stringify({ userIds, ...patch }) })
      await loadPerms()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const selectedIds = Array.from(selected)

  const fillMyLocation = () => {
    if (!navigator.geolocation) {
      setFormError('Location is not available in this browser.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({ ...f, lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) }))
        setLocating(false)
      },
      (err) => {
        setFormError(err.message || 'Could not get your location.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 15000 }
    )
  }

  const saveBranch = async (e: React.FormEvent) => {
    e.preventDefault()
    const lat = Number(form.lat)
    const lng = Number(form.lng)
    const radiusM = Math.round(Number(form.radiusM))
    if (!form.name.trim()) return setFormError('Name is required.')
    if (form.lat === '' || form.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
      return setFormError('Enter a valid latitude and longitude.')
    if (!Number.isFinite(radiusM) || radiusM < 20 || radiusM > 5000) return setFormError('Radius must be 20–5000 m.')
    setSaving(true)
    setFormError('')
    try {
      await fetchApi('/api/v1/hr/branches', {
        method: 'POST',
        body: JSON.stringify({ ...(form.id ? { id: form.id } : {}), name: form.name.trim(), lat, lng, radiusM }),
      })
      setForm(emptyForm)
      await Promise.all([loadBranches(), loadPerms()])
    } catch (e2) {
      setFormError(errMsg(e2))
    } finally {
      setSaving(false)
    }
  }

  const deleteBranch = async (b: Branch) => {
    const onIt = items.filter((i) => i.branchId === b.id).length
    if (
      !window.confirm(
        `Delete branch "${b.name}"?${onIt ? ` ${onIt} employee(s) on it will lose their branch and geofence will be turned off for them.` : ' Employees on it will lose their geofence.'}`
      )
    )
      return
    setError('')
    try {
      await fetchApi(`/api/v1/hr/branches?id=${encodeURIComponent(b.id)}`, { method: 'DELETE' })
      if (form.id === b.id) setForm(emptyForm)
      await Promise.all([loadBranches(), loadPerms()])
    } catch (e) {
      setError(errMsg(e))
    }
  }

  const formLat = Number(form.lat)
  const formLng = Number(form.lng)
  const formHasCoords = form.lat !== '' && form.lng !== '' && Number.isFinite(formLat) && Number.isFinite(formLng)

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader>
          <div>
            <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Attendance permission</h3>
            <p className="text-[11px] font-medium text-gray-500 mt-1">
              Auto punch-out runs every night at 8:30 PM and adds a punch-out at the shift end time for anyone still punched in.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select className={inputCls} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
              <option value="all">All roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <input className={`${inputCls} sm:w-56`} placeholder="Search name or role…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </PanelHeader>
        <ErrorBanner message={error} onClose={() => setError('')} />

        {selectedIds.length > 0 && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center gap-2 text-xs">
            <span className="font-black text-blue-800 mr-2">{selectedIds.length} selected</span>
            {TOGGLES.map((t) => (
              <span key={t.field} className="inline-flex items-center gap-1 bg-white border border-blue-100 rounded-xl px-2 py-1">
                <span className="font-bold text-gray-700">{t.label}</span>
                <button className="px-2 py-0.5 text-emerald-700 font-bold hover:bg-emerald-50 rounded-lg cursor-pointer disabled:opacity-50" disabled={busy} onClick={() => update(selectedIds, { [t.field]: true })}>On</button>
                <button className="px-2 py-0.5 text-rose-700 font-bold hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-50" disabled={busy} onClick={() => update(selectedIds, { [t.field]: false })}>Off</button>
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <select className={inputCls} value={bulkBranch} onChange={(e) => setBulkBranch(e.target.value)} aria-label="Branch for selected">
                <option value="">Choose branch…</option>
                <option value="__none">No branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <button
                className={btnGhost}
                disabled={busy || !bulkBranch}
                onClick={() => update(selectedIds, { branchId: bulkBranch === '__none' ? null : bulkBranch })}
              >
                Set branch
              </button>
            </span>
            <button className="ml-auto text-blue-700 font-bold cursor-pointer" onClick={() => setSelected(new Set())}>Clear</button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-4">
                  <input type="checkbox" checked={allShownSelected} onChange={toggleAll} aria-label="Select all shown" />
                </th>
                <Th>Employee</Th>
                {TOGGLES.map((t) => (
                  <Th key={t.field}>{t.label}</Th>
                ))}
                <Th>Branch</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <StateRow colSpan={7} kind="loading" text="Loading permissions…" />
              ) : loadError ? (
                <StateRow colSpan={7} kind="error" text={loadError} />
              ) : shown.length === 0 ? (
                <StateRow colSpan={7} kind="empty" text="No employees match." />
              ) : (
                shown.map((p) => (
                  <tr key={p.userId} className={`text-sm ${selected.has(p.userId) ? 'bg-blue-50/40' : ''}`}>
                    <td className="px-6 py-3">
                      <input type="checkbox" checked={selected.has(p.userId)} onChange={() => toggleOne(p.userId)} aria-label={`Select ${p.fullName}`} />
                    </td>
                    <td className="px-6 py-3">
                      <p className="font-bold text-gray-900">{p.fullName}</p>
                      <p className="text-[11px] text-gray-400">{p.role}</p>
                    </td>
                    {TOGGLES.map((t) => (
                      <td key={t.field} className="px-6 py-3">
                        <Toggle
                          checked={p[t.field]}
                          disabled={busy}
                          label={`${t.label} for ${p.fullName}`}
                          onChange={(v) => update([p.userId], { [t.field]: v })}
                        />
                      </td>
                    ))}
                    <td className="px-6 py-3">
                      <select
                        className={inputCls}
                        value={p.branchId || ''}
                        disabled={busy}
                        onChange={(e) => update([p.userId], { branchId: e.target.value || null })}
                        aria-label={`Branch for ${p.fullName}`}
                      >
                        <option value="">No branch</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <PanelHeader>
          <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider">Branches</h3>
          <span className="text-[11px] font-bold text-gray-400">Geofence punches must be within the branch radius</span>
        </PanelHeader>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
          <div className="lg:col-span-2 overflow-x-auto border-b lg:border-b-0 lg:border-r border-gray-100">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100">
                  <Th>Name</Th>
                  <Th>Location</Th>
                  <Th>Radius</Th>
                  <Th right>Action</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {branches.length === 0 ? (
                  <StateRow colSpan={4} kind="empty" text="No branches yet. Add one to use geofence." />
                ) : (
                  branches.map((b) => (
                    <tr key={b.id} className="text-sm">
                      <td className="px-6 py-3 font-bold text-gray-900">{b.name}</td>
                      <td className="px-6 py-3 text-xs text-gray-600">
                        {Number(b.lat).toFixed(5)}, {Number(b.lng).toFixed(5)}
                        <a href={mapsUrl(b.lat, b.lng)} target="_blank" rel="noopener noreferrer" className="block text-blue-600 font-bold hover:underline">
                          Open in Google Maps
                        </a>
                      </td>
                      <td className="px-6 py-3 font-medium text-gray-700">{b.radiusM} m</td>
                      <td className="px-6 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          className={btnGhost}
                          onClick={() => {
                            setFormError('')
                            setForm({ id: b.id, name: b.name, lat: String(b.lat), lng: String(b.lng), radiusM: String(b.radiusM) })
                          }}
                        >
                          Edit
                        </button>
                        <button className={btnReject} onClick={() => deleteBranch(b)}>Delete</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <form onSubmit={saveBranch} className="p-6 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-700">{form.id ? 'Edit branch' : 'Add branch'}</h4>
            <Field label="Name">
              <input className={`${inputCls} w-full`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Latitude">
                <input className={`${inputCls} w-full`} inputMode="decimal" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} />
              </Field>
              <Field label="Longitude">
                <input className={`${inputCls} w-full`} inputMode="decimal" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} />
              </Field>
            </div>
            <button type="button" className={btnGhost} onClick={fillMyLocation} disabled={locating}>
              {locating ? 'Getting location…' : 'Use my current location'}
            </button>
            {formHasCoords && (
              <a href={mapsUrl(formLat, formLng)} target="_blank" rel="noopener noreferrer" className="block text-xs text-blue-600 font-bold hover:underline">
                Open in Google Maps
              </a>
            )}
            <Field label="Radius (m, 20–5000)">
              <input type="number" min={20} max={5000} className={`${inputCls} w-full`} value={form.radiusM} onChange={(e) => setForm({ ...form, radiusM: e.target.value })} />
            </Field>
            {formError && <p className="text-xs font-bold text-rose-600">{formError}</p>}
            <div className="flex gap-2">
              <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Add branch'}</button>
              {form.id && (
                <button type="button" className={btnGhost} onClick={() => { setForm(emptyForm); setFormError('') }}>Cancel</button>
              )}
            </div>
          </form>
        </div>
      </Panel>
    </div>
  )
}
