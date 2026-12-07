"use client"

import React, { useState, useEffect, useCallback } from 'react'
import * as XLSX from 'xlsx'
import { fetchApi } from '@/lib/api'
import { getISTDateString } from '@/lib/date-format'
import { MapPin, BatteryCharging, Navigation, Clock, IndianRupee, Save, Plus, Download, FileText } from 'lucide-react'

export function exportToXlsx(filename: string, sheetName: string, headers: string[], rows: any[][]) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31))
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`)
}

export function exportToPdf(title: string, headers: string[], rows: any[][]) {
  const escapeHtml = (v: any) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  const ths = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')
  const trs = rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('')
  const html = `<!doctype html><html><head><title>${escapeHtml(title)}</title>
  <style>
    @page { size: landscape; margin: 12mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 11px; color: #0f172a; }
    h2 { margin: 0 0 8px 0; font-size: 16px; }
    .meta { color: #64748b; margin-bottom: 12px; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
  </style></head><body>
  <h2>${escapeHtml(title)}</h2>
  <div class="meta">Generated on ${new Date().toLocaleString('en-IN')}</div>
  <table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
  <script>window.onload = () => { window.print(); }</script>
  </body></html>`
  const w = window.open('', '_blank', 'width=1100,height=750')
  if (w) {
    w.document.open()
    w.document.write(html)
    w.document.close()
  }
}

export function GeoTrackingTab() {
  const [date, setDate] = useState(getISTDateString(0))
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<any>(null)

  const loadGeo = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ date, ...(userId ? { userId } : {}) })
      const res = await fetchApi(`/api/v1/hr/geo-tracking?${qs.toString()}`)
      if (res?.success) setData(res)
    } catch (e) {
      console.error('Geo tracking load error:', e)
    } finally {
      setLoading(false)
    }
  }, [date, userId])

  useEffect(() => {
    loadGeo()
  }, [loadGeo])

  const tracks = data?.tracks || []
  const employees = data?.employees || []

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Date:</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
        >
          <option value="">All Field Staff</option>
          {employees.map((e: any) => (
            <option key={e.id} value={e.id}>
              {e.fullName} ({e.role})
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-xs text-slate-400 py-8 text-center">Loading live geo tracking...</p>
      ) : tracks.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
          <MapPin size={24} className="mx-auto text-slate-300 mb-2" />
          <p className="text-xs font-semibold text-slate-500">No GPS pings recorded on {date}.</p>
          <p className="text-[11px] text-slate-400 mt-1">
            Staff GPS coordinates are captured automatically when punching in or tapping Out Door Duty / Live GPS Ping on mobile.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {tracks.map((t: any) => {
            const firstPt = t.points?.[0]
            const lastPt = t.points?.[t.points.length - 1]
            const mapsUrl =
              firstPt && lastPt
                ? `https://www.google.com/maps/dir/${firstPt.lat},${firstPt.lng}/${lastPt.lat},${lastPt.lng}`
                : null
            return (
              <div key={t.userId} className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900 uppercase">{t.fullName}</div>
                    <div className="text-[11px] text-slate-500 uppercase">{t.role}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                      t.isLive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t.isLive ? '● LIVE' : 'ENDED'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Navigation size={11} /> Distance
                    </div>
                    <div className="font-bold text-slate-900">{t.distanceKm} km</div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Clock size={11} /> Active Span
                    </div>
                    <div className="font-bold text-slate-900">{t.travelMinutes} mins</div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <BatteryCharging size={11} /> Battery
                    </div>
                    <div className="font-bold text-slate-900">
                      {t.batteryEnd != null ? `${t.batteryEnd}%` : '-'}
                    </div>
                  </div>
                </div>

                {t.stops?.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">Detected Stops ({t.stops.length}):</div>
                    {t.stops.map((s: any, i: number) => (
                      <div key={i} className="text-[11px] text-slate-600 flex items-center justify-between">
                        <span>• {s.timeLabel} — Stop {s.durationMins} mins</span>
                        <a
                          href={`https://www.google.com/maps?q=${s.lat},${s.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 underline"
                        >
                          Map
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline"
                  >
                    <MapPin size={13} /> Open Route in Google Maps ({t.pingCount} GPS points)
                  </a>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function PayrollTab() {
  const [month, setMonth] = useState(getISTDateString(0).slice(0, 7))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [rows, setRows] = useState<any[]>([])
  const [canManage, setCanManage] = useState(false)
  const [daysInMonth, setDaysInMonth] = useState(30)

  const loadPayroll = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchApi(`/api/v1/hr/payroll?month=${month}`)
      if (res?.success) {
        setRows(res.rows || [])
        setCanManage(Boolean(res.canManage))
        setDaysInMonth(Number(res.daysInMonth || 30))
      }
    } catch (e) {
      console.error('Payroll load error:', e)
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    loadPayroll()
  }, [loadPayroll])

  const updateRowSalary = (userId: string, baseSalaryStr: string) => {
    const baseSalary = Math.max(0, Number(baseSalaryStr) || 0)
    setRows((prev) =>
      prev.map((r) => {
        if (r.userId !== userId) return r
        const perDay = daysInMonth > 0 ? baseSalary / daysInMonth : 0
        const deductions = Math.round(r.absentDays * perDay)
        const netAmount = Math.max(0, Math.round(baseSalary - deductions))
        return { ...r, baseSalary, deductions, netAmount }
      })
    )
  }

  const handleFinalize = async () => {
    setSaving(true)
    try {
      const res = await fetchApi('/api/v1/hr/payroll', {
        method: 'POST',
        body: JSON.stringify({
          month,
          items: rows.map((r) => ({
            userId: r.userId,
            baseSalary: r.baseSalary,
            deductions: r.deductions,
            netAmount: r.netAmount,
            status: 'Finalized',
          })),
        }),
      })
      if (res?.success) {
        alert(`Payroll finalized for ${res.count} employees!`)
        loadPayroll()
      }
    } catch (e: any) {
      alert(e.message || 'Failed to finalize payroll')
    } finally {
      setSaving(false)
    }
  }

  const headers = ['Emp ID', 'Employee', 'Role', 'Payable Days', 'Absent', 'OT', 'Base Salary (INR)', 'Deductions (INR)', 'Net Payable (INR)', 'Status']
  const exportRows = rows.map((r) => [
    r.empCode,
    r.fullName,
    r.role,
    r.payableDays,
    r.absentDays,
    r.overtimeHours,
    r.baseSalary,
    r.deductions,
    r.netAmount,
    r.status,
  ])

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Payroll Month:</span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => exportToXlsx(`payroll-${month}.xlsx`, 'Payroll', headers, exportRows)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Download size={13} /> Export Excel
          </button>
          <button
            onClick={() => exportToPdf(`Payroll Summary (${month})`, headers, exportRows)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <FileText size={13} /> Export PDF
          </button>
          {canManage && (
            <button
              onClick={handleFinalize}
              disabled={saving || rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              <IndianRupee size={13} /> {saving ? 'Finalizing...' : 'Finalize Payroll'}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <th className="py-2.5 px-3">Employee</th>
              <th className="py-2.5 px-3">Role</th>
              <th className="py-2.5 px-2.5 text-center">Payable Days</th>
              <th className="py-2.5 px-2.5 text-center">Absent</th>
              <th className="py-2.5 px-2.5 text-center">OT</th>
              <th className="py-2.5 px-3">Base Salary (₹)</th>
              <th className="py-2.5 px-3">Deductions (₹)</th>
              <th className="py-2.5 px-3">Net Payable (₹)</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  Calculating payroll from muster attendance...
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.userId} className="hover:bg-slate-50">
                  <td className="py-2 px-3">
                    <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                    <div className="text-[11px] text-slate-400">{r.empCode}</div>
                  </td>
                  <td className="py-2 px-3 uppercase text-slate-700">{r.role}</td>
                  <td className="py-2 px-2.5 text-center font-bold text-emerald-700">
                    {r.payableDays} / {daysInMonth}
                  </td>
                  <td className="py-2 px-2.5 text-center font-semibold text-rose-600">{r.absentDays}</td>
                  <td className="py-2 px-2.5 text-center text-slate-700">{r.overtimeHours}</td>
                  <td className="py-2 px-3">
                    {canManage ? (
                      <input
                        type="number"
                        value={r.baseSalary}
                        onChange={(e) => updateRowSalary(r.userId, e.target.value)}
                        className="w-24 px-2 py-1 text-xs border border-slate-200 rounded bg-white font-semibold"
                      />
                    ) : (
                      `₹${r.baseSalary.toLocaleString('en-IN')}`
                    )}
                  </td>
                  <td className="py-2 px-3 text-rose-600 font-semibold">₹{r.deductions.toLocaleString('en-IN')}</td>
                  <td className="py-2 px-3 font-extrabold text-slate-900">₹{r.netAmount.toLocaleString('en-IN')}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                        r.status === 'Finalized'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function ShiftsRulesTab({ onSaved }: { onSaved?: () => void }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fullDayHrs, setFullDayHrs] = useState('7')
  const [halfDayHrs, setHalfDayHrs] = useState('4')
  const [otHrs, setOtHrs] = useState('8.5')
  const [shifts, setShifts] = useState<any[]>([])
  const [employeeShifts, setEmployeeShifts] = useState<any[]>([])

  const [newShiftName, setNewShiftName] = useState('')
  const [newStart, setNewStart] = useState('09:30')
  const [newEnd, setNewEnd] = useState('18:00')
  const [newGrace, setNewGrace] = useState('15')
  const [newOpen, setNewOpen] = useState(false)

  const loadSettings = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchApi('/api/v1/hr/attendance/settings')
      if (res?.success) {
        setFullDayHrs(String((res.rules.fullDayMinutes / 60).toFixed(1).replace('.0', '')))
        setHalfDayHrs(String((res.rules.halfDayMinutes / 60).toFixed(1).replace('.0', '')))
        setOtHrs(String((res.rules.overtimeAfterMinutes / 60).toFixed(1).replace('.0', '')))
        setShifts(res.shifts || [])
        setEmployeeShifts(res.employeeShifts || [])
      }
    } catch (e) {
      console.error('Settings load error:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  const saveRules = async () => {
    setSaving(true)
    try {
      await fetchApi('/api/v1/hr/attendance/settings', {
        method: 'POST',
        body: JSON.stringify({
          action: 'update_rules',
          fullDayMinutes: Math.round(Number(fullDayHrs || 7) * 60),
          halfDayMinutes: Math.round(Number(halfDayHrs || 4) * 60),
          overtimeAfterMinutes: Math.round(Number(otHrs || 8.5) * 60),
        }),
      })
      alert('Attendance rules saved!')
      onSaved?.()
    } catch (e: any) {
      alert(e.message || 'Failed to save rules')
    } finally {
      setSaving(false)
    }
  }

  const createShift = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newShiftName.trim()) return
    try {
      await fetchApi('/api/v1/hr/attendance/settings', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create_shift',
          name: newShiftName.trim(),
          startTime: newStart,
          endTime: newEnd,
          graceMinutes: Number(newGrace || 15),
          isOpenShift: newOpen,
        }),
      })
      setNewShiftName('')
      loadSettings()
      onSaved?.()
    } catch (err: any) {
      alert(err.message || 'Failed to create shift')
    }
  }

  const assignShift = async (userId: string, shiftId: string) => {
    try {
      await fetchApi('/api/v1/hr/attendance/settings', {
        method: 'POST',
        body: JSON.stringify({ action: 'assign_shift', userId, shiftId }),
      })
      setEmployeeShifts((prev) => prev.map((e) => (e.userId === userId ? { ...e, shiftId } : e)))
      onSaved?.()
    } catch {}
  }

  if (loading) return <p className="p-8 text-center text-xs text-slate-400">Loading shift templates & rules...</p>

  return (
    <div className="p-4 space-y-6">
      {/* Attendance Hour Threshold Rules */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase">Attendance Rule Settings (Attendo Defaults: 7h FD / 4h HD)</h4>
            <p className="text-[11px] text-slate-500">Controls automatic FD, HD, and Overtime calculation across all reports & payroll.</p>
          </div>
          <button
            onClick={saveRules}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            <Save size={13} /> {saving ? 'Saving...' : 'Save Rules'}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Day (FD) Min Hours</label>
            <input
              type="number"
              step="0.5"
              value={fullDayHrs}
              onChange={(e) => setFullDayHrs(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Half Day (HD) Min Hours</label>
            <input
              type="number"
              step="0.5"
              value={halfDayHrs}
              onChange={(e) => setHalfDayHrs(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Overtime After (Hours)</label>
            <input
              type="number"
              step="0.5"
              value={otHrs}
              onChange={(e) => setOtHrs(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Create Shift Template */}
      <form onSubmit={createShift} className="border border-slate-200 rounded-xl p-4 space-y-3">
        <h4 className="text-xs font-bold text-slate-900 uppercase">Shift Templates ({shifts.length})</h4>
        <div className="flex flex-wrap gap-2">
          {shifts.map((s) => (
            <span key={s.id} className="px-3 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-lg">
              {s.name} {s.isOpenShift ? '(Open Shift)' : `(${s.startTime} - ${s.endTime}, ${s.graceMinutes}m grace)`}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-100 items-end">
          <div className="col-span-2">
            <label className="block text-[10px] font-semibold text-slate-500">New Shift Name</label>
            <input
              type="text"
              placeholder="e.g. 09:30 - 06:30"
              value={newShiftName}
              onChange={(e) => setNewShiftName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500">Start</label>
            <input type="time" value={newStart} onChange={(e) => setNewStart(e.target.value)} className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500">End</label>
            <input type="time" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-500">Grace (mins)</label>
            <input type="number" value={newGrace} onChange={(e) => setNewGrace(e.target.value)} className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[11px] flex items-center gap-1">
              <input type="checkbox" checked={newOpen} onChange={(e) => setNewOpen(e.target.checked)} /> Open
            </label>
            <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg">
              <Plus size={12} /> Add
            </button>
          </div>
        </div>
      </form>

      {/* Assign Shifts to Employees */}
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <th className="py-2.5 px-3">Employee</th>
              <th className="py-2.5 px-3">Role</th>
              <th className="py-2.5 px-3">Assigned Shift</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {employeeShifts.map((e) => (
              <tr key={e.userId}>
                <td className="py-2 px-3 font-bold text-slate-900 uppercase">{e.fullName}</td>
                <td className="py-2 px-3 uppercase text-slate-600">{e.role}</td>
                <td className="py-2 px-3">
                  <select
                    value={e.shiftId}
                    onChange={(ev) => assignShift(e.userId, ev.target.value)}
                    className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
