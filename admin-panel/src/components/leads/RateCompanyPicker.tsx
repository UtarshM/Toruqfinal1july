'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { matchesSearch, type RateOption } from '@/lib/policy-form-options'

/** Searchable pick list of the Rate Calculator's companies. Arrow keys, Enter and Escape work. */
export default function RateCompanyPicker({ label, options, value, valueName, className, onSelect }: {
  label: string
  options: RateOption[]
  value: string
  /** Shown when the saved company is no longer in the list */
  valueName: string
  className: string
  onSelect: (option: RateOption) => void
}) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [at, setAt] = useState(0)
  const shown = options.filter((o) => matchesSearch(o.name, search))
  const selected = options.find((o) => o.id === value)?.name || (value ? valueName || 'Selected company' : '')

  const show = () => {
    if (open) return
    setSearch('')
    setAt(Math.max(0, options.findIndex((o) => o.id === value)))
    setOpen(true)
  }
  const pick = (o?: RateOption) => {
    if (!o) return
    onSelect(o)
    setOpen(false)
  }

  useEffect(() => {
    if (open) box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, at])

  return (
    <div ref={box} className="relative" onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false) }}>
      <label htmlFor={id} className="text-[11px] font-bold text-slate-600 block mb-1">{label}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[at] ? `${id}-${at}` : undefined}
        autoComplete="off"
        className={`${className} pr-8`}
        placeholder={open && selected ? selected : 'Search segment & company, e.g. icici 7501'}
        value={open ? search : selected}
        title={selected}
        onFocus={show}
        onClick={show}
        onChange={(e) => { setOpen(true); setSearch(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) return show()
            setAt((i) => Math.min(shown.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))))
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            pick(shown[at])
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation()
            setOpen(false)
          }
        }}
      />
      <ChevronDown size={14} className="pointer-events-none absolute right-3 bottom-2.5 text-slate-400" />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute z-20 left-0 right-0 top-full mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
          {shown.map((o, i) => (
            <li
              key={o.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              // Keeps the focus in the search box, so the list is not closed before the click
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
              className={`cursor-pointer px-3 py-2 text-xs font-bold ${i === at ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              {o.name}
            </li>
          ))}
          {!shown.length && (
            <li className="px-3 py-2 text-xs text-slate-500">
              {options.length ? 'Nothing matches your search.' : 'The list could not load. Please close and open this form again.'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
