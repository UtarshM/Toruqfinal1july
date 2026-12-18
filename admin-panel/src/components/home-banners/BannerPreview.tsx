"use client"
import React from 'react'
import { Share2 } from 'lucide-react'
import type { BannerForm, BannerKind, RateChange } from './types'

interface Props {
  kind: BannerKind
  form: BannerForm
  rateChanges?: RateChange[]
}

export default function BannerPreview({ kind, form, rateChanges }: Props) {
  const autoRates = kind === 'rates' && !form.body.trim() && rateChanges && rateChanges.length > 0
  const isSocial = kind === 'social'

  return (
    <div className="w-full max-w-[300px] mx-auto">
      <div className="rounded-[28px] border-[6px] border-gray-900 bg-gray-50 p-3 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-gray-300" />
        <div
          className={`relative overflow-hidden rounded-2xl p-4 text-white shadow-md ${form.isActive ? '' : 'opacity-50'}`}
          style={{ backgroundColor: form.bgColor }}
        >
          {isSocial && form.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.imageUrl} alt="" className="mb-3 aspect-square w-full rounded-xl object-cover bg-white/10" />
          )}
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              {form.title && <p className="text-base font-bold leading-tight break-words">{form.title}</p>}
              {form.subtitle && <p className="mt-1 text-xs text-white/80 break-words">{form.subtitle}</p>}
            </div>
            {!isSocial && form.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover bg-white/10" />
            )}
          </div>

          {form.body.trim() ? (
            <p className="mt-2 whitespace-pre-line text-xs text-white/90 break-words">{form.body}</p>
          ) : autoRates ? (
            <ul className="mt-2 space-y-0.5 text-xs text-white/90">
              {rateChanges!.map((c, i) => (
                <li key={i} className="truncate">
                  {c.company} · {c.category}: <span className="font-bold">{c.percentage}%</span>
                </li>
              ))}
            </ul>
          ) : null}

          {isSocial && form.shareText && (
            <p className="mt-2 rounded-lg bg-white/15 p-2 text-[11px] italic text-white/90 whitespace-pre-line break-words">
              {form.shareText}
            </p>
          )}

          {(form.ctaLabel || isSocial) && (
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold" style={{ color: form.bgColor }}>
              {isSocial && <Share2 size={12} />}
              {form.ctaLabel || 'Share'}
            </span>
          )}

          {!form.title && !form.subtitle && !form.body && !form.imageUrl && !autoRates && (
            <p className="text-xs text-white/70">Empty slide</p>
          )}
        </div>
        <p className="mt-2 text-center text-[10px] text-gray-400">{form.isActive ? 'Visible on Home' : 'Hidden (inactive)'}</p>
      </div>
    </div>
  )
}
