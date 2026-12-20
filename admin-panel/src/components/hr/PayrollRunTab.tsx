'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import {
  Panel, PanelHeader, Th, StateRow, ErrorBanner, Modal,
  inputCls, btnPrimary, btnDark, btnGhost, btnReject, fmtMoney, errMsg,
} from './hrUi'
import { downloadCsv, thisMonth } from './csv'
import type { SalaryStructure } from './SalarySetupTab'

type PayrollRow = {
  userId: string
  empCode: string
  fullName: string
  role: string
  groupName: string | null
  payType: 'monthly' | 'hourly' | string
  baseSalary: number
  earnings: { basic: number; hra: number; conveyance: number; special: number; otherAllowance: number }
  payableDays: number
  fullDays: number
  halfDays: number
  absentDays: number
  weekOffs: number
  leaves: number
  unpaidLeaves: number
  holidays: number
  workedHours: number
  overtimeHours: string | number
  notJoinedDays?: number
  missingPunchOutDays: number
  attendanceDeduction: number
  advanceDeduction: number
  fixedDeduction: number
  fixedDeductionLabel: string | null
  arrearsHeld: number
  arrearsPaid: number
  deductions: number
  netAmount: number
  status: string
}
type PayrollData = { canManage: boolean; month: string; daysInMonth: number; locked: boolean; rows: PayrollRow[] }
type Payslip = {
  month: string
  employee: { name: string; role: string; joiningDate: string | null }
  company: string
  attendance: Record<string, number | null>
  earnings: { label: string; amount: number }[]
  deductions: { label: string; amount: number }[]
  grossEarnings: number
  totalDeductions: number
  netPay: number
  finalizedAt: string
}

const NO_GROUP = '__none__'
const n = (v: unknown) => Number(v || 0)
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, (m || 1) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' })
}

function deductionParts(r: PayrollRow) {
  return [
    ['Attendance (absent / half / unpaid)', r.attendanceDeduction],
    ['Advance / loan EMI', r.advanceDeduction],
    [r.fixedDeductionLabel || 'Fixed deduction', r.fixedDeduction],
    ['Salary held (arrears)', r.arrearsHeld],
  ].filter(([, v]) => n(v) > 0) as [string, number][]
}

const ATT_LABELS: [string, string][] = [
  ['daysInMonth', 'Days in month'],
  ['payableDays', 'Payable days'],
  ['fullDays', 'Full days'],
  ['halfDays', 'Half days'],
  ['absentDays', 'Absent'],
  ['notJoinedDays', 'Before joining'],
  ['leaves', 'Paid leave'],
  ['unpaidLeaves', 'Unpaid leave'],
  ['weekOffs', 'Week offs'],
  ['holidays', 'Holidays'],
  ['overtime', 'Overtime (hrs)'],
]

