// Shared option lists + helpers for the policy submission form.
// Keep values identical to the mobile app.

export const POLICY_TYPES = [
  'Normal Full (50% vadu Confirmation)',
  'Nil Dep',
  'Third Party (Third party vadu confirmation)',
  'Own Damage only',
] as const

export const DEFAULT_POLICY_TYPE = 'Nil Dep'

export const FUEL_TYPES = [
  'Only Petrol',
  'Petrol + External CNG',
  'Inbuilt CNG',
  'Diesel',
  'Electric',
] as const

export const VEHICLE_CLASSES = [
  'Private Vehicle',
  'Commercial Vehicle',
  'GCV - Goods Carrying / Loading Vehicle',
  'Other / MISC D',
] as const

export const VC_PRIVATE = 'Private Vehicle'
export const VC_COMMERCIAL = 'Commercial Vehicle'
export const VC_GCV = 'GCV - Goods Carrying / Loading Vehicle'
export const VC_OTHER = 'Other / MISC D'

export const VEHICLE_SUBS: Record<string, readonly string[]> = {
  [VC_PRIVATE]: ['2W', 'LMV'],
  [VC_COMMERCIAL]: ['3W', 'Taxi / Maxi', 'Bus (Passenger, Staff, School Bus)'],
  [VC_GCV]: ['3W GCV - Loading Rixa', 'LGV / MGV / HGV', 'Commercial Tractor'],
  [VC_OTHER]: ['Agriculture Tractor', 'Trailer', 'Other Vehicle'],
}

export const GCV_HEAVY = 'LGV / MGV / HGV'

export const VEHICLE_TYPE_COMBINED: readonly string[] = VEHICLE_CLASSES.flatMap((c) =>
  (VEHICLE_SUBS[c] || []).map((s) => `${c} → ${s}`),
)

/** Gujarat Permit is compulsory for Commercial Vehicle, or GCV with GVW above 3000 kg. */
export function needsGujaratPermit(vehicleClass: unknown, gvw: unknown): boolean {
  if (vehicleClass === VC_COMMERCIAL) return true
  return vehicleClass === VC_GCV && Number(String(gvw ?? '').replace(/[^0-9.]/g, '')) > 3000
}

/** CF + National Permit expiry are shown for Commercial Vehicle or GCV. */
export function needsCfAndNationalPermit(vehicleClass: unknown): boolean {
  return vehicleClass === VC_COMMERCIAL || vehicleClass === VC_GCV
}

export function normalizePolicyType(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return DEFAULT_POLICY_TYPE
  if ((POLICY_TYPES as readonly string[]).includes(raw)) return raw
  const lower = raw.toLowerCase()
  if (lower === 'comprehensive') return 'Normal Full (50% vadu Confirmation)'
  if (lower.includes('nil dep') || lower.includes('zero')) return 'Nil Dep'
  if (lower === 'tp' || lower === 'third party (tp)' || lower === 'third party') return 'Third Party (Third party vadu confirmation)'
  if (lower === 'od' || lower === 'own damage (od)' || lower === 'own damage') return 'Own Damage only'
  return raw
}

export interface GvwClassInfo {
  cls: 'LGV' | 'MGV' | 'HGV'
  range: string
}

export function gvwClassOf(gvw: unknown): GvwClassInfo | null {
  const n = Number(String(gvw ?? '').replace(/[^0-9.]/g, ''))
  if (!String(gvw ?? '').trim() || !Number.isFinite(n) || n < 0) return null
  if (n <= 7500) return { cls: 'LGV', range: '0 – 7500 GVW' }
  if (n <= 12000) return { cls: 'MGV', range: '7501 – 12000 GVW' }
  return { cls: 'HGV', range: 'Above 12000 GVW' }
}

export interface VehicleSteps {
  vehicleClass: string
  vehicleSub: string
  gvw: string
}

export function buildVehicleType(s: Partial<VehicleSteps>): string {
  if (!s.vehicleClass) return ''
  const parts: string[] = [s.vehicleClass]
  if (s.vehicleSub) {
    parts.push(s.vehicleSub)
    if (s.vehicleSub === GCV_HEAVY) {
      const c = gvwClassOf(s.gvw)
      if (c) parts.push(`${c.cls} (GVW ${String(s.gvw).trim()} kg)`)
    }
  }
  return parts.join(' → ')
}

