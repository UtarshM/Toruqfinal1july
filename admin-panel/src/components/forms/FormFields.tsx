"use client"

import React from 'react'
import { Star } from 'lucide-react'
import HisabDateInput from '@/components/hisab/HisabDateInput'
import PrivateFileField from '@/components/files/PrivateFileField'
import { Answers, Question, visibleQuestions } from '@/lib/form-logic'

const INPUT =
  'w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500'

interface Props {
  formId: string
  questions: Question[]
  answers: Answers
  /** One answer at a time, so an upload finishing late cannot undo what was typed meanwhile. */
  onAnswer: (questionId: string, value: string | string[]) => void
  errors?: Record<string, string>
  onBusy?: (busy: boolean) => void
  /** Preview: everything works except uploading. */
  preview?: boolean
}

/** Draws the questions of a form and hides the ones whose "show only if" does not match. */
export default function FormFields({ formId, questions, answers, onAnswer: set, errors = {}, onBusy, preview }: Props) {

  const input = (q: Question) => {
    const id = `q-${q.id}`
    const value = answers[q.id]
    const str = typeof value === 'string' ? value : ''
    const list = Array.isArray(value) ? value : []
    const common = { id, value: str, 'aria-invalid': !!errors[q.id], className: INPUT }
    switch (q.type) {
      case 'paragraph':
        return <textarea {...common} rows={4} onChange={(e) => set(q.id, e.target.value)} />
      case 'dropdown':
        return (
          <select {...common} onChange={(e) => set(q.id, e.target.value)}>
            <option value="">Choose</option>
            {q.options!.map((o) => <option key={o}>{o}</option>)}
          </select>
        )
      case 'choice':
      case 'yesno':
      case 'checkboxes': {
        const multi = q.type === 'checkboxes'
        const options = q.type === 'yesno' ? ['Yes', 'No'] : q.options!
        return (
          <div role={multi ? 'group' : 'radiogroup'} aria-label={q.title} className="space-y-1">
            {options.map((o) => (
              <label key={o} className="flex items-center gap-3 py-1.5 text-sm text-gray-800 cursor-pointer">
                <input
                  type={multi ? 'checkbox' : 'radio'}
                  name={id}
                  checked={multi ? list.includes(o) : str === o}
                  onChange={(e) => set(q.id, multi ? (e.target.checked ? [...list, o] : list.filter((x) => x !== o)) : o)}
                  className="size-4 accent-blue-600"
                />
                {o}
              </label>
            ))}
            {!multi && str && !q.required && (
              <button type="button" onClick={() => set(q.id, '')} className="text-xs font-semibold text-gray-500 hover:underline cursor-pointer">Clear</button>
            )}
          </div>
        )
      }
      case 'date':
        return <HisabDateInput value={str} onChange={(iso) => set(q.id, iso)} className={INPUT} ariaLabel={q.title} />
      case 'rating':
        return (
          <div role="radiogroup" aria-label={q.title} className="flex flex-wrap gap-1">
            {Array.from({ length: q.maxRating || 5 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={str === String(n)}
                aria-label={`${n} of ${q.maxRating || 5}`}
                onClick={() => set(q.id, str === String(n) ? '' : String(n))}
                className="p-1.5 cursor-pointer"
              >
                <Star size={26} className={n <= Number(str) ? 'fill-amber-400 text-amber-400' : 'text-gray-300'} />
              </button>
            ))}
          </div>
        )
      case 'file':
        return (
          <PrivateFileField
            ariaLabel={q.title}
            value={list}
            onChange={(refs) => set(q.id, refs)}
            target={{ scope: 'forms', formId, questionId: q.id }}
            accept={q.accept}
            maxMb={q.maxMb || 10}
            maxFiles={q.maxFiles || 1}
            onBusy={onBusy}
            disabled={preview}
          />
        )
      default:
        return (
          <input
            {...common}
            type={{ email: 'email', time: 'time', mobile: 'tel' }[q.type as string] || 'text'}
            inputMode={q.type === 'number' ? 'decimal' : q.type === 'mobile' ? 'numeric' : undefined}
            maxLength={q.type === 'mobile' ? 10 : undefined}
            onChange={(e) => set(q.id, q.type === 'mobile' ? e.target.value.replace(/\D/g, '') : e.target.value)}
          />
        )
    }
  }

  return (
    <div className="space-y-4">
      {visibleQuestions(questions, answers).map((q) =>
        q.type === 'section' ? (
          <div key={q.id} className="pt-4 pb-1">
            <h2 className="text-base font-bold text-gray-900">{q.title}</h2>
            {q.help && <p className="text-sm text-gray-600 mt-1 whitespace-pre-line">{q.help}</p>}
          </div>
        ) : (
          <div key={q.id} id={`box-${q.id}`} className={`bg-white rounded-2xl border p-4 md:p-5 ${errors[q.id] ? 'border-rose-300' : 'border-gray-200'}`}>
            <label htmlFor={`q-${q.id}`} className="block text-sm font-semibold text-gray-900">
              {q.title} {q.required && <span className="text-rose-600">*</span>}
            </label>
            {q.help && <p className="text-xs text-gray-600 mt-1 whitespace-pre-line">{q.help}</p>}
            <div className="mt-3">{input(q)}</div>
            {errors[q.id] && <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">{errors[q.id]}</p>}
          </div>
        )
      )}
    </div>
  )
}
