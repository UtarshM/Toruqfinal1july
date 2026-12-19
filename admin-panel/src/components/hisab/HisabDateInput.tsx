"use client"

import React, { useRef, useState } from 'react'
import { Calendar } from 'lucide-react'

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY' (Hisab always shows Indian date order). */
export function isoToDmy(iso: string | null | undefined): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/** 'DD/MM/YYYY' (or D/M/YYYY, DD-MM-YYYY) -> 'YYYY-MM-DD', or '' if not a real date. */
export function dmyToIso(dmy: string): string {
  const m = String(dmy || '').trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (!m) return ''
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : ''
}

interface Props {
  /** ISO 'YYYY-MM-DD' (or '' when the typed text is not a valid date). */
  value: string
  /** Called with ISO 'YYYY-MM-DD', or '' while the typed text is invalid / after `max`. */
  onChange: (iso: string) => void
  /** Latest allowed ISO date. */
  max?: string
  className?: string
  ariaLabel?: string
}

/**
 * DD/MM/YYYY text box + calendar button that opens a hidden native date picker.
 * Avoids <input type="date"> display, which follows the browser locale (mm/dd/yyyy).
 */
export default function HisabDateInput({ value, onChange, max, className = '', ariaLabel = 'Date' }: Props) {
  const [text, setText] = useState(isoToDmy(value))
  const [prevValue, setPrevValue] = useState(value)
  const pickerRef = useRef<HTMLInputElement>(null)

  // Follow external changes (e.g. "Today", day arrows) without clobbering what is being typed.
  if (value !== prevValue) {
    setPrevValue(value)
    if (value && value !== dmyToIso(text)) setText(isoToDmy(value))
  }

  const emit = (iso: string) => onChange(iso)

  const onTextChange = (raw: string) => {
    let t = raw.replace(/[^\d/-]/g, '').slice(0, 10)
    const digits = t.replace(/\D/g, '')
    if (!/[/-]/.test(t) && digits.length === 8) t = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
    setText(t)
    const iso = dmyToIso(t)
    emit(iso && (!max || iso <= max) ? iso : '')
  }

  const openPicker = () => {
    const el = pickerRef.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      el.focus()
      el.click()
    }
  }

  const typedIso = dmyToIso(text)
  const invalid = text.length > 0 && (!typedIso || (!!max && typedIso > max))

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD/MM/YYYY"
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        aria-label={`${ariaLabel} (DD/MM/YYYY)`}
        aria-invalid={invalid}
        className={`${className} pr-10 ${invalid ? '!border-rose-400' : ''}`}
      />
      <button
        type="button"
        onClick={openPicker}
        title="Pick date"
        aria-label={`Pick ${ariaLabel.toLowerCase()} from calendar`}
        className="absolute right-2 p-1 rounded-md text-slate-500 hover:text-[#002FA7] hover:bg-slate-100 cursor-pointer"
      >
        <Calendar size={16} />
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        max={max}
        value={typedIso || value || ''}
        onChange={(e) => {
          const iso = e.target.value
          if (!iso) return
          setText(isoToDmy(iso))
          emit(!max || iso <= max ? iso : '')
        }}
        className="absolute right-2 bottom-0 w-6 h-0 opacity-0 pointer-events-none"
      />
    </div>
  )
}