function gvwFrom(v: string, g: string): string {
  if (g) return g
  const m = v.match(/GVW\s*([0-9.]+)/i)
  return m ? m[1] : ''
}

/**
 * Derive the 2-step selects from stored form data. Accepts the current keys,
 * the previous 3-step keys (vehicleClass 'Commercial' + vehicleSub PCV/GCV/Other + gcvType)
 * and legacy combined vehicleType strings.
 */
export function deriveVehicleSteps(
  vehicleType: unknown,
  gvw?: unknown,
  prev?: { vehicleClass?: unknown; vehicleSub?: unknown; gcvType?: unknown },
): VehicleSteps {
  const v = String(vehicleType ?? '')
  const g = gvw !== undefined && gvw !== null ? String(gvw) : ''
  const out: VehicleSteps = { vehicleClass: '', vehicleSub: '', gvw: g }

  // Current keys
  const pc = String(prev?.vehicleClass ?? '')
  const ps = String(prev?.vehicleSub ?? '')
  if ((VEHICLE_CLASSES as readonly string[]).includes(pc)) {
    const sub = (VEHICLE_SUBS[pc] || []).includes(ps) ? ps : ''
    return { vehicleClass: pc, vehicleSub: sub, gvw: sub === GCV_HEAVY ? gvwFrom(v, g) : '' }
  }
  // Previous 3-step keys
  if (pc === 'Commercial') {
    if (ps === 'PCV') return { ...deriveFromString(v, g, VC_COMMERCIAL), vehicleClass: VC_COMMERCIAL }
    if (ps === 'GCV') {
      const gt = String(prev?.gcvType ?? '')
      if (gt === GCV_HEAVY) return { vehicleClass: VC_GCV, vehicleSub: GCV_HEAVY, gvw: gvwFrom(v, g) }
      if (gt === '3W GCV - Loading Rixa') return { vehicleClass: VC_GCV, vehicleSub: gt, gvw: '' }
      return { ...deriveFromString(v, g, VC_GCV), vehicleClass: VC_GCV }
    }
    if (ps === 'Other') return { ...deriveFromString(v, g, VC_OTHER), vehicleClass: VC_OTHER }
  }
  if (!v.trim()) return pc === 'Private Vehicle' ? { ...out, vehicleClass: VC_PRIVATE } : out
  return deriveFromString(v, g)
}

function deriveFromString(v: string, g: string, hint?: string): VehicleSteps {
  const out: VehicleSteps = { vehicleClass: '', vehicleSub: '', gvw: '' }
  if (/private/i.test(v)) {
    out.vehicleClass = VC_PRIVATE
    if (/2\s*wheeler|\b2W\b/i.test(v)) out.vehicleSub = '2W'
    else if (/LMV/i.test(v)) out.vehicleSub = 'LMV'
    return out
  }
  if (/3W GCV|Loading Rixa/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: '3W GCV - Loading Rixa', gvw: '' }
  if (/LGV \/ MGV \/ HGV|\b(LGV|MGV|HGV)\b/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: GCV_HEAVY, gvw: gvwFrom(v, g) }
  if (/Commercial Tractor/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: 'Commercial Tractor', gvw: '' }
  if (/Agricultur/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Agriculture Tractor', gvw: '' }
  if (/Trailer/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Trailer', gvw: '' }
  if (/Other Vehicle/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Other Vehicle', gvw: '' }
  if (/\bBus\b/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: 'Bus (Passenger, Staff, School Bus)', gvw: '' }
  if (/Taxi|Maxi/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: 'Taxi / Maxi', gvw: '' }
  if (/\(PCV\)\s*→?\s*3W|PCV.*\b3W\b|Commercial Vehicle\s*→\s*3W/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: '3W', gvw: '' }
  if (/\(PCV\)|→\s*PCV|Commercial Vehicle/i.test(v)) return { ...out, vehicleClass: VC_COMMERCIAL }
  if (/GCV/i.test(v)) return { ...out, vehicleClass: VC_GCV }
  if (/MISC|Other|Tractor/i.test(v)) return { ...out, vehicleClass: VC_OTHER }
  if (hint) return { ...out, vehicleClass: hint }
  if (/commercial/i.test(v)) return { ...out, vehicleClass: VC_COMMERCIAL }
  return out
}