function payslipHtml(p: Payslip) {
  const rows = (items: { label: string; amount: number }[]) =>
    items.map((i) => `<tr><td>${esc(i.label)}</td><td class="r">${esc(fmtMoney(i.amount))}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'
  const att = ATT_LABELS.filter(([k]) => p.attendance?.[k] !== null && p.attendance?.[k] !== undefined)
    .map(([k, l]) => `<div><span>${esc(l)}</span><b>${esc(p.attendance[k])}</b></div>`)
    .join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Payslip ${esc(p.employee?.name)} ${esc(p.month)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;color:#111;margin:32px;font-size:12px}h1{font-size:18px;margin:0}
.muted{color:#666}.head{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:16px}
.att{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:12px 0 16px}.att div{border:1px solid #ddd;border-radius:6px;padding:6px;display:flex;flex-direction:column}
.att span{font-size:10px;color:#666}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}table{width:100%;border-collapse:collapse}
th,td{border-bottom:1px solid #eee;padding:6px 4px;text-align:left}th{font-size:10px;text-transform:uppercase;color:#666}.r{text-align:right}
.net{margin-top:16px;padding:12px;border:2px solid #111;display:flex;justify-content:space-between;font-size:16px;font-weight:800}</style></head><body>
<div class="head"><div><h1>${esc(p.company)}</h1><div class="muted">Payslip for ${esc(monthLabel(p.month))}</div></div>
<div style="text-align:right"><b>${esc(p.employee?.name)}</b><div class="muted">${esc(p.employee?.role)}</div></div></div>
<div class="att">${att}</div>
<div class="cols"><table><thead><tr><th>Earnings</th><th class="r">Amount</th></tr></thead><tbody>${rows(p.earnings)}
<tr><th>Gross</th><th class="r">${esc(fmtMoney(p.grossEarnings))}</th></tr></tbody></table>
<table><thead><tr><th>Deductions</th><th class="r">Amount</th></tr></thead><tbody>${rows(p.deductions)}
<tr><th>Total</th><th class="r">${esc(fmtMoney(p.totalDeductions))}</th></tr></tbody></table></div>
<div class="net"><span>Net pay</span><span>${esc(fmtMoney(p.netPay))}</span></div>
<p class="muted">Computer-generated payslip. Finalised ${esc(p.finalizedAt ? new Date(p.finalizedAt).toLocaleDateString('en-IN') : '')}.</p>
</body></html>`
}

export default function PayrollRunTab() {
  const [month, setMonth] = useState(thisMonth)
  const [data, setData] = useState<PayrollData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'' | 'lock' | 'unlock' | 'bank'>('')
  const [group, setGroup] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [slip, setSlip] = useState<{ row: PayrollRow; data: Payslip | null; error: string } | null>(null)

  const load = useCallback(
    () =>
      fetchApi(`/api/v1/hr/payroll?month=${month}`)
        .then((res: PayrollData) => {
          setData({
            canManage: Boolean(res?.canManage),
            month: res?.month || month,
            daysInMonth: n(res?.daysInMonth) || 30,
            locked: Boolean(res?.locked),
            rows: res?.rows || [],
          })
          setLoadError('')
        })
        .catch((e) => {
          setLoadError(errMsg(e))
          setData(null)
        })
        .finally(() => setLoading(false)),
    [month]
  )

  useEffect(() => {
    load()
  }, [load])

  const groupNames = useMemo(() => {
    const s = new Set<string>()
    let none = false
    data?.rows.forEach((r) => (r.groupName ? s.add(r.groupName) : (none = true)))
    return { names: Array.from(s).sort(), none }
  }, [data])

  const rows = useMemo(() => {
    const all = data?.rows || []
    if (!group) return all
    return all.filter((r) => (group === NO_GROUP ? !r.groupName : r.groupName === group))
  }, [data, group])

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, r) => ({
          base: t.base + n(r.baseSalary),
          deductions: t.deductions + n(r.deductions),
          arrearsPaid: t.arrearsPaid + n(r.arrearsPaid),
          net: t.net + n(r.netAmount),
          payableDays: t.payableDays + n(r.payableDays),
          missing: t.missing + (n(r.missingPunchOutDays) > 0 ? 1 : 0),
        }),
        { base: 0, deductions: 0, arrearsPaid: 0, net: 0, payableDays: 0, missing: 0 }
      ),
    [rows]
  )

  const locked = Boolean(data?.locked)
  const canManage = Boolean(data?.canManage)

  const finalise = async () => {
    const warn = totals.missing ? `\n\n${totals.missing} employee(s) have days with a missing punch-out.` : ''
    if (!window.confirm(`Finalise and lock payroll for ${monthLabel(month)}?\nThe server recalculates every employee and the month is locked for edits.${warn}`)) return
    setBusy('lock')
    setError('')
    setNotice('')
    try {
      const res = await fetchApi('/api/v1/hr/payroll', { method: 'POST', body: JSON.stringify({ month }) })
      setNotice(`Payroll finalised${res?.count ? ` for ${res.count} employee(s)` : ''} and locked.`)
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const unlock = async () => {
    if (!window.confirm(`Unlock payroll for ${monthLabel(month)}? Attendance, roster and arrears for this month become editable again.`)) return
    setBusy('unlock')
    setError('')
    setNotice('')
    try {
      await fetchApi(`/api/v1/hr/payroll/lock?month=${month}`, { method: 'DELETE' })
      setNotice('Payroll unlocked.')
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const bankFile = async () => {
    setBusy('bank')
    setError('')
    try {
      const res = await fetchApi('/api/v1/hr/salary-structure')
      const bank = new Map<string, SalaryStructure>((res?.items || []).map((s: SalaryStructure) => [s.userId, s]))
      const payable = rows.filter((r) => n(r.netAmount) > 0)
      downloadCsv(
        `bank-transfer-${month}.csv`,
        ['Name', 'Account', 'IFSC', 'Net amount'],
        payable.map((r) => [r.fullName, bank.get(r.userId)?.bankAccount || '', bank.get(r.userId)?.bankIfsc || '', n(r.netAmount)])
      )
      const missing = payable.filter((r) => !bank.get(r.userId)?.bankAccount).length
      if (missing) setNotice(`Bank file downloaded. ${missing} employee(s) have no bank account on file.`)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy('')
    }
  }

  const openSlip = (row: PayrollRow) => {
    setSlip({ row, data: null, error: '' })
    fetchApi(`/api/v1/hr/payslip?month=${month}&userId=${encodeURIComponent(row.userId)}`)
      .then((p: Payslip) => setSlip((s) => (s && s.row.userId === row.userId ? { ...s, data: p } : s)))
      .catch((e) => setSlip((s) => (s && s.row.userId === row.userId ? { ...s, error: errMsg(e) } : s)))
  }

  const printSlip = (p: Payslip) => {
    const w = window.open('', '_blank', 'width=820,height=900')
    if (!w) return setError('Pop-up blocked — allow pop-ups to print the payslip.')
    w.document.open()
    w.document.write(payslipHtml(p))
    w.document.close()
    w.focus()
    setTimeout(() => w.print(), 250)
  }

  const COLS = 9

  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader>
          <div>
            <h2 className="text-lg font-black text-gray-900">Payroll run</h2>
            <p className="text-xs text-gray-500">Calculated from attendance, salary structure, advances and arrears.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              className={inputCls}
              value={month}
              onChange={(e) => {
                if (!e.target.value) return
                setLoading(true)
                setExpanded(null)
                setNotice('')
                setMonth(e.target.value)
              }}
              aria-label="Payroll month"
            />
            <select className={inputCls} value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Payroll group">
              <option value="">All groups</option>
              {groupNames.names.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
              {groupNames.none && <option value={NO_GROUP}>No group</option>}
            </select>
            <button
              className={btnGhost}
              onClick={bankFile}
              disabled={!locked || busy !== '' || rows.length === 0}
              title={locked ? 'Download bank transfer CSV' : 'Finalise & lock payroll first'}
            >
              {busy === 'bank' ? 'Preparing...' : 'Bank transfer file'}
            </button>
            {locked ? (
              <button className={btnReject} onClick={unlock} disabled={busy !== ''} title="Super Admin only">
                {busy === 'unlock' ? 'Unlocking...' : 'Unlock'}
              </button>
            ) : (
              canManage && (
                <button className={btnPrimary} onClick={finalise} disabled={busy !== '' || loading || (data?.rows.length ?? 0) === 0}>
                  {busy === 'lock' ? 'Finalising...' : 'Finalise & lock'}
                </button>
              )
            )}
          </div>
        </PanelHeader>

        {locked && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-2">
            <span aria-hidden>🔒</span>
            Payroll for {monthLabel(month)} is finalised and locked. Attendance, roster and arrears for this month can’t be changed.
          </div>
        )}
        {!locked && totals.missing > 0 && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs font-bold">
            {totals.missing} employee(s) have days with a missing punch-out — review attendance before finalising.
          </div>
        )}
        <ErrorBanner message={error} onClose={() => setError('')} />
        {notice && (
          <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-bold flex justify-between">
            <span>{notice}</span>
            <button className="cursor-pointer" onClick={() => setNotice('')}>Dismiss</button>
          </div>
        )}

        <div className="overflow-x-auto mt-2">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <Th>Employee</Th>
                <Th>Group</Th>
                <Th right>Days</Th>
                <Th right>Absent / Leave</Th>
                <Th right>OT hrs</Th>
                <Th right>Base</Th>
                <Th right>Deductions</Th>
                <Th right>Net pay</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <StateRow colSpan={COLS} kind="loading" text="Calculating payroll..." />
              ) : loadError ? (
                <StateRow colSpan={COLS} kind="error" text={loadError} />
              ) : rows.length === 0 ? (
                <StateRow colSpan={COLS} kind="empty" text="No employees for this month." />
              ) : (
                rows.map((r) => {
                  const parts = deductionParts(r)
                  const open = expanded === r.userId
                  return (
                    <React.Fragment key={r.userId}>
                      <tr className="hover:bg-gray-50/50">
                        <td className="px-6 py-3">
                          <div className="text-sm font-bold text-gray-900">{r.fullName}</div>
                          <div className="text-[10px] uppercase text-gray-400">
                            {r.empCode} · {r.role}
                          </div>
                          {n(r.missingPunchOutDays) > 0 && (
                            <span className="mt-1 inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-700 border border-amber-200">
                              ⚠ {r.missingPunchOutDays} missing punch-out
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3 text-xs text-gray-600">
                          {r.groupName || '—'}
                          {r.payType === 'hourly' && <div className="text-[10px] text-purple-600 font-bold">Hourly · {n(r.workedHours)}h</div>}
                        </td>
                        <td className="px-6 py-3 text-right text-xs font-bold text-emerald-700">
                          {n(r.payableDays)} / {data?.daysInMonth}
                        </td>
                        <td className="px-6 py-3 text-right text-xs text-gray-600">
                          <span className="text-rose-600 font-semibold">{n(r.absentDays)}</span> / {n(r.leaves)}
                          {n(r.unpaidLeaves) > 0 && <span className="text-rose-500"> (+{r.unpaidLeaves} LWP)</span>}
                          {n(r.notJoinedDays) > 0 && <div className="text-[10px] text-gray-400">{r.notJoinedDays} day(s) before joining</div>}
                        </td>
                        <td className="px-6 py-3 text-right text-xs text-gray-600">{typeof r.overtimeHours === 'string' ? r.overtimeHours : `${n(r.overtimeHours)}h`}</td>
                        <td className="px-6 py-3 text-right text-xs font-semibold text-gray-700">{fmtMoney(r.baseSalary)}</td>
                        <td className="px-6 py-3 text-right">
                          <button
                            className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                            onClick={() => setExpanded(open ? null : r.userId)}
                            title={parts.map(([l, v]) => `${l}: ${fmtMoney(v)}`).join('\n') || 'No deductions'}
                            aria-expanded={open}
                          >
                            {fmtMoney(r.deductions)} {open ? '▴' : '▾'}
                          </button>
                        </td>
                        <td className="px-6 py-3 text-right text-sm font-black text-gray-900">{fmtMoney(r.netAmount)}</td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <button className={btnGhost} onClick={() => openSlip(r)} disabled={!locked && r.status !== 'Finalized'} title={locked || r.status === 'Finalized' ? '' : 'Available once finalised'}>
                            View payslip
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-gray-50/70">
                          <td colSpan={COLS} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                              <div>
                                <div className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1">Earnings</div>
                                {(
                                  [
                                    ['Basic', r.earnings?.basic],
                                    ['HRA', r.earnings?.hra],
                                    ['Conveyance', r.earnings?.conveyance],
                                    ['Special', r.earnings?.special],
                                    ['Other allowance', r.earnings?.otherAllowance],
                                    ['Arrears paid', r.arrearsPaid],
                                  ] as [string, number][]
                                )
                                  .filter(([, v]) => n(v) > 0)
                                  .map(([l, v]) => (
                                    <div key={l} className="flex justify-between"><span className="text-gray-600">{l}</span><span className="font-semibold">{fmtMoney(v)}</span></div>
                                  ))}
                              </div>
                              <div>
                                <div className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1">Deductions</div>
                                {parts.length === 0 ? (
                                  <div className="text-gray-400">None</div>
                                ) : (
                                  parts.map(([l, v]) => (
                                    <div key={l} className="flex justify-between"><span className="text-gray-600">{l}</span><span className="font-semibold text-rose-600">{fmtMoney(v)}</span></div>
                                  ))
                                )}
                              </div>
                              <div>
                                <div className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1">Attendance</div>
                                <div className="grid grid-cols-2 gap-x-3 text-gray-600">
                                  <span>Full days: <b>{n(r.fullDays)}</b></span>
                                  <span>Half days: <b>{n(r.halfDays)}</b></span>
                                  <span>Week offs: <b>{n(r.weekOffs)}</b></span>
                                  <span>Holidays: <b>{n(r.holidays)}</b></span>
                                  <span>Worked hrs: <b>{n(r.workedHours)}</b></span>
                                  <span>Status: <b>{r.status}</b></span>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
            {!loading && !loadError && rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50">
                  <td className="px-6 py-3 text-xs font-black uppercase text-gray-500" colSpan={2}>
                    Total · {rows.length} employee(s)
                  </td>
                  <td className="px-6 py-3 text-right text-xs font-bold text-gray-700">{totals.payableDays}</td>
                  <td colSpan={2} />
                  <td className="px-6 py-3 text-right text-xs font-black text-gray-800">{fmtMoney(totals.base)}</td>
                  <td className="px-6 py-3 text-right text-xs font-black text-rose-600">{fmtMoney(totals.deductions)}</td>
                  <td className="px-6 py-3 text-right text-sm font-black text-gray-900">{fmtMoney(totals.net)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Panel>

      {slip && (
        <Modal title={`Payslip — ${slip.row.fullName}`} onClose={() => setSlip(null)}>
          {!slip.data && !slip.error && <p className="text-sm text-gray-500 py-6 text-center">Loading payslip...</p>}
          {slip.error && <p className="text-sm text-rose-600 py-6 text-center font-semibold">{slip.error}</p>}
          {slip.data && (
            <div className="space-y-3 text-xs max-h-[65vh] overflow-y-auto">
              <div className="flex justify-between border-b border-gray-200 pb-2">
                <div>
                  <div className="font-black text-gray-900">{slip.data.company}</div>
                  <div className="text-gray-500">{monthLabel(slip.data.month)}</div>
                </div>
                <div className="text-right">
                  <div className="font-bold">{slip.data.employee?.name}</div>
                  <div className="text-gray-500">{slip.data.employee?.role}</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {ATT_LABELS.filter(([k]) => slip.data?.attendance?.[k] !== null && slip.data?.attendance?.[k] !== undefined).map(([k, l]) => (
                  <div key={k} className="border border-gray-100 rounded-lg px-2 py-1">
                    <div className="text-[9px] uppercase text-gray-400 font-bold">{l}</div>
                    <div className="font-black">{slip.data?.attendance[k]}</div>
                  </div>
                ))}
              </div>
              {(
                [
                  ['Earnings', slip.data.earnings, slip.data.grossEarnings, 'text-gray-900'],
                  ['Deductions', slip.data.deductions, slip.data.totalDeductions, 'text-rose-600'],
                ] as [string, { label: string; amount: number }[], number, string][]
              ).map(([title, list, total, cls]) => (
                <div key={title}>
                  <div className="text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1">{title}</div>
                  {list.length === 0 && <div className="text-gray-400">None</div>}
                  {list.map((i) => (
                    <div key={i.label} className="flex justify-between py-0.5"><span className="text-gray-600">{i.label}</span><span className={`font-semibold ${cls}`}>{fmtMoney(i.amount)}</span></div>
                  ))}
                  <div className="flex justify-between border-t border-gray-100 mt-1 pt-1 font-black"><span>Total</span><span className={cls}>{fmtMoney(total)}</span></div>
                </div>
              ))}
              <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-900 text-white">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">Net pay</span>
                <span className="text-lg font-black">{fmtMoney(slip.data.netPay)}</span>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={() => setSlip(null)}>Close</button>
            {slip.data && (
              <button className={btnDark} onClick={() => slip.data && printSlip(slip.data)}>Print</button>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
