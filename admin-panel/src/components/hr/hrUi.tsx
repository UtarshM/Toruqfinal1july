'use client'

import React from 'react'

export const fmtMoney = (n: number | null | undefined) =>
  `₹${Number(n || 0).toLocaleString('en-IN')}`

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const inputCls =
  'px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'

export const btnPrimary =
  'px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
export const btnDark =
  'px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-black transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
export const btnApprove =
  'px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-[11px] font-bold hover:bg-emerald-700 transition-all cursor-pointer disabled:opacity-50'
export const btnReject =
  'px-3 py-1.5 bg-white text-rose-600 border border-rose-200 rounded-xl text-[11px] font-bold hover:bg-rose-50 transition-all cursor-pointer disabled:opacity-50'
export const btnGhost =
  'px-3 py-1.5 bg-white text-gray-700 border border-gray-200 rounded-xl text-[11px] font-bold hover:bg-gray-100 transition-all cursor-pointer disabled:opacity-50'

export function Panel({ children }: { children: React.ReactNode }) {
  return <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">{children}</div>
}

export function PanelHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gray-50/50">
      {children}
    </div>
  )
}

export function Th({ children, right }: { children?: React.ReactNode; right?: boolean }) {
  return (
    <th className={`px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider ${right ? 'text-right' : ''}`}>
      {children}
    </th>
  )
}

export function StateRow({ colSpan, kind, text }: { colSpan: number; kind: 'loading' | 'empty' | 'error'; text: string }) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className={`px-6 py-12 text-center text-sm font-medium ${
          kind === 'error' ? 'text-rose-600' : kind === 'loading' ? 'text-gray-500' : 'text-gray-400'
        }`}
      >
        {text}
      </td>
    </tr>
  )
}

export function ErrorBanner({ message, onClose }: { message: string; onClose?: () => void }) {
  if (!message) return null
  return (
    <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold flex items-center justify-between gap-3">
      <span>{message}</span>
      {onClose && (
        <button onClick={onClose} className="text-rose-500 hover:text-rose-700 cursor-pointer">
          Dismiss
        </button>
      )}
    </div>
  )
}

export function FilterChips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto">
      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider shrink-0 mr-1">Status:</span>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 ${
            value === o.value
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase()
  return (
    <span
      className={`px-3 py-1 border rounded-full text-[10px] font-black uppercase tracking-wider inline-block ${
        STATUS_STYLES[s] || 'bg-gray-50 text-gray-600 border-gray-200'
      }`}
    >
      {s || 'unknown'}
    </span>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-3xl shadow-xl w-full max-w-md p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto overscroll-contain"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 cursor-pointer text-sm font-bold" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">{label}</span>
      {children}
    </label>
  )
}
