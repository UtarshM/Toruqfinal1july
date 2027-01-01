// Shared option lists + helpers for the policy submission form.
// Keep values identical to the mobile app.

export const PT_NORMAL_FULL = 'Normal Full (50%)'
export const PT_NIL_DEP_100 = 'Nil Dep with 100% IMT 23'
export const PT_NIL_DEP_50 = 'Nil Dep with 50% IMT 23'
export const PT_TP_OWNER_PA = 'Third Party with Owner PA'
export const PT_TP = 'Third Party'

export const POLICY_TYPES = [
  PT_NORMAL_FULL,
  PT_NIL_DEP_100,
  PT_NIL_DEP_50,
  PT_TP,
] as const

export const DEFAULT_POLICY_TYPE = PT_NIL_DEP_100

/** NCB + Inspection are shown only for Normal Full and both Nil Dep types. */
export function showsNcbAndInspection(policyType: unknown): boolean {
  return policyType === PT_NORMAL_FULL || policyType === PT_NIL_DEP_100 || policyType === PT_NIL_DEP_50
}

export const NCB_WITH = 'With NCB'
export const NCB_WITHOUT = 'Without NCB'
export const NCB_STATUSES = [NCB_WITH, NCB_WITHOUT] as const
export const NCB_REASONS = ['RC Based', 'Claim in PYP', 'Name Transfer in PYP', 'New Name thi Insurance karvo'] as const

/** Map stored ncbStatus / legacy lowercase `ncb` to 'With NCB' | 'Without NCB' | ''. */
export function normalizeNcbStatus(ncbStatus: unknown, legacyNcb?: unknown): string {
  for (const v of [ncbStatus, legacyNcb]) {
    const l = String(v ?? '').trim().toLowerCase()
    if (!l) continue
    if (l.startsWith('without') || l === 'no') return NCB_WITHOUT
    if (l.startsWith('with') || l === 'yes') return NCB_WITH
  }
  return ''
}

export const INSPECTION_NA = 'N.A'
export const INSPECTION_OPTIONS = [INSPECTION_NA, 'Approved without Declaration', 'Approved on Declaration'] as const

export function normalizeInspectionStatus(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return INSPECTION_NA
  if ((INSPECTION_OPTIONS as readonly string[]).includes(raw)) return raw
  const l = raw.toLowerCase()
  if (l === 'not applicable' || l === 'not required' || l === 'n.a.' || l === 'na') return INSPECTION_NA
  if (l === 'approved') return 'Approved without Declaration'
  if (l === 'approved on declaration') return 'Approved on Declaration'
  return raw
}

export const RATE_TYPES = ['Torque (Full Policy)', 'Angel (Half Policy)'] as const
export const RATE_TYPE_SUBS = ['LGV / MGV / HGV', 'Commercial Tractor', 'Taxi (upto 6+1 Seater)'] as const
export function showsRateType(vehicleSub: unknown): boolean {
  return (RATE_TYPE_SUBS as readonly string[]).includes(String(vehicleSub ?? ''))
}

export const BODY_TYPES = ['As per RC Book', 'As per Actual Vehicle'] as const

/** Baki = Rs from Customer − Received (never negative). */
export function computeBaki(rsFromCustomer: unknown, receivedAmount: unknown): number {
  const total = Number(String(rsFromCustomer ?? '').replace(/[^0-9.]/g, '')) || 0
  const rec = Number(String(receivedAmount ?? '').replace(/[^0-9.]/g, '')) || 0
  return Math.max(0, total - rec)
}

export interface PolicyDocSlot {
  key: string
  label: string
  required: boolean
}

/** Document slots, in display order. NCB_CONFIRMATION_SS is added when With NCB. */
export const POLICY_DOCUMENT_SLOTS: readonly PolicyDocSlot[] = [
  { key: 'RC_BOOK', label: 'RC Book', required: true },
  { key: 'QUOTATION', label: 'Quotation (If applicable)', required: false },
  { key: 'PREVIOUS_POLICY', label: 'PYP (If applicable)', required: false },
  { key: 'PAN_CARD', label: 'Pan Card (not compulsory)', required: false },
  { key: 'AADHAAR_CARD', label: 'Aadhaar Card', required: true },
  { key: 'VEHICLE_PHOTO', label: 'Vehicle Photos', required: true },
  { key: 'GST_CERTIFICATE', label: 'GST Certificate (If applicable)', required: false },
  { key: 'CONFIRMATION_SS', label: 'Confirmation SS', required: false },
  { key: 'INSPECTION_REPORT', label: 'Inspection Report (If applicable)', required: false },
  { key: 'CHEQUE_PHOTO', label: 'Cheque Photo (If applicable)', required: false },
  { key: 'OTHER_DOCUMENTS', label: 'Other documents (if any)', required: false },
]
export const NCB_DOC_SLOT: PolicyDocSlot = { key: 'NCB_CONFIRMATION_SS', label: 'NCB Confirmation SS', required: true }

