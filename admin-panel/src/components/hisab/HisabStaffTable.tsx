"use client"

import React from 'react'
import { Users, X } from 'lucide-react'
import { HisabStaffRow, inr } from './HisabSummaryCards'

/** Value for the list API's ?staff= filter that selects this row's entries. */
export const staffFilterKey = (r: HisabStaffRow) =>
  r.unassigned ? '__none__' : r.staffUserId || r.staffName

interface Props {
  rows: HisabStaffRow[]
  activeKey: string
  onSelect: (key: string, label: string) => void
  onClear: () => void
}

/** "Staff-wise" day totals. Clicking a row filters the day's list by that staff. */
export default function HisabStaffTable({ rows, activeKey, onSelect, onClear }: Props) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <Users size={16} className="text-[#002FA7]" /> Staff-wise
        </h2>
        {activeKey && (
          <button
            type="button"
            onClick={onClear}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <X size={12} /> Show all staff
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400 font-bold">No entries for this date.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase">
                <th className="py-2.5 px-4">Staff</th>
                <th className="py-2.5 px-4 text-right">Income (Cash / Online)</th>
                <th className="py-2.5 px-4 text-right">Expense (Cash / Online)</th>
                <th className="py-2.5 px-4 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const key = staffFilterKey(r)
                const active = key === activeKey
                return (
                  <tr
                    key={key}
                    onClick={() => (active ? onClear() : onSelect(key, r.staffName))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        if (active) onClear()
                        else onSelect(key, r.staffName)
                      }
                    }}
                    tabIndex={0}
                    aria-pressed={active}
                    title={active ? 'Show all staff' : `Show only ${r.staffName}'s entries`}
                    className={`cursor-pointer ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                  >
                    <td className={`py-2.5 px-4 font-bold ${r.unassigned ? 'text-slate-400 italic' : 'text-slate-800'}`}>
                      {r.staffName}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="font-black text-emerald-600">{inr(r.income.total)}</div>
                      <div className="text-[10px] text-slate-500">
                        {inr(r.income.cash)} / {inr(r.income.online)}
                        {r.income.other ? ` · Other ${inr(r.income.other)}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="font-black text-rose-600">{inr(r.expense.total)}</div>
                      <div className="text-[10px] text-slate-500">
                        {inr(r.expense.cash)} / {inr(r.expense.online)}
                        {r.expense.other ? ` · Other ${inr(r.expense.other)}` : ''}
                      </div>
                    </td>
                    <td className={`py-2.5 px-4 text-right font-black ${r.net < 0 ? 'text-rose-600' : 'text-[#002FA7]'}`}>
                      {inr(r.net)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
