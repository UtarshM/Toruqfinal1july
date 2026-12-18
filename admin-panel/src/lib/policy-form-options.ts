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

export const VEHICLE_CLASSES = ['Private Vehicle', 'Commercial'] as const

export const VEHICLE_SUBS: Record<string, readonly string[]> = {
  'Private Vehicle': ['2W', 'LMV'],
  Commercial: ['PCV', 'GCV', 'Other'],
}

export const GCV_TYPES = ['3W GCV - Loading Rixa', 'LGV / MGV / HGV'] as const
export const GCV_HEAVY = 'LGV / MGV / HGV'

export const VEHICLE_TYPE_COMBINED = [
  'Private Vehicle → 2W',
  'Private Vehicle → LMV',
  'Commercial → PCV',
  'Commercial → GCV → 3W GCV - Loading Rixa',
  'Commercial → GCV → LGV / MGV / HGV',
  'Commercial → Other',
] as const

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
  gcvType: string
  gvw: string
}

export function buildVehicleType(s: Partial<VehicleSteps>): string {
  const parts: string[] = []
  if (!s.vehicleClass) return ''
  parts.push(s.vehicleClass)
  if (s.vehicleSub) {
    parts.push(s.vehicleSub)
    if (s.vehicleSub === 'GCV' && s.gcvType) {
      if (s.gcvType === GCV_HEAVY) {
        const c = gvwClassOf(s.gvw)
        parts.push(c ? `${c.cls} (GVW ${String(s.gvw).trim()} kg)` : GCV_HEAVY)
      } else {
        parts.push(s.gcvType)
      }
    }
  }
  return parts.join(' → ')
}

/** Derive dependent-select steps from a (possibly legacy) combined vehicleType string. */
export function deriveVehicleSteps(vehicleType: unknown, gvw?: unknown): VehicleSteps {
  const v = String(vehicleType ?? '')
  const g = gvw !== undefined && gvw !== null ? String(gvw) : ''
  const out: VehicleSteps = { vehicleClass: '', vehicleSub: '', gcvType: '', gvw: g }
  if (!v.trim()) return out

  if (/private/i.test(v)) {
    out.vehicleClass = 'Private Vehicle'
    if (/2\s*wheeler|\b2W\b/i.test(v)) out.vehicleSub = '2W'
    else if (/LMV/i.test(v)) out.vehicleSub = 'LMV'
    return out
  }
  if (/\(PCV\)|→\s*PCV/i.test(v)) {
    return { ...out, vehicleClass: 'Commercial', vehicleSub: 'PCV' }
  }
  if (/3W GCV/i.test(v)) {
    return { ...out, vehicleClass: 'Commercial', vehicleSub: 'GCV', gcvType: '3W GCV - Loading Rixa' }
  }
  if (/LGV \/ MGV \/ HGV|\b(LGV|MGV|HGV)\b/i.test(v)) {
    let gv = g
    if (!gv) {
      const m = v.match(/GVW\s*([0-9.]+)/i)
      if (m) gv = m[1]
    }
    return { ...out, vehicleClass: 'Commercial', vehicleSub: 'GCV', gcvType: GCV_HEAVY, gvw: gv }
  }
  if (/MISC|Other|Tractor|Trailer/i.test(v)) {
    return { ...out, vehicleClass: 'Commercial', vehicleSub: 'Other' }
  }
  if (/→\s*GCV/i.test(v)) return { ...out, vehicleClass: 'Commercial', vehicleSub: 'GCV' }
  if (/commercial/i.test(v)) return { ...out, vehicleClass: 'Commercial' }
  return out
}