export function documentSlotsFor(ncbStatus: unknown): PolicyDocSlot[] {
  const slots = [...POLICY_DOCUMENT_SLOTS]
  if (ncbStatus === NCB_WITH) slots.push(NCB_DOC_SLOT)
  return slots
}

export const FUEL_TYPES = [
  'Only Petrol',
  'Petrol + External CNG',
  'Inbuilt CNG',
  'Diesel',
  'Electric',
] as const

export const VC_PRIVATE = 'Private Vehicle'
export const VC_COMMERCIAL = 'Commercial Vehicle'
export const VC_REMAINING = 'Remaining Vehicles'
/** Legacy class names — GCV maps to Commercial Vehicle, Other / MISC D to Remaining Vehicles. */
export const VC_GCV = 'GCV - Goods Carrying / Loading Vehicle'
export const VC_OTHER = 'Other / MISC D'

export const VEHICLE_CLASSES = [VC_PRIVATE, VC_COMMERCIAL, VC_REMAINING] as const

export const SUB_3W_PASSENGER = '3W (Passenger)'
export const PCV_TAXI = 'Taxi (upto 6+1 Seater)'
export const PCV_BUS = 'Passenger Bus (above 6+1 Seater)'
export const PCV_SCHOOL_BUS = 'School Bus'
export const GCV_3W = '3W GCV - Loading Rixa'
export const GCV_HEAVY = 'LGV / MGV / HGV'
export const GCV_TRACTOR = 'Commercial Tractor'
/** Legacy sub values (no longer options). */
export const LEGACY_PCV_BUS = 'Bus (Passenger, Staff, School Bus)'
export const LEGACY_TAXI_MAXI = 'Taxi / Maxi'

export const PASSENGER_SUBS = [SUB_3W_PASSENGER, PCV_TAXI, PCV_BUS, PCV_SCHOOL_BUS] as const
export const GOODS_SUBS = [GCV_3W, GCV_HEAVY, GCV_TRACTOR] as const
export const REMAINING_SUBS = ['Agriculture Tractor', 'Trailer / Trolley', 'Ambulance / Hearses'] as const

export const VEHICLE_SUBS: Record<string, readonly string[]> = {
  [VC_PRIVATE]: ['2W', 'LMV'],
  [VC_COMMERCIAL]: [...PASSENGER_SUBS, ...GOODS_SUBS],
  [VC_REMAINING]: REMAINING_SUBS,
}

/** Dropdown label for a vehicle sub: commercial subs show their group (PCV / GCV). The saved value has no prefix. */
export function vehicleSubLabel(value: string): string {
  if ((PASSENGER_SUBS as readonly string[]).includes(value)) return `PCV · ${value}`
  if ((GOODS_SUBS as readonly string[]).includes(value)) return `GCV · ${value}`
  return value
}

/** Goods subs (3W GCV, LGV / MGV / HGV, Commercial Tractor) need a GVW entry. */
export const isGoodsSub = (sub: unknown): boolean => (GOODS_SUBS as readonly string[]).includes(String(sub ?? ''))

export const VEHICLE_TYPE_COMBINED: readonly string[] = VEHICLE_CLASSES.flatMap((c) =>
  (VEHICLE_SUBS[c] || []).map((s) => `${c} → ${s}`),
)

const subOwner = (sub: string): string =>
  VEHICLE_CLASSES.find((c) => (VEHICLE_SUBS[c] || []).includes(sub)) || ''

/**
 * Map any saved class/sub pair (current or legacy) onto the current options.
 * `text` is the saved combined vehicleType, used to tell a School Bus apart.
 */
