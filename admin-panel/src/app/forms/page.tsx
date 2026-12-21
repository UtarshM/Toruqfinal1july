"use client"

import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ClipboardList, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import AdminLayout from '@/components/layout/AdminLayout'
import { fetchApi } from '@/lib/api'
import { formatDateDMY } from '@/lib/date-format'

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-gray-100 text-gray-700' },
  published: { label: 'Open', cls: 'bg-emerald-50 text-emerald-700' },
  closed: { label: 'Closed', cls: 'bg-rose-50 text-rose-700' },
}
const LINK = 'px-3 py-2 rounded-lg text-xs font-bold cursor-pointer'

export default function FormsPage() {
  const [data, setData] = useState<{ canManage: boolean; forms: any[] } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(
    () => fetchApi('/api/v1/forms').then((d) => { setData(d); setError('') }).catch((e) => setError(e.message)),
    []
  )
  useEffect(() => { load() }, [load])

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id)
    try {
      await action()
      await load()
    } catch (e: any) {
      alert(e.message || 'Something went wrong')
    } finally {
      setBusy('')
    }
  }

  const setStatus = (f: any, status: string) =>
    run(f.id, () => fetchApi(`/api/v1/forms/${f.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, 1))

  const duplicate = (f: any) =>
    run(f.id, async () => {
      const { title, description, roles, questions, oneResponse } = await fetchApi(`/api/v1/forms/${f.id}`)
      await fetchApi('/api/v1/forms', {
        method: 'POST',
        body: JSON.stringify({ title: `${title} (copy)`, description, roles, questions, oneResponse, status: 'draft' }),
      }, 1)
    })

  const remove = (f: any) => {
    const kept = f.responseCount ? ` Its ${f.responseCount} response(s) will no longer be visible.` : ''
    if (confirm(`Delete "${f.title}"?${kept}`)) run(f.id, () => fetchApi(`/api/v1/forms/${f.id}`, { method: 'DELETE' }, 1))
  }

  return (
    <AdminLayout>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Forms</h1>
          <p className="text-sm text-gray-500 mt-1">
            {data?.canManage ? 'Make forms, choose who fills them and see the responses.' : 'Forms for you to fill, and the ones you have sent.'}
          </p>
        </div>
        {data?.canManage && (
          <Link href="/forms/new/edit" className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold">
            <Plus size={16} /> New form
          </Link>
        )}
      </div>

      {error ? (
        <p className="mt-10 text-center text-sm text-rose-600">{error} <button onClick={load} className="font-bold underline cursor-pointer">Try again</button></p>
      ) : !data ? (
        <p className="mt-10 text-center text-sm text-gray-500">Loading…</p>
      ) : !data.forms.length ? (
        <div className="mt-6 bg-white border border-gray-200 rounded-2xl p-12 text-center">
          <ClipboardList size={32} className="mx-auto text-gray-300" />
          <p className="mt-3 font-semibold text-gray-700">{data.canManage ? 'No forms yet' : 'No forms for you right now'}</p>
          {data.canManage && <p className="text-sm text-gray-500 mt-1">Press &quot;New form&quot; to make the first one.</p>}
        </div>
      ) : (
        <ul className="mt-6 bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100">
          {data.forms.map((f) => (
            <li key={f.id} className={`p-4 md:px-5 flex flex-col lg:flex-row lg:items-center gap-3 ${busy === f.id ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 break-words">
                  {f.title}
                  <span className={`ml-2 align-middle px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS[f.status].cls}`}>{STATUS[f.status].label}</span>
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {f.questionCount} question{f.questionCount === 1 ? '' : 's'}
                  {data.canManage && ` · ${f.roles.length ? f.roles.join(', ') : 'All staff'} · changed ${formatDateDMY(f.updatedAt)}`}
                  {!data.canManage && f.myResponses > 0 && ` · sent ${f.myResponses} time${f.myResponses === 1 ? '' : 's'}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {f.canFill && <Link href={`/forms/${f.id}`} className={`${LINK} bg-blue-50 text-blue-700 hover:bg-blue-100`}>Fill form</Link>}
                {data.canManage ? (
                  <>
                    <Link href={`/forms/${f.id}/responses`} className={`${LINK} text-gray-700 hover:bg-gray-100`}>Responses ({f.responseCount})</Link>
                    <button onClick={() => setStatus(f, f.status === 'published' ? 'closed' : 'published')} className={`${LINK} text-gray-700 hover:bg-gray-100`}>
                      {f.status === 'published' ? 'Close' : 'Publish'}
                    </button>
                    <Link href={`/forms/${f.id}/edit`} aria-label={`Edit ${f.title}`} title="Edit" className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg"><Pencil size={15} /></Link>
                    <button onClick={() => duplicate(f)} aria-label={`Duplicate ${f.title}`} title="Duplicate" className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"><Copy size={15} /></button>
                    <button onClick={() => remove(f)} aria-label={`Delete ${f.title}`} title="Delete" className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"><Trash2 size={15} /></button>
                  </>
                ) : (
                  f.myResponses > 0 && <Link href={`/forms/${f.id}/responses`} className={`${LINK} text-gray-700 hover:bg-gray-100`}>My responses</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminLayout>
  )
}
