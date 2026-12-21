"use client"

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Download, ExternalLink, FileText, X } from 'lucide-react'
import AdminLayout from '@/components/layout/AdminLayout'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'
import { Question, displayAnswer, hasOptions, isEmpty } from '@/lib/form-logic'
import { fileNameOf, openFile } from '@/lib/private-upload'

type Q = Pick<Question, 'id' | 'type' | 'title'> & Partial<Question>

const sentAt = (v: string) =>
  `${formatDateDMY(v)} ${new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`

/** Responses of one form: list, one response, summary and Excel. Staff see only their own. */
export default function ResponsesPage() {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<{ title: string; questions: Q[]; responses: any[] } | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'list' | 'summary'>('list')
  const [open, setOpen] = useState<any>(null)

  useEffect(() => {
    const mine = new URLSearchParams(window.location.search).get('mine') === '1' ? '?mine=1' : ''
    fetchApi(`/api/v1/forms/${id}/responses${mine}`).then(setData).catch((e) => setError(e.message))
  }, [id])

  /** Current questions plus any that were removed later but still have answers. */
  const columns = useMemo<Q[]>(() => {
    if (!data) return []
    const all = new Map<string, Q>()
    for (const q of data.questions) if (q.type !== 'section') all.set(q.id, q)
    for (const r of data.responses) for (const q of r.questions) if (!all.has(q.id)) all.set(q.id, q)
    return [...all.values()]
  }, [data])

  const exportExcel = async () => {
    const XLSX = await import('xlsx')
    const rows = data!.responses.map((r) => [
      sentAt(r.createdAt), r.userName, r.userRole,
      ...columns.map((q) => {
        const v = r.answers[q.id]
        const type = r.questions.find((x: Q) => x.id === q.id)?.type || q.type
        if (type === 'file') return (v || []).map(fileNameOf).join(', ')
        return type === 'number' && v ? Number(v) : displayAnswer(type, v)
      }),
    ])
    const sheet = XLSX.utils.aoa_to_sheet([['Sent on', 'Name', 'Role', ...columns.map((q) => q.title)], ...rows])
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, 'Responses')
    XLSX.writeFile(book, `${data!.title.replace(/[^\w -]+/g, '').trim().slice(0, 60) || 'form'} responses.xlsx`)
  }

  return (
    <AdminLayout>
      <Link href="/forms" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-900">
        <ArrowLeft size={16} /> All forms
      </Link>
      {!data ? (
        <p className="p-10 text-center text-sm text-gray-500">{error || 'Loading…'}</p>
      ) : (
        <>
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 break-words">{data.title}</h1>
              <p className="text-sm text-gray-500 mt-1">{data.responses.length} response{data.responses.length === 1 ? '' : 's'}</p>
            </div>
            {data.responses.length > 0 && (
              <button onClick={exportExcel} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-sm font-semibold text-gray-700 cursor-pointer">
                <Download size={16} /> Excel
              </button>
            )}
          </div>

          {data.responses.length === 0 ? (
            <p className="mt-6 bg-white border border-gray-200 rounded-2xl p-12 text-center text-sm text-gray-500">No responses yet.</p>
          ) : (
            <>
              <div role="tablist" className="mt-5 inline-flex p-1 bg-gray-100 rounded-xl">
                {(['list', 'summary'] as const).map((t) => (
                  <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    className={`px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${tab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600'}`}>
                    {t === 'list' ? 'Responses' : 'Summary'}
                  </button>
                ))}
              </div>

              {tab === 'list' ? (
                <div className="mt-4 bg-white border border-gray-200 rounded-2xl overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 text-xs font-semibold text-gray-600">
                      <tr>
                        <th className="px-4 py-3 whitespace-nowrap">Sent on</th>
                        <th className="px-4 py-3">Name</th>
                        {columns.slice(0, 4).map((q) => <th key={q.id} className="px-4 py-3 max-w-52 truncate">{q.title}</th>)}
                        <th className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {data.responses.map((r) => (
                        <tr key={r.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 whitespace-nowrap text-gray-600">{sentAt(r.createdAt)}</td>
                          <td className="px-4 py-3 font-semibold text-gray-900">{r.userName}</td>
                          {columns.slice(0, 4).map((q) => <td key={q.id} className="px-4 py-3 max-w-52 truncate text-gray-700">{displayAnswer(q.type, r.answers[q.id]) || '—'}</td>)}
                          <td className="px-4 py-3 text-right"><button onClick={() => setOpen(r)} className="text-xs font-bold text-blue-700 hover:underline cursor-pointer">Open</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {columns.map((q) => <Summary key={q.id} q={q} values={data.responses.map((r) => r.answers[q.id]).filter((v) => !isEmpty(v))} />)}
                </div>
              )}
            </>
          )}
        </>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60">
          <div role="dialog" aria-modal="true" aria-label={`Response from ${open.userName}`} className="bg-white rounded-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-gray-200 flex items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-gray-900">{open.userName}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{open.userRole} · {sentAt(open.createdAt)}</p>
              </div>
              <button onClick={() => setOpen(null)} aria-label="Close" className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 cursor-pointer"><X size={20} /></button>
            </div>
            <dl className="p-5 space-y-4 overflow-y-auto overscroll-contain">
              {open.questions.map((q: Q) => (
                <div key={q.id}>
                  <dt className="text-xs font-semibold text-gray-500">{q.title}</dt>
                  <dd className="mt-1 text-sm text-gray-900 whitespace-pre-line break-words">
                    {q.type === 'file' && open.answers[q.id]
                      ? open.answers[q.id].map((ref: string) => (
                          <button key={ref} onClick={() => openFile(ref)} className="flex max-w-full items-center gap-1.5 text-blue-700 font-semibold hover:underline cursor-pointer">
                            <FileText size={14} className="shrink-0" /><span className="truncate">{fileNameOf(ref)}</span><ExternalLink size={12} className="shrink-0" />
                          </button>
                        ))
                      : displayAnswer(q.type, open.answers[q.id]) || <span className="text-gray-400">Not answered</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}

/** Counts for choices, average for numbers and ratings, latest answers for the rest. */
function Summary({ q, values }: { q: Q; values: (string | string[])[] }) {
  const counted = hasOptions(q.type) || q.type === 'yesno' || q.type === 'rating'
  const counts = new Map<string, number>()
  if (counted) {
    const order = q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'rating' ? Array.from({ length: q.maxRating || 5 }, (_, i) => String(i + 1)) : q.options || []
    order.forEach((o) => counts.set(o, 0))
    values.flat().forEach((v) => counts.set(v, (counts.get(v) || 0) + 1))
  }
  const nums = q.type === 'number' || q.type === 'rating' ? values.map(Number).filter(Number.isFinite) : []
  const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 })

  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-5 min-w-0">
      <h2 className="text-sm font-bold text-gray-900 break-words">{q.title}</h2>
      <p className="text-xs text-gray-500 mt-0.5">
        {values.length} answered
        {nums.length > 0 && ` · average ${fmt(nums.reduce((a, b) => a + b, 0) / nums.length)}`}
        {q.type === 'number' && nums.length > 0 && ` · total ${fmt(nums.reduce((a, b) => a + b, 0))}`}
      </p>
      {counted ? (
        <ul className="mt-3 space-y-2">
          {[...counts].map(([label, n]) => (
            <li key={label} className="text-xs text-gray-700">
              <span className="flex justify-between gap-3"><span className="truncate">{label}</span><span className="font-semibold tabular-nums">{n}</span></span>
              <span className="mt-1 block h-2 bg-gray-100 rounded-full overflow-hidden">
                <span className="block h-full bg-blue-500 rounded-full" style={{ width: `${values.length ? (n / values.length) * 100 : 0}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm text-gray-700">
          {values.slice(0, 5).map((v, i) => <li key={i} className="truncate">{displayAnswer(q.type, v)}</li>)}
          {values.length > 5 && <li className="text-xs text-gray-500">and {values.length - 5} more in Responses</li>}
        </ul>
      )}
    </section>
  )
}