export function mapLegacyVehicle(cls: string, sub: string, text = ''): { vehicleClass: string; vehicleSub: string } {
  let c = cls
  if (c === VC_GCV || c === 'Commercial') c = VC_COMMERCIAL
  const owner = subOwner(sub)
  if (owner && (c !== VC_PRIVATE || owner === VC_PRIVATE)) return { vehicleClass: owner, vehicleSub: sub }
  const schoolText = `${sub} ${text}`.split(LEGACY_PCV_BUS).join('')
  if (sub === '3W' && c !== VC_PRIVATE) return { vehicleClass: VC_COMMERCIAL, vehicleSub: SUB_3W_PASSENGER }
  if (/taxi|maxi/i.test(sub)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_TAXI }
  if (/\bbus\b/i.test(sub)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: /school/i.test(schoolText) ? PCV_SCHOOL_BUS : PCV_BUS }
  if (/agricultur/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Agriculture Tractor' }
  if (/trailer|trolley/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Trailer / Trolley' }
  if (/ambulance|hearse/i.test(sub)) return { vehicleClass: VC_REMAINING, vehicleSub: 'Ambulance / Hearses' }
  if (/other vehicle/i.test(sub) || c === VC_OTHER) return { vehicleClass: VC_REMAINING, vehicleSub: '' }
  return { vehicleClass: VEHICLE_SUBS[c] ? c : '', vehicleSub: '' }
}

const gvwNum = (gvw: unknown): number => Number(String(gvw ?? '').replace(/[^0-9.]/g, '')) || 0

/** Gujarat Permit is compulsory for passenger subs, or goods subs with GVW above 3000 kg. */
export function needsGujaratPermit(vehicleSub: unknown, gvw: unknown): boolean {
  const sub = String(vehicleSub ?? '')
  if ((PASSENGER_SUBS as readonly string[]).includes(sub)) return true
  return (GOODS_SUBS as readonly string[]).includes(sub) && gvwNum(gvw) > 3000
}

/** CF expiry is shown for any Commercial Vehicle. */
export function needsCfAndNationalPermit(vehicleClass: unknown): boolean {
  return vehicleClass === VC_COMMERCIAL
}

/** National Permit expiry: goods subs with GVW 7500 kg and above. */
export function needsNationalPermit(vehicleSub: unknown, gvw: unknown): boolean {
  return isGoodsSub(vehicleSub) && gvwNum(gvw) >= 7500
}

export function normalizePolicyType(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return DEFAULT_POLICY_TYPE
  if ((POLICY_TYPES as readonly string[]).includes(raw)) return raw
  const lower = raw.toLowerCase()
  if (lower === 'comprehensive' || lower.startsWith('normal full')) return PT_NORMAL_FULL
  if (lower.includes('nil') && lower.includes('50')) return PT_NIL_DEP_50
  if (lower.includes('nil dep') || lower.includes('zero') || lower.includes('100')) return PT_NIL_DEP_100
  if (lower.startsWith('third party with owner pa')) return PT_TP
  if (lower === 'tp' || lower === 'third party (tp)' || lower === 'third party' || lower.startsWith('third party (third party vadu')) return PT_TP
  // Own Damage and anything unknown: keep the old value (shown as an "(old)" option)
  return raw
}

/** Third Party rates are typed by hand for now; every other type gets its rate from the Rate Calculator. */
export const isManualRate = (policyType: unknown): boolean => normalizePolicyType(policyType) === PT_TP
export const rateLabel = (policyType: unknown): string => (isManualRate(policyType) ? 'Third Party Rate' : 'Approved Rate')

/** Label for the people reviewing the form: also says when staff typed over the calculated rate. */
export const reviewRateLabel = (fd: { policyType?: unknown; rateEdited?: unknown } | null | undefined): string =>
  !isManualRate(fd?.policyType) && fd?.rateEdited ? 'Approved Rate (edited by hand)' : rateLabel(fd?.policyType)

/** Set the rate by hand. Rs from Customer follows while it still equals the rate; an amount staff typed stays. */
export const withEditedRate = <T extends { rate?: unknown; rsFromCustomer?: unknown }>(fd: T, rate: string, rateEdited: boolean) => ({
  ...fd,
  rate,
  rateEdited,
  rsFromCustomer: String(fd.rsFromCustomer ?? '').trim() === String(fd.rate ?? '').trim() ? rate : fd.rsFromCustomer,
})

export const CUSTOMER_CATEGORIES = [
  'OPC-Our Premium Customer',
  'SVC Single Vehicle Customer',
  'MVC Multiple Vehicle Customer',
  'FC- Firm/Company',
  'Sub- Sub Agent',
  'BDG- Broker/Dealer/Garage',
] as const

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
    } else if (isGoodsSub(s.vehicleSub)) {
      const gvw = String(s.gvw ?? '').trim()
      if (gvw) parts[parts.length - 1] = `${s.vehicleSub} (GVW ${gvw} kg)`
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
  return normalizeVehicleSteps(deriveRawVehicleSteps(vehicleType, gvw, prev), String(vehicleType ?? ''))
}

/** Map legacy classes / subs onto the current options (see mapLegacyVehicle). */
function normalizeVehicleSteps(s: VehicleSteps, text: string): VehicleSteps {
  const m = mapLegacyVehicle(s.vehicleClass, s.vehicleSub, text)
  return { vehicleClass: m.vehicleClass, vehicleSub: m.vehicleSub, gvw: isGoodsSub(m.vehicleSub) ? s.gvw : '' }
}

function deriveRawVehicleSteps(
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
  if ((VEHICLE_CLASSES as readonly string[]).includes(pc) || pc === VC_GCV || pc === VC_OTHER) {
    // Sub is mapped / validated by normalizeVehicleSteps.
    return { vehicleClass: pc, vehicleSub: ps, gvw: isGoodsSub(ps) ? gvwFrom(v, g) : '' }
  }
  // Previous 3-step keys
  if (pc === 'Commercial') {
    if (ps === 'PCV') return { ...deriveFromString(v, g, VC_COMMERCIAL), vehicleClass: VC_COMMERCIAL }
    if (ps === 'GCV') {
      const gt = String(prev?.gcvType ?? '')
      if (gt === GCV_HEAVY) return { vehicleClass: VC_GCV, vehicleSub: GCV_HEAVY, gvw: gvwFrom(v, g) }
      if (gt === '3W GCV - Loading Rixa') return { vehicleClass: VC_GCV, vehicleSub: gt, gvw: gvwFrom(v, g) }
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
  if (/3W GCV|Loading Rixa/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: '3W GCV - Loading Rixa', gvw: gvwFrom(v, g) }
  if (/LGV \/ MGV \/ HGV|\b(LGV|MGV|HGV)\b/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: GCV_HEAVY, gvw: gvwFrom(v, g) }
  if (/Commercial Tractor/i.test(v)) return { vehicleClass: VC_GCV, vehicleSub: 'Commercial Tractor', gvw: gvwFrom(v, g) }
  if (/Agricultur/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Agriculture Tractor', gvw: '' }
  if (/Trailer/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Trailer', gvw: '' }
  if (/Ambulance|Hearse/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Ambulance / Hearses', gvw: '' }
  if (/Other Vehicle/i.test(v)) return { vehicleClass: VC_OTHER, vehicleSub: 'Other Vehicle', gvw: '' }
  if (/\bBus\b/i.test(v)) {
    const school = /school/i.test(v.replace(LEGACY_PCV_BUS, ''))
    return { vehicleClass: VC_COMMERCIAL, vehicleSub: school ? PCV_SCHOOL_BUS : PCV_BUS, gvw: '' }
  }
  if (/Taxi|Maxi/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: PCV_TAXI, gvw: '' }
  if (/\(PCV\)\s*→?\s*3W|PCV.*\b3W\b|Commercial Vehicle\s*→\s*3W/i.test(v)) return { vehicleClass: VC_COMMERCIAL, vehicleSub: '3W', gvw: '' }
  if (/\(PCV\)|→\s*PCV|Commercial Vehicle/i.test(v)) return { ...out, vehicleClass: VC_COMMERCIAL }
  if (/GCV/i.test(v)) return { ...out, vehicleClass: VC_GCV }
  if (/Remaining Vehicles|MISC|Other|Tractor/i.test(v)) return { ...out, vehicleClass: VC_REMAINING }
  if (hint) return { ...out, vehicleClass: hint }
  if (/commercial/i.test(v)) return { ...out, vehicleClass: VC_COMMERCIAL }
  return out
}

export interface RateOption { id: string; name: string }

/**
 * The Rate Calculator's own list: every active company + segment (one name, e.g. "ICICI 7501-11990 GVW NIL DEP")
 * that has an active rate. Whatever is added in Rate Calculator shows here by itself.
 */
export function rateCalculatorList(
  companies: { id: string; name: string; status?: number | string }[],
  relations: { companyId: string; status?: number | string }[],
): RateOption[] {
  const active = (x: { status?: number | string }) => x.status === undefined || Number(x.status) === 1
  const withRate = new Set(relations.filter(active).map((r) => r.companyId))
  return companies
    .filter((c) => c?.id && c?.name && active(c) && (withRate.size === 0 || withRate.has(c.id)))
    .map((c) => ({ id: String(c.id), name: String(c.name).trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

/** Every typed word must be in the name, in any order: "icici 7501" finds "ICICI 7501-11990 GVW". */
export function matchesSearch(name: string, search: string): boolean {
  const n = name.toLowerCase()
  return search.toLowerCase().split(/\s+/).every((w) => n.includes(w))
}
