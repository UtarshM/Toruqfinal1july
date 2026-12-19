"use client"

import React, { useMemo, useRef, useState } from 'react'
import { Download, Plus, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react'
import { fetchApi, getValidAccessToken } from '@/lib/api'
import {
  QUOTATION_GUIDE_DATASETS,
  datasetFields,
  normalizeGuideRows,
  type QuotationGuideData,
  type QuotationGuideDataset,
} from '@/lib/quotationGuideData'

type Row = Record<string, unknown>

interface UploadPreview {
  rows: Row[]
  columns: string[]
  errors: string[]
  warnings: string[]
  file: File
}

interface Props {
  guide: QuotationGuideData
  updatedAt: Record<string, string>
  onChanged: (dataset: QuotationGuideDataset, rows: Row[], updatedAt: string | null) => void
}

export default function QuotationGuideEditor({ guide, updatedAt, onChanged }: Props) {
  const [dataset, setDataset] = useState<QuotationGuideDataset>('GCV_RULES')
  const [rows, setRows] = useState<Row[]>(() => (guide.GCV_RULES as unknown as Row[]).map((r) => ({ ...r })))
  const [dirty, setDirty] = useState(false)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'reset' | 'download' | 'upload' | 'confirm'>('')
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [preview, setPreview] = useState<UploadPreview | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const sourceRows = guide[dataset] as unknown as Row[]

  // Reload the working copy when new data arrives for this table (unless the user has unsaved edits)
  const [syncedSource, setSyncedSource] = useState<Row[]>(sourceRows)
  if (syncedSource !== sourceRows && !dirty) {
    setSyncedSource(sourceRows)
    setRows(sourceRows.map((r) => ({ ...r })))
  }

  const fields = useMemo(() => datasetFields(dataset), [dataset])
  const columns = useMemo(() => {
    const cols = fields.map((f) => f.key)
    for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k)
    return cols
  }, [fields, rows])
  const typeOf = (k: string) => fields.find((f) => f.key === k)?.type || 'string'

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const all = rows.map((r, i) => ({ r, i }))
    if (!q) return all
    return all.filter(({ r }) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q)))
  }, [rows, filter])

  const switchDataset = (next: QuotationGuideDataset) => {
    if (dirty && !window.confirm('You have unsaved changes. Discard them?')) return
    setDirty(false)
    setFilter('')
    setMessage(null)
    setDataset(next)
    setRows((guide[next] as unknown as Row[]).map((r) => ({ ...r })))
  }

  const setCell = (idx: number, key: string, value: string) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)))
    setDirty(true)
  }

  const addRow = () => {
    const blank: Row = {}
    for (const f of fields) blank[f.key] = f.type === 'number' ? 0 : f.type === 'boolean' ? false : ''
    setRows((prev) => [...prev, blank])
    setFilter('')
    setDirty(true)
  }

  const deleteRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx))
    setDirty(true)
  }

  const save = async () => {
    setBusy('save')
    setMessage(null)
    try {
      const res = await fetchApi('/api/v1/quotation-guide', {
        method: 'PUT',
        body: JSON.stringify({ dataset, rows: normalizeGuideRows(dataset, rows) }),
      })
      setDirty(false)
      onChanged(dataset, res.rows, res.updatedAt || null)
      setMessage({ type: 'ok', text: `Saved ${res.rows.length} rows.` })
    } catch (e) {
      setMessage({ type: 'err', text: errMsg(e) || 'Save failed' })
    } finally {
      setBusy('')
    }
  }

  const reset = async () => {
    if (!window.confirm('Reset this table to the original guide data? Saved edits for this table will be lost.')) return
    setBusy('reset')
    setMessage(null)
    try {
      const res = await fetchApi(`/api/v1/quotation-guide?dataset=${encodeURIComponent(dataset)}`, { method: 'DELETE' })
      setDirty(false)
      onChanged(dataset, res.rows, null)
      setMessage({ type: 'ok', text: 'Reset to default.' })
    } catch (e) {
      setMessage({ type: 'err', text: errMsg(e) || 'Reset failed' })
    } finally {
      setBusy('')
    }
  }

  const download = async () => {
    setBusy('download')
    try {
      const token = (await getValidAccessToken()) || ''
      const res = await fetch(`/api/v1/quotation-guide/template?dataset=${encodeURIComponent(dataset)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || 'Download failed')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `quotation-guide-${dataset}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setMessage({ type: 'err', text: errMsg(e) || 'Download failed' })
    } finally {
      setBusy('')
    }
  }

  const postUpload = async (file: File, isPreview: boolean) => {
    const data = new FormData()
    data.append('file', file)
    data.append('dataset', dataset)
    const token = (await getValidAccessToken()) || ''
    const res = await fetch(`/api/v1/quotation-guide/upload${isPreview ? '?preview=1' : ''}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: data,
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Upload failed')
    return json
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('upload')
    setMessage(null)
    try {
      const json = await postUpload(file, true)
      setPreview({ rows: json.rows || [], columns: json.columns || [], errors: json.errors || [], warnings: json.warnings || [], file })
    } catch (err) {
      setMessage({ type: 'err', text: errMsg(err) || 'Upload failed' })
    } finally {
      setBusy('')
    }
  }

  const confirmUpload = async () => {
    if (!preview) return
    setBusy('confirm')
    try {
      const json = await postUpload(preview.file, false)
      setPreview(null)
      setDirty(false)
      onChanged(dataset, json.rows, json.updatedAt || null)
      setMessage({ type: 'ok', text: `Sheet uploaded: ${json.rows.length} rows saved.` })
    } catch (err) {
      setMessage({ type: 'err', text: errMsg(err) || 'Upload failed' })
    } finally {
      setBusy('')
    }
  }

  // Diff of the uploaded sheet against the saved rows (by position)
  const diff = useMemo(() => {
    if (!preview) return null
    const cur = sourceRows
    const n = preview.rows
    let changed = 0
    const changedIdx = new Set<number>()
    for (let i = 0; i < Math.min(cur.length, n.length); i++) {
      if (JSON.stringify(cur[i]) !== JSON.stringify(n[i])) {
        changed++
        changedIdx.add(i)
      }
    }
    return {
      changed,
      changedIdx,
      added: Math.max(0, n.length - cur.length),
      removed: Math.max(0, cur.length - n.length),
    }
  }, [preview, sourceRows])

  const label = QUOTATION_GUIDE_DATASETS.find((d) => d.name === dataset)?.label || dataset

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          <div className="flex items-center gap-2">
            <label className="text-[11px] font-bold text-slate-500 uppercase">Table</label>
            <select
              value={dataset}
              onChange={(e) => switchDataset(e.target.value as QuotationGuideDataset)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-blue-600"
            >
              {QUOTATION_GUIDE_DATASETS.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.label}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500 font-medium">
              {rows.length} rows • {updatedAt[dataset] ? `Last saved ${new Date(updatedAt[dataset]).toLocaleString()}` : 'Original data'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={addRow} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer">
              <Plus size={13} /> Add row
            </button>
            <button type="button" onClick={download} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Download size={13} /> {busy === 'download' ? 'Preparing…' : 'Download sheet'}
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Upload size={13} /> {busy === 'upload' ? 'Reading…' : 'Upload sheet'}
            </button>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={onFile} />
            <button type="button" onClick={reset} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <RotateCcw size={13} /> {busy === 'reset' ? 'Resetting…' : 'Reset to default'}
            </button>
            <button type="button" onClick={save} disabled={!!busy || !dirty} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-700 text-white hover:bg-blue-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Save size={13} /> {busy === 'save' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Search in ${label}…`}
          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
        />
        {dirty && <p className="text-[11px] font-bold text-amber-700">Unsaved changes — click Save.</p>}
        {message && (
          <p className={`text-xs font-bold ${message.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>{message.text}</p>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-auto max-h-[70vh]">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 sticky top-0 z-10">
            <tr>
              <th className="px-2 py-2 text-left font-black text-slate-500 w-10">#</th>
              {columns.map((c) => (
                <th key={c} className="px-2 py-2 text-left font-black text-slate-700 whitespace-nowrap">
                  {c}
                  {typeOf(c) !== 'string' && <span className="ml-1 font-medium text-slate-400">({typeOf(c)})</span>}
                </th>
              ))}
              <th className="px-2 py-2 w-10" />
            </tr>
          </thead>
          <tbody>
            {visible.map(({ r, i }) => (
              <tr key={i} className="border-t border-slate-100 align-top">
                <td className="px-2 py-1.5 text-slate-400 font-bold">{i + 1}</td>
                {columns.map((c) => {
                  const val = r[c] === null || r[c] === undefined ? '' : String(r[c])
                  const long = typeOf(c) === 'string' && (val.length > 30 || val.includes('\n'))
                  return (
                    <td key={c} className="px-1 py-1 min-w-[110px]">
                      {long ? (
                        <textarea
                          value={val}
                          onChange={(e) => setCell(i, c, e.target.value)}
                          rows={Math.min(6, Math.max(2, val.split('\n').length))}
                          className="w-full min-w-[220px] bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 outline-none focus:border-blue-600"
                        />
                      ) : (
                        <input
                          value={val}
                          onChange={(e) => setCell(i, c, e.target.value)}
                          inputMode={typeOf(c) === 'number' ? 'decimal' : undefined}
                          className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 outline-none focus:border-blue-600"
                        />
                      )}
                    </td>
                  )
                })}
                <td className="px-2 py-1.5">
                  <button type="button" onClick={() => deleteRow(i)} title="Delete row" className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer">
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="px-3 py-6 text-center text-slate-500 font-medium">
                  No rows
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {preview && diff && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-black text-slate-900">Upload preview — {label}</h3>
                <p className="text-[11px] text-slate-500 font-medium">{preview.file.name}</p>
              </div>
              <button type="button" onClick={() => setPreview(null)} className="p-1 rounded hover:bg-slate-100 cursor-pointer" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="px-5 py-3 space-y-2 border-b border-slate-100">
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="px-2 py-1 rounded bg-slate-100 text-slate-700">Now: {sourceRows.length} rows</span>
                <span className="px-2 py-1 rounded bg-blue-50 text-blue-800">Sheet: {preview.rows.length} rows</span>
                <span className="px-2 py-1 rounded bg-amber-50 text-amber-800">Changed: {diff.changed}</span>
                <span className="px-2 py-1 rounded bg-emerald-50 text-emerald-800">Added: {diff.added}</span>
                <span className="px-2 py-1 rounded bg-rose-50 text-rose-800">Removed: {diff.removed}</span>
              </div>
              {preview.errors.map((e, i) => (
                <p key={`e${i}`} className="text-xs font-bold text-rose-600">✖ {e}</p>
              ))}
              {preview.warnings.map((w, i) => (
                <p key={`w${i}`} className="text-xs font-semibold text-amber-700">⚠ {w}</p>
              ))}
            </div>
            <div className="overflow-auto flex-1">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="px-2 py-2 text-left font-black text-slate-500">#</th>
                    {preview.columns.map((c) => (
                      <th key={c} className="px-2 py-2 text-left font-black text-slate-700 whitespace-nowrap">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 200).map((r, i) => {
                    const isNew = i >= sourceRows.length
                    const isChanged = diff.changedIdx.has(i)
                    return (
                      <tr key={i} className={`border-t border-slate-100 align-top ${isNew ? 'bg-emerald-50' : isChanged ? 'bg-amber-50' : ''}`}>
                        <td className="px-2 py-1 text-slate-400 font-bold">{i + 1}</td>
                        {preview.columns.map((c) => {
                          const old = isChanged ? (sourceRows[i] as Row)[c] : undefined
                          const cellChanged = isChanged && String(old ?? '') !== String(r[c] ?? '')
                          return (
                            <td key={c} className={`px-2 py-1 whitespace-pre-line max-w-[260px] ${cellChanged ? 'font-bold text-amber-900' : 'text-slate-700'}`} title={cellChanged ? `Was: ${String(old ?? '')}` : undefined}>
                              {String(r[c] ?? '')}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {preview.rows.length > 200 && (
                <p className="px-5 py-2 text-[11px] text-slate-500">Showing the first 200 of {preview.rows.length} rows.</p>
              )}
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200">
              <button type="button" onClick={() => setPreview(null)} className="px-4 py-2 rounded-lg text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmUpload}
                disabled={busy === 'confirm' || preview.errors.length > 0}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-700 text-white hover:bg-blue-800 cursor-pointer disabled:opacity-50"
              >
                {busy === 'confirm' ? 'Saving…' : `Confirm & replace ${preview.rows.length} rows`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : ''
}
