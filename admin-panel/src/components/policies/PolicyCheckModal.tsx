"use client"

import React, { useEffect, useRef, useState } from 'react'
import { ExternalLink, RefreshCw, Upload, X } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import HisabDateInput, { dmyToIso, isoToDmy } from '@/components/hisab/HisabDateInput'
import { formatDateDMY } from '@/lib/date-format'
import { NA, PREMIUM_LIMIT, SIGN_H, SIGN_W, askedQuestions, isProblem, premiumDifference, type CheckForm } from '@/lib/policy-check'

interface CheckData {
  leadId: string
  /** A policy that was never filled in the app: its PDF is added here. */
  outside: boolean
  pdfRef: string
  clientName: string
  categories: string[]
  form: CheckForm
  last: { form: CheckForm; result: 'CHECKED' | 'PROBLEM' } | null
  pdfChanged: boolean
  noPolicyPdf?: boolean
  papers: { label: string; url: string }[]
  history: { result: 'CHECKED' | 'PROBLEM'; problems: number; by: string; at: string }[]
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const box = 'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 outline-none focus:border-[#002FA7]'
const small = 'block text-xs font-bold text-slate-600 mb-1'

function Signature({ strokes, onChange }: { strokes: number[][]; onChange?: (s: number[][]) => void }) {
  // What is being drawn now; fast moves can come before the next render
  const drawing = useRef<number[][] | null>(null)
  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * SIGN_W, ((e.clientY - r.top) / r.height) * SIGN_H]
  }
  return (
    <svg
      viewBox={`0 0 ${SIGN_W} ${SIGN_H}`}
      role="img"
      aria-label="Signature"
      className={`w-full max-w-[420px] bg-white border border-slate-300 rounded-xl ${onChange ? 'touch-none cursor-crosshair' : ''}`}
      onPointerDown={onChange && ((e) => {
        drawing.current = [...strokes, at(e)]
        e.currentTarget.setPointerCapture(e.pointerId)
        onChange(drawing.current)
      })}
      onPointerMove={onChange && ((e) => {
        const all = drawing.current
        if (!all) return
        drawing.current = [...all.slice(0, -1), [...all[all.length - 1], ...at(e)]]
        onChange(drawing.current)
      })}
      onPointerUp={() => { drawing.current = null }}
      onPointerCancel={() => { drawing.current = null }}
    >
      {strokes.map((s, i) => (
        <polyline key={i} points={s.join(' ')} fill="none" stroke="#0f172a" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}

/** Policy Check Form: the issued policy is checked against the RC book, quotation and old policy, then signed. */
/** leadId "new" checks a policy that has no form in the app. */
export default function PolicyCheckModal({ leadId, onClose }: { leadId: string; onClose: (saved: boolean) => void }) {
  const apiFetch = useApi()
  const [data, setData] = useState<CheckData | null>(null)
  const [form, setForm] = useState<CheckForm | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [pdf, setPdf] = useState<{ ref: string; name: string; url: string } | null>(null)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    let alive = true
    apiFetch(`/api/v1/manager/policy-check?leadId=${encodeURIComponent(leadId)}`)
      .then(async (r) => {
        const j = await r.json()
        if (!alive) return
        if (!r.ok) return setError(j?.error || 'Could not open the check form.')
        setData(j)
        setForm(j.form)
        if (j.pdfRef) setPdf({ ref: j.pdfRef, name: 'Policy PDF', url: j.papers[0]?.url || '' })
      })
      .catch(() => alive && setError('Could not open the check form. Please check your internet.'))
    return () => { alive = false }
  }, [apiFetch, leadId])

  const set = (change: Partial<CheckForm>) => setForm((f) => f && { ...f, ...change })
  const answer = (key: string, v: string) => setForm((f) => f && { ...f, answers: { ...f.answers, [key]: v } })

  const addPdf = async (file: File) => {
    setError('')
    if (!/\.pdf$/i.test(file.name)) return setError('Please choose a PDF file.')
    setUploading(true)
    try {
      const r = await apiFetch('/api/v1/manager/policy-check/pdf', { method: 'POST', body: JSON.stringify({ fileName: file.name, size: file.size }) })
      const j = await r.json()
      if (!r.ok) return setError(j?.error || 'Could not add the PDF. Please try again.')
      const put = await fetch(j.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file })
      if (!put.ok) throw new Error()
      setPdf({ ref: j.ref, name: file.name, url: URL.createObjectURL(file) })
    } catch {
      setError('Could not add the PDF. Please check your internet and try again.')
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const r = await apiFetch('/api/v1/manager/policy-check', { method: 'POST', body: JSON.stringify({ leadId: data?.leadId || leadId, form, pdfRef: pdf?.ref }) })
      const j = await r.json()
      if (!r.ok) setError(j?.error || 'Could not save. Please try again.')
      else onClose(true)
    } catch {
      setError('Could not save. Please check your internet.')
    } finally {
      setSaving(false)
    }
  }

  /** Asks first when something was filled and not saved. */
  const close = () => {
    const changed = uploading || (!!data && ((pdf?.ref || '') !== (data.pdfRef || '') || JSON.stringify(form) !== JSON.stringify(data.form)))
    if (!changed || window.confirm('Close without saving?\nWhat you filled in this form will be lost.')) onClose(false)
  }

  const [mm, yyyy] = (form?.month || '/').split('/')
  const thisYear = new Date().getFullYear()
  const years = [...new Set([yyyy, ...[1, 0, -1, -2, -3].map((n) => String(thisYear + n))])].filter(Boolean).sort()
  const outside = !!data?.outside
  const problems = form ? askedQuestions(form).filter((q) => isProblem(q, form)).length : 0

  const category = form && data && (
    <label>
      <span className={small}>Category</span>
      <select value={form.category} onChange={(e) => set({ category: e.target.value })} className={box}>
        <option value="">Choose…</option>
        {data.categories.map((c) => <option key={c}>{c}</option>)}
      </select>
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50">
      <div role="dialog" aria-modal="true" aria-label="Policy Check Form" className="bg-white rounded-2xl w-full max-w-3xl max-h-[94vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="font-black text-slate-900">Policy Check Form</h3>
            {data && <p className="text-xs font-semibold text-slate-600">{outside ? 'Policy not filled in the app' : data.clientName}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={close} className="p-2 text-slate-500 hover:bg-slate-100 rounded-xl cursor-pointer"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {!form && !error && <div className="flex justify-center py-10"><RefreshCw className="animate-spin text-slate-400" /></div>}
          {form && data && (
            <>
              {data.noPolicyPdf && <p className="text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">The policy PDF is not uploaded yet. After it is uploaded, this form must be checked again.</p>}
              {data.pdfChanged && <p className="text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">A new policy PDF was uploaded after the last check. Please check it again.</p>}

              {outside && (
                <>
                  <div className="max-w-xs">{category}</div>
                  {!form.category && <p className="text-sm font-semibold text-slate-600">Choose the vehicle category first. Then add the policy PDF and fill the checklist.</p>}
                </>
              )}

              {outside && form.category && (
                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <span className={small}>Policy PDF</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {pdf && (
                        <a href={pdf.url} target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-emerald-50 text-emerald-800 border-emerald-200 max-w-full">
                          <ExternalLink size={12} className="shrink-0" /> <span className="truncate">{pdf.name}</span>
                        </a>
                      )}
                      <label className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-dashed border-slate-400 text-slate-700 focus-within:ring-2 focus-within:ring-[#002FA7] ${uploading ? 'opacity-60' : 'cursor-pointer hover:bg-slate-50'}`}>
                        {uploading ? <RefreshCw size={12} className="animate-spin" /> : <Upload size={12} />} {uploading ? 'Adding…' : pdf ? 'Change PDF' : 'Add policy PDF'}
                        <input type="file" accept=".pdf,application/pdf" disabled={uploading} className="sr-only" aria-label="Add policy PDF"
                          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addPdf(f) }} />
                      </label>
                    </div>
                  </div>
                  <label><span className={small}>Customer name (optional)</span><input value={form.clientName || ''} maxLength={120} onChange={(e) => set({ clientName: e.target.value })} className={box} /></label>
                </div>
              )}

              {!outside && <div>
                <span className={small}>Open the papers</span>
                <div className="flex flex-wrap gap-2">
                  {data.papers.map((p, i) => (
                    <a key={i} href={p.url} target="_blank" rel="noopener noreferrer" className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border ${i ? 'bg-slate-50 text-slate-700 border-slate-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
                      <ExternalLink size={12} /> {p.label}
                    </a>
                  ))}
                </div>
              </div>}

              {(!outside || form.category) && <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {!data.outside && category}
                <div>
                  <span className={small}>Month &amp; Year</span>
                  <div className="flex gap-1">
                    <select aria-label="Month" value={mm} onChange={(e) => set({ month: `${e.target.value}/${yyyy}` })} className={box}>
                      {MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m.slice(0, 3)}</option>)}
                    </select>
                    <select aria-label="Year" value={yyyy} onChange={(e) => set({ month: `${mm}/${e.target.value}` })} className={box}>
                      {years.map((y) => <option key={y}>{y}</option>)}
                    </select>
                  </div>
                </div>
                <label><span className={small}>Reg No.</span><input value={form.regNo} maxLength={20} onChange={(e) => set({ regNo: e.target.value.toUpperCase() })} className={box} /></label>
                <label><span className={small}>GVW</span><input value={form.gvw} maxLength={20} onChange={(e) => set({ gvw: e.target.value })} className={box} /></label>
              </div>

              {!form.category ? <p className="text-sm font-semibold text-slate-600">Choose the category to see its checklist.</p> : (
                <div>
                <h4 className="text-sm font-black text-slate-900 mb-2">{form.category} checklist: {askedQuestions(form).length} questions</h4>
                <ol className="space-y-2">
                  {askedQuestions(form).map((q, i) => {
                    const v = form.answers[q.key] || ''
                    const bad = isProblem(q, form)
                    const diff = q.type === 'premium' ? premiumDifference(form) : null
                    const choices = q.type === 'yn' ? ['YES', 'NO'] : q.type === 'yna' ? ['YES', 'NO', NA] : [NA]
                    return (
                      <li key={q.key} className={`rounded-xl border p-3 ${bad ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`}>
                        <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
                          <p className="flex-1 text-sm font-semibold text-slate-900">{i + 1}. {q.text}</p>
                          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Answer ${i + 1}`}>
                            {q.type === 'date' && <div className="w-40"><HisabDateInput key={v === NA ? 'na' : 'date'} value={v === NA ? '' : dmyToIso(v)} onChange={(iso) => answer(q.key, isoToDmy(iso))} className={box} ariaLabel={`Question ${i + 1}`} /></div>}
                            {q.type === 'premium' && (
                              <>
                                <label className="w-28"><span className="text-[11px] font-bold text-slate-600">Quotation ₹</span><input inputMode="decimal" value={form.quotationPremium} onChange={(e) => set({ quotationPremium: e.target.value.replace(/[^\d.]/g, '') })} className={box} /></label>
                                <label className="w-28"><span className="text-[11px] font-bold text-slate-600">Policy ₹</span><input inputMode="decimal" value={v === NA ? '' : v} onChange={(e) => answer(q.key, e.target.value.replace(/[^\d.]/g, ''))} className={box} /></label>
                              </>
                            )}
                            {choices.map((c) => (
                              <button key={c} type="button" aria-pressed={v === c} onClick={() => answer(q.key, v === c && q.type !== 'yn' && q.type !== 'yna' ? '' : c)}
                                className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer ${v !== c ? 'bg-white text-slate-700 border-slate-300' : c === 'YES' ? 'bg-emerald-700 text-white border-emerald-700' : c === 'NO' && !q.noIsFine ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-700 text-white border-slate-700'}`}>
                                {c}
                              </button>
                            ))}
                          </div>
                        </div>
                        {diff !== null && <p className={`mt-1 text-xs font-bold ${bad ? 'text-rose-700' : 'text-emerald-800'}`}>Difference: ₹{diff}{bad ? ` (more than ₹${PREMIUM_LIMIT}, please report it)` : ''}</p>}
                        {bad && <input aria-label={`Problem in question ${i + 1}`} placeholder="What is the problem?" maxLength={500} value={form.notes[q.key] || ''} onChange={(e) => set({ notes: { ...form.notes, [q.key]: e.target.value } })} className={`${box} mt-2 !bg-white`} />}
                      </li>
                    )
                  })}
                </ol>
                </div>
              )}

              <label className="block"><span className={small}>Special note</span><textarea rows={2} maxLength={1000} value={form.specialNote} onChange={(e) => set({ specialNote: e.target.value })} className={box} /></label>
              <div className="grid md:grid-cols-2 gap-3">
                <label><span className={small}>ચેક કરનારનું નામ (Checked by)</span><input value={form.checkerName} maxLength={80} onChange={(e) => set({ checkerName: e.target.value })} className={box} /></label>
                <div><span className={small}>તારીખ (Date)</span><HisabDateInput value={dmyToIso(form.checkDate)} onChange={(iso) => set({ checkDate: isoToDmy(iso) })} className={box} ariaLabel="Check date" /></div>
              </div>
              <div>
                <div className="flex items-center justify-between max-w-[420px]">
                  <span className={small}>સહી (Sign inside the box)</span>
                  <button type="button" onClick={() => set({ signature: [] })} className="text-xs font-bold text-rose-700 cursor-pointer">Clear</button>
                </div>
                <Signature strokes={form.signature} onChange={(signature) => set({ signature })} />
              </div>

              </>}

              {data.last && (
                <div className="border-t border-slate-200 pt-4">
                  <span className={small}>Earlier checks</span>
                  {data.history.map((h, i) => (
                    <p key={i} className="text-sm text-slate-700">{formatDateDMY(h.at)}: {h.by}, {h.result === 'CHECKED' ? 'Checked' : `Problem found (${h.problems})`}</p>
                  ))}
                  <p className="text-xs font-semibold text-slate-600 mt-2 mb-1">Last signature: {data.last.form.checkerName}, {data.last.form.checkDate}</p>
                  <div className="max-w-[200px]"><Signature strokes={data.last.form.signature} /></div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 space-y-2">
          {error && <p role="alert" className="text-sm font-bold text-rose-700">{error}</p>}
          <div className="flex gap-3">
            <button type="button" onClick={close} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold cursor-pointer">Cancel</button>
            <button type="button" disabled={!form || saving || uploading || (outside && !form.category)} onClick={save} className={`flex-1 py-2.5 text-white rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50 ${problems ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-700 hover:bg-emerald-800'}`}>
              {saving ? 'Saving…' : problems ? `Save: ${problems} problem${problems > 1 ? 's' : ''} found` : 'Save as Checked'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
