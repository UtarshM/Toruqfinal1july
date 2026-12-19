"use client"

import React from 'react'

export type HisabBucket = { cash: number; online: number; other: number; total: number }
export type HisabSummary = {
  date: string
  opening: HisabBucket
  income: HisabBucket
  expense: HisabBucket
  closing: HisabBucket
  byStaff?: HisabStaffRow[]
}
export type HisabStaffRow = {
  staffName: string
  staffUserId: string | null
  unassigned?: boolean
  income: HisabBucket
  expense: HisabBucket
  net: number
}

export const inr = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const CARDS: { key: 'opening' | 'income' | 'expense' | 'closing'; label: string; color: string }[] = [
  { key: 'opening', label: 'Opening (carried forward)', color: 'text-slate-900' },
  { key: 'income', label: 'Total Income', color: 'text-emerald-600' },
  { key: 'expense', label: 'Total Expense', color: 'text-rose-600' },
  { key: 'closing', label: 'Net Balance Now', color: 'text-[#002FA7]' },
]

export default function HisabSummaryCards({ summary, loading }: { summary: HisabSummary | null; loading?: boolean }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {CARDS.map(({ key, label, color }) => {
        const b = summary?.[key]
        return (
          <div key={key} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{label}</div>
            <div className={`text-2xl font-black mt-1 ${color}`}>{loading || !b ? '—' : inr(b.total)}</div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-50 rounded-lg px-2 py-1.5">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Cash</div>
                <div className="font-black text-slate-900">{b ? inr(b.cash) : '—'}</div>
              </div>
              <div className="bg-slate-50 rounded-lg px-2 py-1.5">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Online</div>
                <div className="font-black text-slate-900">{b ? inr(b.online) : '—'}</div>
              </div>
            </div>
            {b && b.other !== 0 && (
              <div className="mt-1.5 text-[11px] text-slate-500 font-semibold">Other: {inr(b.other)}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}
