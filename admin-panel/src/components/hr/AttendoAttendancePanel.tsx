"use client"

import React, { useState, useEffect, useCallback } from 'react'
import { fetchApi } from '@/lib/api'
import { getISTDateString, formatDateDMY } from '@/lib/date-format'
import {
  Users,
  UserCheck,
  Coffee,
  Palmtree,
  Clock,
  Search,
  Download,
  FileText,
  AlertTriangle,
  Save,
  RotateCcw,
  RefreshCw,
} from 'lucide-react'
import {
  GeoTrackingTab,
  PayrollTab,
  ShiftsRulesTab,
  exportToXlsx,
  exportToPdf,
} from './AttendoExtraTabs'

type SubView = 'quick' | 'master' | 'punches' | 'muster' | 'adjust' | 'geo' | 'payroll' | 'settings'

const STATUS_BADGE_STYLE: Record<string, string> = {
  FD: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  HD: 'text-amber-700 bg-amber-50 border-amber-200',
  A: 'text-rose-700 bg-rose-50 border-rose-200',
  L1: 'text-violet-700 bg-violet-50 border-violet-200',
  HDL1: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  'HD/HDL1': 'text-indigo-700 bg-indigo-50 border-indigo-200',
  WO: 'text-slate-600 bg-slate-100 border-slate-200',
  H: 'text-sky-700 bg-sky-50 border-sky-200',
  '-': 'text-slate-400 bg-transparent border-transparent',
}

const ADJUST_CODES = ['FD', 'HD', 'A', 'WO', 'L1', 'H']

function StatusBadge({ code, isManual }: { code: string; isManual?: boolean }) {
  const cls = STATUS_BADGE_STYLE[code] || 'text-slate-700 bg-slate-50 border-slate-200'
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`px-2 py-0.5 text-[11px] font-bold rounded border underline-offset-2 ${code !== '-' ? 'underline' : ''} ${cls}`}>
        {code}
      </span>
      {isManual && (
        <span
          title="Manually adjusted"
          className="inline-block w-2 h-2 rounded-full border-2 border-blue-600 bg-white"
        />
      )}
    </span>
  )
}

function LastPunch({ row }: { row: any }) {
  if (!row.missingPunchOut) return <>{row.lastPunch}</>
  return <span className="px-2 py-0.5 text-[11px] font-bold rounded border text-amber-700 bg-amber-50 border-amber-200 whitespace-nowrap">No punch-out</span>
}

