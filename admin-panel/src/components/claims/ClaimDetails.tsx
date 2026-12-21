"use client"

import React from 'react'
import { ExternalLink, FileText, Pencil, X } from 'lucide-react'
import { formatDateDMY } from '@/lib/date-format'
import { displayAnswer } from '@/lib/form-logic'
import { fileNameOf, openFile } from '@/lib/private-upload'
import { CLAIM_SECTIONS, ClaimField, columnOf, pendingFields, splitRefs } from './claimFields'

function show(f: ClaimField, claim: any): string {
  const v = claim[columnOf(f)]
  if (v === null || v === undefined || v === '') return ''
  if (f.type === 'date') return formatDateDMY(v)
  if (f.type === 'time') return /^\d{2}:\d{2}$/.test(v) ? displayAnswer('time', v) : String(v)
  if (f.key === 'estimatedLoss') return `₹${Number(v).toLocaleString('en-IN')}`
  return String(v)
}

/** Every answer of one claim; unanswered ones show as Pending. */
export default function ClaimDetails({ claim, onClose, onEdit }: { claim: any; onClose: () => void; onEdit: () => void }) {
  const pending = pendingFields(claim)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/60">
      <div role="dialog" aria-modal="true" aria-labelledby="claim-details-title" className="bg-white rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-gray-200 flex items-start justify-between gap-4">
          <div>
            <h3 id="claim-details-title" className="text-lg font-bold text-gray-900">
              {claim.vehicleNumber || 'Claim'} <span className="text-gray-500 font-semibold">{claim.claimNumber || ''}</span>
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Filed {formatDateDMY(claim.filedDate)}{claim.assignee?.fullName ? ` by ${claim.assignee.fullName}` : ''}
              {' · '}{String(claim.status || '').replace(/_/g, ' ')}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 cursor-pointer"><X size={20} /></button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto overscroll-contain">
          <p className={`text-xs font-semibold rounded-xl px-3.5 py-2.5 border ${pending.length ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
            {pending.length ? `${pending.length} pending: ${pending.map((f) => f.label).join(', ')}` : 'All details and documents are in.'}
          </p>
          {CLAIM_SECTIONS.map((s) => (
            <section key={s.title}>
              <h4 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-2 mb-3">{s.title}</h4>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                {s.fields.map((f) => (
                  <div key={f.key} className="min-w-0">
                    <dt className="text-[11px] font-semibold text-gray-500">{f.label}</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-gray-900 break-words">
                      {f.type === 'file' && splitRefs(claim[columnOf(f)]).length > 0 ? (
                        <span className="flex flex-col items-start gap-1">
                          {splitRefs(claim[columnOf(f)]).map((ref) => (
                            <button key={ref} onClick={() => openFile(ref)} className="max-w-full inline-flex items-center gap-1.5 text-blue-700 hover:underline cursor-pointer">
                              <FileText size={14} className="shrink-0" /><span className="truncate">{fileNameOf(ref)}</span><ExternalLink size={12} className="shrink-0" />
                            </button>
                          ))}
                        </span>
                      ) : (
                        show(f, claim) || <span className="text-xs font-bold text-amber-700">Pending</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex justify-end gap-3">
          <button onClick={onClose} className="px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer">Close</button>
          <button onClick={onEdit} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer">
            <Pencil size={15} /> {pending.length ? 'Add pending details' : 'Edit'}
          </button>
        </div>
      </div>
    </div>
  )
}
