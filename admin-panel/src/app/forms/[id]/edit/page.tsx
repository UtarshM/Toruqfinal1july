"use client"

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowDown, ArrowLeft, ArrowUp, Copy, GripVertical, Plus, Trash2, X } from 'lucide-react'
import AdminLayout from '@/components/layout/AdminLayout'
import FormFields from '@/components/forms/FormFields'
import { fetchApi } from '@/lib/api'
import {
  Answers, FILE_ACCEPTS, QUESTION_TYPES, Question, QuestionType, ShowIf, hasOptions, questionsError,
} from '@/lib/form-logic'

const INPUT = 'w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500'
const ICON_BTN = 'p-2 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 cursor-pointer disabled:cursor-default'

const newId = () => `q_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
const newQuestion = (type: QuestionType): Question => ({ id: newId(), type, title: '', ...(hasOptions(type) ? { options: ['Option 1'] } : {}) })

interface Draft {
  title: string
  description: string
  status: string
  roles: string[]
  oneResponse: boolean
  questions: Question[]
}
const EMPTY: Draft = { title: '', description: '', status: 'draft', roles: [], oneResponse: false, questions: [] }

/** Build or change a form. Admin and Manager only (the server checks too). */
export default function EditFormPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const isNew = id === 'new'
  const [form, setForm] = useState<Draft | null>(null)
  const [roles, setRoles] = useState<string[]>([])
  const [responses, setResponses] = useState(0)
  const [saved, setSaved] = useState('')
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const [previewAnswers, setPreviewAnswers] = useState<Answers>({})
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState<string | null>(null)
  const loadedId = useRef('')

  useEffect(() => {
    // Saving a new form changes the address to its own id; keep what is on screen
    if (loadedId.current === id) return
    loadedId.current = id
    ;(async () => {
      try {
        const list = await fetchApi('/api/v1/forms')
        if (!list.canManage) throw new Error('Only Admin and Manager can make forms.')
        setRoles(list.roles)
        setResponses(list.forms.find((f: any) => f.id === id)?.responseCount || 0)
        const { title, description, status, roles: who, oneResponse, questions } = isNew ? EMPTY : await fetchApi(`/api/v1/forms/${id}`)
        const draft = { title, description, status, roles: who, oneResponse, questions }
        setForm(draft)
        setSaved(JSON.stringify(draft))
      } catch (e: any) {
        setMessage({ ok: false, text: e.message })
      }
    })()
  }, [id, isNew])

  const dirty = !!form && JSON.stringify(form) !== saved
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (!form) {
    return <AdminLayout><p className="p-10 text-center text-sm text-gray-500">{message?.text || 'Loading…'}</p></AdminLayout>
  }

  const patch = (p: Partial<Draft>) => { setMessage(null); setForm({ ...form, ...p }) }
  const qs = form.questions
  const setQ = (qid: string, p: Partial<Question>) => patch({ questions: qs.map((q) => (q.id === qid ? { ...q, ...p } : q)) })
  const move = (from: number, to: number) => {
    if (to < 0 || to >= qs.length || from === to) return
    const next = [...qs]
    next.splice(to, 0, ...next.splice(from, 1))
    patch({ questions: next })
  }

  const save = async (status: string) => {
    if (!form.title.trim()) return setMessage({ ok: false, text: 'Give the form a title.' })
    const problem = status === 'published' ? questionsError(qs) : ''
    if (problem) return setMessage({ ok: false, text: problem })
    setSaving(true)
    try {
      const next = { ...form, status }
      const res = await fetchApi(isNew ? '/api/v1/forms' : `/api/v1/forms/${id}`, {
        method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(next),
      }, 1)
      setForm(next)
      setSaved(JSON.stringify(next))
      setMessage({ ok: true, text: status === 'published' ? 'Saved. The form is open for filling.' : status === 'closed' ? 'Saved. The form is closed.' : 'Draft saved.' })
      if (isNew) {
        loadedId.current = res.id
        router.replace(`/forms/${res.id}/edit`)
      }
    } catch (e: any) {
      setMessage({ ok: false, text: e.message || 'Could not save the form' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminLayout>
      <div className="max-w-3xl mx-auto pb-28">
        <Link
          href="/forms"
          onClick={(e) => { if (dirty && !confirm('Leave without saving your changes?')) e.preventDefault() }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={16} /> All forms
        </Link>

        <div role="tablist" className="mt-4 flex w-fit p-1 bg-gray-100 rounded-xl">
          {(['edit', 'preview'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPreviewAnswers({}) }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${tab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-600'}`}>
              {t === 'edit' ? 'Questions' : 'Preview'}
            </button>
          ))}
        </div>

        {tab === 'preview' ? (
          <div className="mt-5">
            <h1 className="text-2xl font-bold text-gray-900">{form.title || 'Untitled form'}</h1>
            {form.description && <p className="text-sm text-gray-600 mt-1 whitespace-pre-line">{form.description}</p>}
            <div className="mt-5">
              <FormFields formId="" questions={qs} answers={previewAnswers} onAnswer={(q, v) => setPreviewAnswers((prev) => ({ ...prev, [q]: v }))} preview />
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
              <label className="block text-xs font-semibold text-gray-700">
                Form title
                <input value={form.title} maxLength={200} onChange={(e) => patch({ title: e.target.value })} className={`${INPUT} mt-1.5 !text-base font-bold`} placeholder="e.g. Vehicle inspection" />
              </label>
              <label className="block text-xs font-semibold text-gray-700">
                Description (optional)
                <textarea value={form.description} rows={2} maxLength={2000} onChange={(e) => patch({ description: e.target.value })} className={`${INPUT} mt-1.5 font-normal`} />
              </label>
              <fieldset>
                <legend className="text-xs font-semibold text-gray-700">Who can fill this form</legend>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={!form.roles.length} onChange={() => patch({ roles: [] })} className="size-4 accent-blue-600" /> All staff
                  </label>
                  {roles.map((r) => (
                    <label key={r} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox" className="size-4 accent-blue-600" checked={form.roles.includes(r)}
                        onChange={(e) => patch({ roles: e.target.checked ? [...form.roles, r] : form.roles.filter((x) => x !== r) })}
                      /> {r}
                    </label>
                  ))}
                </div>
                <p className="text-xs text-gray-500 mt-2">Admin and Manager can always fill it.</p>
              </fieldset>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.oneResponse} onChange={(e) => patch({ oneResponse: e.target.checked })} className="size-4 accent-blue-600" />
                Each person can fill it only once
              </label>
            </div>

            {responses > 0 && (
              <p className="mt-4 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                This form already has {responses} response{responses === 1 ? '' : 's'}. They keep the questions as they were when sent.
              </p>
            )}

            <ol className="mt-4 space-y-3">
              {qs.map((q, i) => (
                <li
                  key={q.id}
                  onDragOver={(e) => { if (dragging) e.preventDefault() }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const from = qs.findIndex((x) => x.id === dragging)
                    setDragging(null)
                    if (from >= 0) move(from, i)
                  }}
                  className={`bg-white border rounded-2xl p-4 ${dragging === q.id ? 'opacity-40 border-blue-400' : q.type === 'section' ? 'border-blue-200 bg-blue-50/30' : 'border-gray-200'}`}
                >
                  <QuestionEditor
                    q={q}
                    earlier={qs.slice(0, i).filter((x) => x.type !== 'section' && x.type !== 'file')}
                    onChange={(p) => setQ(q.id, p)}
                    handle={
                      <span
                        draggable
                        onDragStart={(e) => { setDragging(q.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id) }}
                        onDragEnd={() => setDragging(null)}
                        title="Drag to move" aria-hidden="true"
                        className="p-1 text-gray-400 cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical size={18} />
                      </span>
                    }
                    actions={
                      <>
                        <button onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move up" title="Move up" className={ICON_BTN}><ArrowUp size={16} /></button>
                        <button onClick={() => move(i, i + 1)} disabled={i === qs.length - 1} aria-label="Move down" title="Move down" className={ICON_BTN}><ArrowDown size={16} /></button>
                        <button onClick={() => patch({ questions: [...qs.slice(0, i + 1), { ...q, id: newId() }, ...qs.slice(i + 1)] })} aria-label="Duplicate" title="Duplicate" className={ICON_BTN}><Copy size={16} /></button>
                        <button
                          onClick={() => patch({ questions: qs.filter((x) => x.id !== q.id).map((x) => (x.showIf?.questionId === q.id ? { ...x, showIf: null } : x)) })}
                          aria-label="Delete" title="Delete" className={`${ICON_BTN} hover:!text-rose-600`}
                        ><Trash2 size={16} /></button>
                      </>
                    }
                  />
                </li>
              ))}
            </ol>

            <div className="mt-4 bg-white border border-dashed border-gray-300 rounded-2xl p-4">
              <p className="text-xs font-semibold text-gray-700">Add a question</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {QUESTION_TYPES.map((t) => (
                  <button key={t.type} onClick={() => patch({ questions: [...qs, newQuestion(t.type)] })}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 hover:border-blue-400 hover:bg-blue-50 cursor-pointer">
                    <Plus size={13} /> {t.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="fixed bottom-16 md:bottom-0 left-0 md:left-64 right-0 z-10 bg-white border-t border-gray-200 px-4 md:px-8 py-3 flex flex-wrap items-center justify-end gap-2 shadow-lg">
        <p role="status" className={`mr-auto text-xs font-semibold ${message ? (message.ok ? 'text-emerald-700' : 'text-rose-600') : 'text-gray-500'}`}>
          {message?.text || (dirty ? 'Changes not saved' : form.status === 'published' ? 'Open for filling' : form.status === 'closed' ? 'Closed' : 'Draft')}
        </p>
        {form.status === 'published' ? (
          <button disabled={saving} onClick={() => save('closed')} className="px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-xl disabled:opacity-50 cursor-pointer">Close form</button>
        ) : (
          <button disabled={saving} onClick={() => save(form.status)} className="px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-xl disabled:opacity-50 cursor-pointer">
            {form.status === 'closed' ? 'Save, keep closed' : 'Save draft'}
          </button>
        )}
        <button disabled={saving} onClick={() => save('published')} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl disabled:opacity-50 cursor-pointer">
          {saving ? 'Saving…' : form.status === 'published' ? 'Save changes' : 'Publish'}
        </button>
      </div>
    </AdminLayout>
  )
}

function QuestionEditor({ q, earlier, onChange, handle, actions }: {
  q: Question
  earlier: Question[]
  onChange: (p: Partial<Question>) => void
  handle: React.ReactNode
  actions: React.ReactNode
}) {
  const source = earlier.find((x) => x.id === q.showIf?.questionId)
  const choices = source ? (source.type === 'yesno' ? ['Yes', 'No'] : hasOptions(source.type) ? source.options || [] : null) : null
  const setIf = (p: Partial<ShowIf>) => onChange({ showIf: { questionId: '', op: 'is', value: '', ...q.showIf, ...p } })

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {handle}
        <select
          aria-label="Question type"
          value={q.type}
          onChange={(e) => {
            const type = e.target.value as QuestionType
            onChange({ type, ...(hasOptions(type) && !q.options?.length ? { options: ['Option 1'] } : {}) })
          }}
          className={`${INPUT} !w-auto min-w-0 font-semibold`}
        >
          {QUESTION_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
        </select>
        <span className="ml-auto flex">{actions}</span>
      </div>

      <input value={q.title} maxLength={300} onChange={(e) => onChange({ title: e.target.value })} aria-label="Question" placeholder={q.type === 'section' ? 'Section title' : 'Question'} className={`${INPUT} font-semibold`} />
      <input value={q.help || ''} maxLength={1000} onChange={(e) => onChange({ help: e.target.value })} aria-label="Help text" placeholder="Help text (optional)" className={INPUT} />

      {hasOptions(q.type) && (
        <div className="space-y-2">
          {(q.options || []).map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                value={o} maxLength={200} aria-label={`Option ${i + 1}`}
                onChange={(e) => onChange({ options: q.options!.map((x, j) => (j === i ? e.target.value : x)) })}
                className={INPUT}
              />
              <button onClick={() => onChange({ options: q.options!.filter((_, j) => j !== i) })} disabled={q.options!.length === 1} aria-label={`Remove option ${i + 1}`} className={ICON_BTN}><X size={16} /></button>
            </div>
          ))}
          <button onClick={() => onChange({ options: [...(q.options || []), `Option ${(q.options?.length || 0) + 1}`] })} className="text-xs font-bold text-blue-700 hover:underline cursor-pointer">+ Add option</button>
        </div>
      )}

      {q.type === 'file' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs font-semibold text-gray-700">Allowed
            <select value={q.accept || 'any'} onChange={(e) => onChange({ accept: e.target.value as Question['accept'] })} className={`${INPUT} mt-1`}>
              {FILE_ACCEPTS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-gray-700">How many files
            <input type="number" min={1} max={20} value={q.maxFiles ?? 1} onChange={(e) => onChange({ maxFiles: Number(e.target.value) })} className={`${INPUT} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-gray-700">Max size (MB each)
            <input type="number" min={1} max={100} value={q.maxMb ?? 10} onChange={(e) => onChange({ maxMb: Number(e.target.value) })} className={`${INPUT} mt-1`} />
          </label>
        </div>
      )}

      {q.type === 'rating' && (
        <label className="block text-xs font-semibold text-gray-700">Highest rating
          <select value={q.maxRating || 5} onChange={(e) => onChange({ maxRating: Number(e.target.value) })} className={`${INPUT} mt-1 !w-24 block`}>
            {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
        {q.type !== 'section' && (
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={!!q.required} onChange={(e) => onChange({ required: e.target.checked })} className="size-4 accent-blue-600" /> Required
          </label>
        )}
        <label className={`flex items-center gap-2 text-sm ${earlier.length || q.showIf ? 'cursor-pointer' : 'text-gray-400'}`} title={earlier.length ? undefined : 'Needs a question above this one'}>
          <input
            type="checkbox" className="size-4 accent-blue-600" checked={!!q.showIf} disabled={!earlier.length && !q.showIf}
            onChange={(e) => (e.target.checked ? setIf({ questionId: earlier[earlier.length - 1].id }) : onChange({ showIf: null }))}
          /> Show {q.type === 'section' ? 'this section' : ''} only if…
        </label>
      </div>

      {q.showIf && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 bg-gray-50 rounded-xl">
          <select aria-label="Question to check" value={source ? source.id : ''} onChange={(e) => setIf({ questionId: e.target.value, value: '' })} className={INPUT}>
            {!source && <option value="">Choose a question above</option>}
            {earlier.map((x) => <option key={x.id} value={x.id}>{x.title || 'Untitled question'}</option>)}
          </select>
          <select aria-label="Condition" value={q.showIf.op} onChange={(e) => setIf({ op: e.target.value as ShowIf['op'] })} className={INPUT}>
            <option value="is">{source?.type === 'checkboxes' ? 'includes' : 'is'}</option>
            <option value="is_not">{source?.type === 'checkboxes' ? 'does not include' : 'is not'}</option>
            <option value="answered">is answered</option>
          </select>
          {q.showIf.op !== 'answered' && (choices ? (
            <select aria-label="Answer" value={q.showIf.value || ''} onChange={(e) => setIf({ value: e.target.value })} className={INPUT}>
              <option value="">Choose answer</option>
              {choices.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input aria-label="Answer" value={q.showIf.value || ''} onChange={(e) => setIf({ value: e.target.value })} placeholder="Answer" className={INPUT} />
          ))}
        </div>
      )}
    </div>
  )
}