export default function AttendoAttendancePanel() {
  const todayIST = getISTDateString(0)
  const monthStartIST = `${todayIST.slice(0, 8)}01`

  const [subView, setSubView] = useState<SubView>('quick')
  const [quickDate, setQuickDate] = useState(todayIST)
  const [startDate, setStartDate] = useState(monthStartIST)
  const [endDate, setEndDate] = useState(todayIST)
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [searchText, setSearchText] = useState('')
  const [quickStateTab, setQuickStateTab] = useState<'checked_in' | 'not_in' | 'time_off'>('checked_in')

  const [onlyMissing, setOnlyMissing] = useState(false)

  const [loading, setLoading] = useState(true)
  const [report, setReport] = useState<any>(null)

  // Bulk adjustment pending edits: key = `${userId}|${date}` -> status
  const [pendingEdits, setPendingEdits] = useState<Record<string, string>>({})
  const [savingAdjust, setSavingAdjust] = useState(false)

  const loadReport = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        date: quickDate,
        startDate,
        endDate,
        role: roleFilter,
        search: searchText.trim(),
      })
      const res = await fetchApi(`/api/v1/hr/attendance/report?${qs.toString()}`)
      if (res?.success) setReport(res)
    } catch (e) {
      console.error('Failed to load Attendo report:', e)
    } finally {
      setLoading(false)
    }
  }, [quickDate, startDate, endDate, roleFilter, searchText])

  useEffect(() => {
    loadReport()
  }, [loadReport])

  const kpis = report?.kpis || {
    totalEmployees: 0,
    currentlyWorking: 0,
    onBreak: 0,
    timeOff: 0,
    checkedIn: 0,
    notInYet: 0,
  }
  const canManage = Boolean(report?.meta?.canManage)
  const datesMeta: Array<{ date: string; day: string }> = report?.meta?.dates || []
  const roleCounts: Record<string, number> = report?.meta?.roleCounts || {}

  const quickRowsFiltered = (report?.quickRows || []).filter((r: any) => {
    if (quickStateTab === 'time_off') return r.hasLeave || r.status === 'L1'
    if (quickStateTab === 'checked_in') return !(r.hasLeave || r.status === 'L1') && (r.punches?.length > 0 || r.firstPunch !== '-')
    return !(r.hasLeave || r.status === 'L1') && (!r.punches?.length && r.firstPunch === '-')
  })

  // A day HR already corrected by hand is settled, so it is not listed as missing
  const needsPunchOut = (r: any) => Boolean(r?.missingPunchOut && !r.isManualAdjusted)
  const missingCount = (report?.masterRows || []).filter(needsPunchOut).length
  const masterRowsShown = (report?.masterRows || []).filter((r: any) => !onlyMissing || needsPunchOut(r))

  const exportCsv = (filename: string, headers: string[], rows: string[][]) => {
    const escape = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const buildExportPayload = () => {
    if (!report) return null
    if (subView === 'master') {
      return {
        filename: `attendance-master-${startDate}-to-${endDate}.xlsx`,
        title: `Attendance Master (${startDate} to ${endDate})`,
        headers: ['Emp ID', 'Employee', 'Role', 'Date', 'Day', 'First Punch', 'Last Punch', 'Working Hours', 'Break Hours', 'Status'],
        rows: masterRowsShown.map((r: any) => [
          String(r.empCode),
          r.fullName,
          r.role,
          formatDateDMY(r.date),
          r.day,
          r.firstPunch,
          r.lastPunch,
          r.workingHours,
          r.breakHours,
          r.status,
        ]),
      }
    }
    if (subView === 'muster') {
      return {
        filename: `muster-report-${startDate}-to-${endDate}.xlsx`,
        title: `Muster Report (${startDate} to ${endDate})`,
        headers: [
          'Emp ID',
          'Employee',
          'Role',
          'Full Days',
          'Half Days',
          'Absent Days',
          'Week Off',
          'Leaves',
          'Holidays',
          ...datesMeta.map((d) => `${formatDateDMY(d.date)} (${d.day.slice(0, 3)})`),
        ],
        rows: (report.musterRows || []).map((r: any) => [
          String(r.empCode),
          r.fullName,
          r.role,
          String(r.summary.fullDays),
          String(r.summary.halfDays),
          String(r.summary.absentDays),
          String(r.summary.weekOffs),
          String(r.summary.leavesCount),
          String(r.summary.holidays),
          ...datesMeta.map((d) => r.days?.[d.date]?.status || '-'),
        ]),
      }
    }
    if (subView === 'punches') {
      return {
        filename: `daily-punch-report-${startDate}-to-${endDate}.xlsx`,
        title: `Daily Punch Report (${startDate} to ${endDate})`,
        headers: ['Emp ID', 'Employee', 'Role', ...datesMeta.map((d) => `${formatDateDMY(d.date)} (${d.day.slice(0, 3)})`)],
        rows: (report.punchMatrixRows || []).map((r: any) => [
          String(r.empCode),
          r.fullName,
          r.role,
          ...datesMeta.map((d) => {
            const punches = r.days?.[d.date]?.punches || []
            return punches.length ? punches.map((p: any) => p.timeLabel).join(' | ') : '-'
          }),
        ]),
      }
    }
    return {
      filename: `quick-attendance-${quickDate}.xlsx`,
      title: `Quick Attendance (${quickDate})`,
      headers: ['Emp ID', 'Employee', 'Role', 'Shift', 'Punctuality', 'First Punch', 'Last Punch', 'Working Hours', 'Break Hours', 'Overtime', 'Status'],
      rows: quickRowsFiltered.map((r: any) => [
        String(r.empCode),
        r.fullName,
        r.role,
        r.shiftName || '-',
        r.punctuality || '-',
        r.firstPunch,
        r.lastPunch,
        r.workingHours,
        r.breakHours,
        r.overtimeHours,
        r.status,
      ]),
    }
  }

  const handleExport = (mode: 'xlsx' | 'pdf') => {
    const payload = buildExportPayload()
    if (!payload) return
    if (mode === 'xlsx') exportToXlsx(payload.filename, 'Attendance', payload.headers, payload.rows)
    else exportToPdf(payload.title, payload.headers, payload.rows)
  }

  const handleSaveAdjustments = async () => {
    const entries = Object.entries(pendingEdits)
    if (entries.length === 0) return
    setSavingAdjust(true)
    try {
      const adjustments = entries.map(([key, status]) => {
        const [userId, date] = key.split('|')
        return { userId, date, status }
      })
      const res = await fetchApi('/api/v1/hr/attendance/adjust', {
        method: 'POST',
        body: JSON.stringify({ adjustments }),
      })
      if (res?.success) {
        setPendingEdits({})
        await loadReport()
      }
    } catch (e: any) {
      alert(e.message || 'Failed to save attendance adjustments')
    } finally {
      setSavingAdjust(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Top KPI Row (Attendo Dashboard Style) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-xs">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Total Employees</p>
            <p className="text-xl font-bold text-slate-900">{kpis.totalEmployees}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-xs">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <UserCheck size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Currently Working</p>
            <p className="text-xl font-bold text-slate-900">{kpis.currentlyWorking}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-xs">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Coffee size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">On Break</p>
            <p className="text-xl font-bold text-slate-900">{kpis.onBreak}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-xs">
          <div className="w-10 h-10 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Palmtree size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Time Off</p>
            <p className="text-xl font-bold text-slate-900">{kpis.timeOff}</p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-xs">
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Not In Yet</p>
            <p className="text-xl font-bold text-slate-900">{kpis.notInYet}</p>
          </div>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'quick', label: 'Quick Attendance' },
              { id: 'master', label: 'Attendance Master' },
              { id: 'punches', label: 'Daily Punch Report' },
              { id: 'muster', label: 'Muster Report' },
              ...(canManage ? [{ id: 'adjust', label: 'Bulk Adjustments' }] : []),
              { id: 'geo', label: 'Geo Tracking' },
              { id: 'payroll', label: 'Payroll' },
              ...(canManage ? [{ id: 'settings', label: 'Shifts & Rules' }] : []),
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubView(t.id as SubView)}
                className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap ${
                  subView === t.id
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pb-2">
            <button
              onClick={loadReport}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            {['quick', 'master', 'punches', 'muster'].includes(subView) && (
              <>
                <button
                  onClick={() => handleExport('xlsx')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <Download size={13} /> Export Excel
                </button>
                <button
                  onClick={() => handleExport('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <FileText size={13} /> Export PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* Filters Bar */}
        {['quick', 'master', 'punches', 'muster', 'adjust'].includes(subView) && (
        <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-3">
          {subView === 'quick' ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Date:</span>
              <input
                type="date"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
              <span className="text-xs text-slate-400">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </div>
          )}

          {canManage && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="ALL">All Roles ({Object.values(roleCounts).reduce((a, b) => a + b, 0)})</option>
              {Object.entries(roleCounts).map(([roleName, count]) => (
                <option key={roleName} value={roleName}>
                  {roleName} ({count})
                </option>
              ))}
            </select>
          )}

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search employee or role..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </div>

          {subView === 'master' && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
              Only days with no punch-out ({missingCount})
            </label>
          )}

          {subView === 'adjust' && Object.keys(pendingEdits).length > 0 && (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
                {Object.keys(pendingEdits).length} unsaved changes
              </span>
              <button
                onClick={() => setPendingEdits({})}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <RotateCcw size={12} /> Reset
              </button>
              <button
                onClick={handleSaveAdjustments}
                disabled={savingAdjust}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                <Save size={12} /> {savingAdjust ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>
        )}

        {/* 1. QUICK ATTENDANCE VIEW */}
        {subView === 'quick' && (
          <div className="p-4 space-y-4">
            {/* State Tabs: Checked In / Not in Yet / Time Off */}
            <div className="grid grid-cols-3 gap-3 max-w-2xl">
              <button
                onClick={() => setQuickStateTab('checked_in')}
                className={`p-3 rounded-xl border text-left transition ${
                  quickStateTab === 'checked_in'
                    ? 'border-blue-500 bg-blue-50/40 ring-1 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-lg font-bold text-slate-900">
                  <span className="w-2 h-2 rounded-full bg-blue-600" />
                  {kpis.checkedIn}
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Checked In</p>
              </button>

              <button
                onClick={() => setQuickStateTab('not_in')}
                className={`p-3 rounded-xl border text-left transition ${
                  quickStateTab === 'not_in'
                    ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-lg font-bold text-slate-900">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  {kpis.notInYet}
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Not in Yet</p>
              </button>

              <button
                onClick={() => setQuickStateTab('time_off')}
                className={`p-3 rounded-xl border text-left transition ${
                  quickStateTab === 'time_off'
                    ? 'border-violet-500 bg-violet-50/40 ring-1 ring-violet-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-lg font-bold text-slate-900">
                  <span className="w-2 h-2 rounded-full bg-violet-600" />
                  {kpis.timeOff}
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Time Off</p>
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Roles</th>
                    <th className="py-2.5 px-3">First Punch</th>
                    <th className="py-2.5 px-3">Last Punch</th>
                    <th className="py-2.5 px-3">Total Working Hours</th>
                    <th className="py-2.5 px-3">Total Break Hours</th>
                    <th className="py-2.5 px-3">Overtime Hour</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quickRowsFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        {loading ? 'Loading attendance...' : 'No employees in this state.'}
                      </td>
                    </tr>
                  ) : (
                    quickRowsFiltered.map((r: any) => (
                      <tr key={r.userId} className={r.isOngoing ? 'bg-amber-50/30 hover:bg-amber-50/50' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                          <div className="text-[11px] text-slate-400">{r.empCode}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-700 uppercase">{r.role}</div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{r.firstPunch}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800"><LastPunch row={r} /></td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                            <span className={r.workingHours !== '-' ? 'underline' : ''}>{r.workingHours}</span>
                            {r.isOngoing && (
                              <span title="Shift in progress (no Punch Out yet)">
                                <AlertTriangle size={13} className="text-amber-500" />
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700">{r.breakHours}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-700">{r.overtimeHours}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge code={r.status} isManual={r.isManualAdjusted} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. ATTENDANCE MASTER VIEW */}
        {subView === 'master' && (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Roles</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Day</th>
                  <th className="py-2.5 px-3">First Punch</th>
                  <th className="py-2.5 px-3">Last Punch</th>
                  <th className="py-2.5 px-3">Total Working Hours</th>
                  <th className="py-2.5 px-3">Total Break Hours</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {masterRowsShown.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      {loading ? 'Loading Attendance Master...' : 'No records found for selected range.'}
                    </td>
                  </tr>
                ) : (
                  masterRowsShown.map((r: any) => (
                    <tr key={`${r.userId}-${r.date}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                        <div className="text-[11px] text-slate-400">{r.empCode}</div>
                      </td>
                      <td className="py-2.5 px-3 uppercase font-medium text-slate-700">{r.role}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{formatDateDMY(r.date)}</td>
                      <td className="py-2.5 px-3 text-slate-600">{r.day}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{r.firstPunch}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800"><LastPunch row={r} /></td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{r.workingHours}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-700">{r.breakHours}</td>
                      <td className="py-2.5 px-3">
                        <StatusBadge code={r.status} isManual={r.isManualAdjusted} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. DAILY PUNCH REPORT MATRIX */}
        {subView === 'punches' && (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-10 min-w-[160px] border-r border-slate-200">Employee</th>
                  <th className="py-2.5 px-3 min-w-[120px] border-r border-slate-200">Roles</th>
                  {datesMeta.map((d) => (
                    <th key={d.date} className="py-2.5 px-3 min-w-[105px] whitespace-nowrap">
                      <div className="font-bold text-slate-700">{formatDateDMY(d.date)}</div>
                      <div className="text-[10px] font-normal text-slate-400">{d.day}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(report?.punchMatrixRows || []).map((r: any) => (
                  <tr key={r.userId} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                      <div className="text-[11px] text-slate-400">{r.empCode}</div>
                    </td>
                    <td className="py-2.5 px-3 uppercase font-medium text-slate-700 border-r border-slate-200">{r.role}</td>
                    {datesMeta.map((d) => {
                      const day = r.days?.[d.date]
                      const punches = day?.punches || []
                      return (
                        <td key={d.date} className="py-2.5 px-3 whitespace-nowrap">
                          {punches.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              -
                              {day?.isManualAdjusted && (
                                <span className="inline-block w-2 h-2 rounded-full border-2 border-blue-600 bg-white" />
                              )}
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              {punches.map((p: any, idx: number) => (
                                <div key={p.id || idx} className="flex items-center gap-1 text-[11px] font-medium text-slate-800 underline underline-offset-2">
                                  <span>{p.timeLabel}</span>
                                  {day?.isOngoing && idx === punches.length - 1 && (
                                    <AlertTriangle size={11} className="text-amber-500" />
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 4. MUSTER REPORT MATRIX */}
        {subView === 'muster' && (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-10 min-w-[160px] border-r border-slate-200">Employee</th>
                  <th className="py-2.5 px-3 min-w-[120px] border-r border-slate-200">Roles</th>
                  <th className="py-2.5 px-2.5 text-center">Full Days</th>
                  <th className="py-2.5 px-2.5 text-center">Half Days</th>
                  <th className="py-2.5 px-2.5 text-center">Absent</th>
                  <th className="py-2.5 px-2.5 text-center">Week Off</th>
                  <th className="py-2.5 px-2.5 text-center">Leaves</th>
                  <th className="py-2.5 px-2.5 text-center border-r border-slate-200">Holidays</th>
                  {datesMeta.map((d) => (
                    <th key={d.date} className="py-2.5 px-2.5 text-center min-w-[85px] whitespace-nowrap">
                      <div className="font-bold text-slate-700">{formatDateDMY(d.date)}</div>
                      <div className="text-[10px] font-normal text-slate-400">{d.day}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(report?.musterRows || []).map((r: any) => (
                  <tr key={r.userId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                      <div className="text-[11px] text-slate-400">{r.empCode}</div>
                    </td>
                    <td className="py-2.5 px-3 uppercase font-medium text-slate-700 border-r border-slate-200">{r.role}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-emerald-700">{r.summary.fullDays}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-amber-700">{r.summary.halfDays}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-rose-700">{r.summary.absentDays}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-slate-600">{r.summary.weekOffs}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-violet-700">{r.summary.leavesCount}</td>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-sky-700 border-r border-slate-200">{r.summary.holidays}</td>
                    {datesMeta.map((d) => {
                      const day = r.days?.[d.date]
                      return (
                        <td key={d.date} className="py-2.5 px-2.5 text-center">
                          <StatusBadge code={day?.status || '-'} isManual={day?.isManualAdjusted} />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 5. BULK ATTENDANCE ADJUSTMENTS */}
        {subView === 'adjust' && canManage && (
          <div className="p-4 space-y-3 overflow-x-auto">
            <p className="text-xs text-slate-500">
              Select any cell to override daily status (<span className="font-bold">FD</span> Full Day,{' '}
              <span className="font-bold">HD</span> Half Day, <span className="font-bold">A</span> Absent,{' '}
              <span className="font-bold">WO</span> Week Off, <span className="font-bold">L1</span> Leave,{' '}
              <span className="font-bold">H</span> Holiday), then click <span className="font-bold text-blue-700">Save Changes</span>. Orange cells have no punch-out and count
              as the status shown until you change them.
            </p>
            <table className="w-full text-left border-collapse text-xs border border-slate-200">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-10 min-w-[160px] border-r border-slate-200">Employee</th>
                  <th className="py-2.5 px-3 min-w-[120px] border-r border-slate-200">Roles</th>
                  {datesMeta.map((d) => (
                    <th key={d.date} className="py-2.5 px-2 text-center min-w-[90px] whitespace-nowrap">
                      <div className="font-bold text-slate-700">{`${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`}</div>
                      <div className="text-[10px] font-normal text-slate-400">{d.day.slice(0, 3)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(report?.musterRows || []).map((r: any) => (
                  <tr key={r.userId} className="hover:bg-slate-50">
                    <td className="py-2 px-3 sticky left-0 bg-white z-10 border-r border-slate-200">
                      <div className="font-bold text-slate-900 uppercase">{r.fullName}</div>
                      <div className="text-[11px] text-slate-400">{r.empCode}</div>
                    </td>
                    <td className="py-2 px-3 uppercase font-medium text-slate-700 border-r border-slate-200">{r.role}</td>
                    {datesMeta.map((d) => {
                      const key = `${r.userId}|${d.date}`
                      const current = r.days?.[d.date]?.status || '-'
                      const editedVal = pendingEdits[key]
                      const displayVal = editedVal ?? current
                      const noPunchOut = needsPunchOut(r.days?.[d.date])
                      return (
                        <td
                          key={d.date}
                          className={`py-1.5 px-1.5 text-center ${editedVal ? 'bg-amber-50' : ''}`}
                        >
                          <select
                            value={displayVal === '-' ? '' : displayVal}
                            onChange={(e) => {
                              const next = e.target.value
                              setPendingEdits((prev) => {
                                const copy = { ...prev }
                                if (!next || next === current) delete copy[key]
                                else copy[key] = next
                                return copy
                              })
                            }}
                            title={noPunchOut ? 'No punch-out on this day' : undefined}
                            className={`px-1.5 py-1 text-[11px] font-bold rounded border ${
                              editedVal
                                ? 'border-amber-400 bg-amber-100 text-amber-900'
                                : noPunchOut
                                ? 'border-orange-400 bg-orange-50 text-orange-800'
                                : 'border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            <option value="">-</option>
                            {ADJUST_CODES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. LIVE GEO TRACKING */}
        {subView === 'geo' && <GeoTrackingTab />}

        {/* 7. PAYROLL PROCESSING */}
        {subView === 'payroll' && <PayrollTab />}

        {/* 8. SHIFT TEMPLATES & ATTENDANCE RULES */}
        {subView === 'settings' && canManage && <ShiftsRulesTab onSaved={loadReport} />}
      </div>
    </div>
  )
}
