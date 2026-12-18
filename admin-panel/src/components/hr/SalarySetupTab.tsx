'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchApi } from '@/lib/api'
import {
  Panel, PanelHeader, Th, StateRow, Modal, Field,
  inputCls, btnPrimary, btnGhost, fmtMoney, errMsg,
} from './hrUi'

export type PayrollGroup = { id: string; name: string; payType: 'monthly' | 'hourly'; description: string | null; employees: number }
export type SalaryStructure = {
  userId: string
  fullName: string
  role: string
  groupId: string | null
  basic: number
  hra: number
  conveyance: number
  special: number
  otherAllowance: number
  fixedDeduction: number
  fixedDeductionLabel: string | null
  hourlyRate: number
  gross: number
  bankAccount: string | null
  bankIfsc: string | null
}

const AMOUNT_FIELDS = [
  ['basic', 'Basic'],
  ['hra', 'HRA'],
  ['conveyance', 'Conveyance'],
  ['special', 'Special allowance'],
  ['otherAllowance', 'Other allowance'],
] as const

type GroupForm = { id: string; name: string; payType: 'monthly' | 'hourly'; description: string }
type SalaryForm = {
  userId: string
  fullName: string
  groupId: string
  basic: string
  hra: string
  conveyance: string
  special: string
  otherAllowance: string
  fixedDeduction: string
  fixedDeductionLabel: string
  hourlyRate: string
  bankAccountMasked: string
  bankAccount: string
  bankIfsc: string
}

const num = (v: string) => Math.max(0, Number(v) || 0)

