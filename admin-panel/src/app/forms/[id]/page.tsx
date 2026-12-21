"use client"

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react'
import AdminLayout from '@/components/layout/AdminLayout'
import FormFields from '@/components/forms/FormFields'
import { fetchApi } from '@/lib/api'
import { Answers, validateAnswers } from '@/lib/form-logic'

/** Fill one form. */
export default function FillFormPage() {
  const { id } = useParams<{ id: string }>()
  const [form, setForm] = useState<any>(null)
  const [answers, setAnswers] = useState<Answers>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [uploads, setUploads] = useState(0)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    fetchApi(`/api/v1/forms/${id}`).then(setForm).catch((e) => setMessage(e.message))
  }, [id])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage('')
    const found = validateAnswers(form.questions, answers)
    setErrors(found)
    const first = form.questions.find((q: any) => found[q.id])
    if (first) {
      document.getElementById(`box-${first.id}`)?.scrollIntoView({ block: 'center' })
      return
    }
    setSaving(true)
    try {
      await fetchApi(`/api/v1/forms/${id}/responses`, { method: 'POST', body: JSON.stringify({ answers }) }, 1)
      setDone(true)
      window.scrollTo(0, 0)
    } catch (err: any) {
      setMessage(err.message || 'Could not send the form')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminLayout>
      <div className="max-w-2xl mx-auto">
        <Link href="/forms" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-900 mb-4">
          <ArrowLeft size={16} /> All forms
        </Link>
        {!form ? (
          <p className="p-10 text-center text-sm text-gray-500">{message || 'Loading…'}</p>
        ) : done ? (
          <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">
            <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
            <h1 className="mt-3 text-lg font-bold text-gray-900">Response sent</h1>
            <p className="text-sm text-gray-600 mt-1">{form.title}</p>
            <div className="mt-5 flex justify-center gap-4 text-sm font-semibold">
              {!form.oneResponse && (
                <button onClick={() => { setAnswers({}); setErrors({}); setDone(false) }} className="text-blue-700 hover:underline cursor-pointer">
                  Fill again
                </button>
              )}
              <Link href={`/forms/${id}/responses?mine=1`} className="text-blue-700 hover:underline">My responses</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <h1 className="text-2xl font-bold text-gray-900">{form.title}</h1>
            {form.description && <p className="text-sm text-gray-600 mt-1 whitespace-pre-line">{form.description}</p>}
            {form.status !== 'published' && (
              <p className="mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                This form is {form.status === 'draft' ? 'a draft' : 'closed'}, so it cannot be sent.
              </p>
            )}
            <div className="mt-5">
              <FormFields
                formId={id}
                questions={form.questions}
                answers={answers}
                onAnswer={(q, v) => {
                  setAnswers((prev) => ({ ...prev, [q]: v }))
                  setErrors(({ [q]: _, ...rest }) => rest)
                }}
                errors={errors}
                onBusy={(b) => setUploads((n) => n + (b ? 1 : -1))}
                preview={form.status !== 'published'}
              />
            </div>
            {message && <p role="alert" className="mt-4 text-sm font-semibold text-rose-600">{message}</p>}
            <button
              type="submit"
              disabled={saving || uploads > 0 || form.status !== 'published'}
              className="mt-5 w-full md:w-auto px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving && <RefreshCw size={15} className="animate-spin" />}
              {saving ? 'Sending…' : uploads > 0 ? 'Uploading…' : 'Submit'}
            </button>
          </form>
        )}
      </div>
    </AdminLayout>
  )
}