export default function SalarySetupTab() {
  const [groups, setGroups] = useState<PayrollGroup[]>([])
  const [items, setItems] = useState<SalaryStructure[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [groupForm, setGroupForm] = useState<GroupForm | null>(null)
  const [salaryForm, setSalaryForm] = useState<SalaryForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const load = useCallback(
    () =>
      Promise.all([fetchApi('/api/v1/hr/payroll-groups'), fetchApi('/api/v1/hr/salary-structure')])
        .then(([g, s]) => {
          setGroups(g?.items || [])
          setItems(s?.items || [])
          setLoadError('')
        })
        .catch((e) => setLoadError(errMsg(e)))
        .finally(() => setLoading(false)),
    []
  )

  useEffect(() => {
    load()
  }, [load])

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? items.filter((i) => `${i.fullName} ${i.role}`.toLowerCase().includes(q)) : items
  }, [items, search])
  const totalGross = filtered.reduce((s, i) => s + Number(i.gross || 0), 0)

  const saveGroup = async () => {
    if (!groupForm) return
    if (!groupForm.name.trim()) return setFormError('Group name is required')
    setSaving(true)
    setFormError('')
    try {
      await fetchApi('/api/v1/hr/payroll-groups', {
        method: 'POST',
        body: JSON.stringify({
          ...(groupForm.id ? { id: groupForm.id } : {}),
          name: groupForm.name.trim(),
          payType: groupForm.payType,
          description: groupForm.description.trim(),
        }),
      })
      setGroupForm(null)
      await load()
    } catch (e) {
      setFormError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const openSalary = (i: SalaryStructure) => {
    setFormError('')
    setSalaryForm({
      userId: i.userId,
      fullName: i.fullName,
      groupId: i.groupId || '',
      basic: String(i.basic || 0),
      hra: String(i.hra || 0),
      conveyance: String(i.conveyance || 0),
      special: String(i.special || 0),
      otherAllowance: String(i.otherAllowance || 0),
      fixedDeduction: String(i.fixedDeduction || 0),
      fixedDeductionLabel: i.fixedDeductionLabel || '',
      hourlyRate: String(i.hourlyRate || 0),
      bankAccountMasked: i.bankAccount || '',
      bankAccount: '',
      bankIfsc: i.bankIfsc || '',
    })
  }

  const liveGross = salaryForm ? AMOUNT_FIELDS.reduce((s, [k]) => s + num(salaryForm[k]), 0) : 0
  const isHourly = salaryForm ? groupById.get(salaryForm.groupId)?.payType === 'hourly' : false

  const saveSalary = async () => {
    if (!salaryForm) return
    const acc = salaryForm.bankAccount.replace(/\s/g, '')
    if (acc && !/^\d{6,18}$/.test(acc)) return setFormError('Bank account must be 6–18 digits')
    const ifsc = salaryForm.bankIfsc.trim().toUpperCase()
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return setFormError('IFSC looks wrong (e.g. HDFC0001234)')
    setSaving(true)
    setFormError('')
    try {
      await fetchApi('/api/v1/hr/salary-structure', {
        method: 'PUT',
        body: JSON.stringify({
          userId: salaryForm.userId,
          groupId: salaryForm.groupId || null,
          basic: num(salaryForm.basic),
          hra: num(salaryForm.hra),
          conveyance: num(salaryForm.conveyance),
          special: num(salaryForm.special),
          otherAllowance: num(salaryForm.otherAllowance),
          fixedDeduction: num(salaryForm.fixedDeduction),
          fixedDeductionLabel: salaryForm.fixedDeductionLabel.trim(),
          hourlyRate: num(salaryForm.hourlyRate),
          ...(acc ? { bankAccount: acc } : {}),
          bankIfsc: ifsc,
        }),
      })
      setSalaryForm(null)
      await load()
    } catch (e) {
      setFormError(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const formErr = formError && <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">{formError}</div>

  return (
    <div className="space-y-6">
      {/* Payroll groups */}
      <Panel>
        <PanelHeader>
          <div>
            <h2 className="text-lg font-black text-gray-900">Payroll groups</h2>
            <p className="text-xs text-gray-500">Group employees by how they are paid — monthly salary or hourly.</p>
          </div>
          <button
            className={btnPrimary}
            onClick={() => {
              setFormError('')
              setGroupForm({ id: '', name: '', payType: 'monthly', description: '' })
            }}
          >
            + Add group
          </button>
        </PanelHeader>
        <div className="p-4 sm:p-6">
          {loading ? (
            <p className="text-sm text-gray-500 text-center py-6">Loading groups...</p>
          ) : loadError ? (
            <p className="text-sm text-rose-600 text-center py-6">{loadError}</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">No payroll groups yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {groups.map((g) => (
                <div key={g.id} className="border border-gray-100 rounded-2xl p-4 bg-gray-50/50 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-black text-gray-900">{g.name}</div>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${g.payType === 'hourly' ? 'bg-purple-50 text-purple-700 border-purple-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                      {g.payType}
                    </span>
                  </div>
                  {g.description && <p className="text-[11px] text-gray-500">{g.description}</p>}
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-gray-600">{g.employees} employee(s)</span>
                    <button
                      className={btnGhost}
                      onClick={() => {
                        setFormError('')
                        setGroupForm({ id: g.id, name: g.name, payType: g.payType, description: g.description || '' })
                      }}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>

      {/* Salary structure */}
      <Panel>
        <PanelHeader>
          <div>
            <h2 className="text-lg font-black text-gray-900">Salary structure</h2>
            <p className="text-xs text-gray-500">
              Monthly gross of listed employees: <span className="font-black text-gray-900">{fmtMoney(totalGross)}</span>
            </p>
          </div>
          <input className={inputCls} placeholder="Search employee" value={search} onChange={(e) => setSearch(e.target.value)} />
        </PanelHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100">
                <Th>Employee</Th>
                <Th>Group</Th>
                <Th right>Basic</Th>
                <Th right>Allowances</Th>
                <Th right>Fixed deduction</Th>
                <Th right>Gross</Th>
                <Th>Bank</Th>
                <Th right>Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <StateRow colSpan={8} kind="loading" text="Loading salary structures..." />
              ) : loadError ? (
                <StateRow colSpan={8} kind="error" text={loadError} />
              ) : filtered.length === 0 ? (
                <StateRow colSpan={8} kind="empty" text={search ? 'No employees match your search.' : 'No employees found.'} />
              ) : (
                filtered.map((i) => {
                  const g = i.groupId ? groupById.get(i.groupId) : undefined
                  const allowances = Number(i.hra || 0) + Number(i.conveyance || 0) + Number(i.special || 0) + Number(i.otherAllowance || 0)
                  return (
                    <tr key={i.userId} className="hover:bg-gray-50/50">
                      <td className="px-6 py-3">
                        <div className="text-sm font-bold text-gray-900">{i.fullName}</div>
                        <div className="text-[10px] uppercase text-gray-400">{i.role}</div>
                      </td>
                      <td className="px-6 py-3 text-xs font-semibold text-gray-700">
                        {g ? `${g.name}${g.payType === 'hourly' ? ` · ${fmtMoney(i.hourlyRate)}/hr` : ''}` : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="px-6 py-3 text-right text-xs font-semibold text-gray-700">{fmtMoney(i.basic)}</td>
                      <td className="px-6 py-3 text-right text-xs text-gray-600">{fmtMoney(allowances)}</td>
                      <td className="px-6 py-3 text-right text-xs text-rose-600">
                        {i.fixedDeduction ? `${fmtMoney(i.fixedDeduction)}${i.fixedDeductionLabel ? ` (${i.fixedDeductionLabel})` : ''}` : '—'}
                      </td>
                      <td className="px-6 py-3 text-right text-sm font-black text-gray-900">{fmtMoney(i.gross)}</td>
                      <td className="px-6 py-3 text-[11px] text-gray-600">
                        {i.bankAccount ? (
                          <>
                            <div className="font-mono">{i.bankAccount}</div>
                            <div className="text-gray-400">{i.bankIfsc}</div>
                          </>
                        ) : (
                          <span className="text-amber-600 font-bold">Not set</span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button className={btnGhost} onClick={() => openSalary(i)}>Edit</button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {groupForm && (
        <Modal title={groupForm.id ? 'Edit payroll group' : 'Add payroll group'} onClose={() => !saving && setGroupForm(null)}>
          {formErr}
          <Field label="Name">
            <input className={`${inputCls} w-full`} value={groupForm.name} onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })} placeholder="e.g. Workshop staff" />
          </Field>
          <Field label="Pay type">
            <select className={`${inputCls} w-full`} value={groupForm.payType} onChange={(e) => setGroupForm({ ...groupForm, payType: e.target.value as 'monthly' | 'hourly' })}>
              <option value="monthly">Monthly</option>
              <option value="hourly">Hourly</option>
            </select>
          </Field>
          <Field label="Description">
            <textarea className={`${inputCls} w-full`} rows={2} value={groupForm.description} onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={() => setGroupForm(null)} disabled={saving}>Cancel</button>
            <button className={btnPrimary} onClick={saveGroup} disabled={saving}>{saving ? 'Saving...' : 'Save group'}</button>
          </div>
        </Modal>
      )}

      {salaryForm && (
        <Modal title={`Salary — ${salaryForm.fullName}`} onClose={() => !saving && setSalaryForm(null)}>
          <div className="max-h-[70vh] overflow-y-auto space-y-3 pr-1">
            {formErr}
            <Field label="Payroll group">
              <select className={`${inputCls} w-full`} value={salaryForm.groupId} onChange={(e) => setSalaryForm({ ...salaryForm, groupId: e.target.value })}>
                <option value="">— None —</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name} ({g.payType})</option>
                ))}
              </select>
            </Field>
            {isHourly && (
              <Field label="Hourly rate (₹)">
                <input type="number" min={0} className={`${inputCls} w-full`} value={salaryForm.hourlyRate} onChange={(e) => setSalaryForm({ ...salaryForm, hourlyRate: e.target.value })} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              {AMOUNT_FIELDS.map(([k, label]) => (
                <Field key={k} label={`${label} (₹)`}>
                  <input type="number" min={0} className={`${inputCls} w-full`} value={salaryForm[k]} onChange={(e) => setSalaryForm({ ...salaryForm, [k]: e.target.value })} />
                </Field>
              ))}
              <Field label="Fixed deduction (₹)">
                <input type="number" min={0} className={`${inputCls} w-full`} value={salaryForm.fixedDeduction} onChange={(e) => setSalaryForm({ ...salaryForm, fixedDeduction: e.target.value })} />
              </Field>
              <Field label="Deduction label">
                <input className={`${inputCls} w-full`} placeholder="e.g. PF / PT" value={salaryForm.fixedDeductionLabel} onChange={(e) => setSalaryForm({ ...salaryForm, fixedDeductionLabel: e.target.value })} />
              </Field>
            </div>
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-slate-900 text-white">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">Monthly gross</span>
              <span className="text-lg font-black">{fmtMoney(liveGross)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bank account">
                <input
                  className={`${inputCls} w-full font-mono`}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={salaryForm.bankAccountMasked || 'Account number'}
                  value={salaryForm.bankAccount}
                  onChange={(e) => setSalaryForm({ ...salaryForm, bankAccount: e.target.value })}
                />
              </Field>
              <Field label="IFSC">
                <input className={`${inputCls} w-full font-mono uppercase`} value={salaryForm.bankIfsc} onChange={(e) => setSalaryForm({ ...salaryForm, bankIfsc: e.target.value })} />
              </Field>
            </div>
            {salaryForm.bankAccountMasked && <p className="text-[10px] text-gray-400">Leave the account blank to keep the saved one.</p>}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={() => setSalaryForm(null)} disabled={saving}>Cancel</button>
            <button className={btnPrimary} onClick={saveSalary} disabled={saving}>{saving ? 'Saving...' : 'Save salary'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
