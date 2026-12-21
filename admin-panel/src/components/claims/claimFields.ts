import type { FileAccept } from '@/lib/form-logic'

/**
 * The 24 questions of the "New Claim Form" (same names and order as the
 * office's Google Form). The mobile app has the same list in
 * frontend/src/utils/claimFields.ts.
 */
export interface ClaimField {
  key: string
  label: string
  type: 'text' | 'email' | 'mobile' | 'number' | 'date' | 'time' | 'select' | 'file' | 'textarea'
  required?: boolean
  options?: string[]
  placeholder?: string
  /** Column on the saved claim when it differs from `key`. */
  column?: string
  file?: { accept: FileAccept; maxMb: number; maxFiles: number }
}

export const VEHICLE_CATEGORIES = ['HGV', 'LCV', 'LPV', 'LMV', '3W PCV', '3W GCV', '2W', 'OTHER']

export const INSURANCE_COMPANIES = [
  'HDFC ERGO', 'ICICI Lombard', 'Tata AIG', 'Bajaj Allianz', 'Reliance General', 'Go Digit', 'National Insurance',
  'New India Assurance', 'Oriental Insurance', 'United India Insurance', 'Kotak General', 'Cholamandalam MS',
  'SBI General', 'Royal Sundaram', 'Other',
]

export const CLAIM_SECTIONS: { title: string; fields: ClaimField[] }[] = [
  {
    title: 'Vehicle & policy',
    fields: [
      { key: 'email', label: 'Email', type: 'email', placeholder: 'name@example.com' },
      { key: 'vehicleRegNumber', column: 'vehicleNumber', label: 'Vehicle reg number', type: 'text', required: true, placeholder: 'GJ01AB1234' },
      { key: 'vehicleCategory', label: 'Vehicle category', type: 'select', required: true, options: VEHICLE_CATEGORIES },
      { key: 'insuranceCompany', label: 'Insurance company', type: 'select', options: INSURANCE_COMPANIES },
      { key: 'policyPdfUrl', label: 'Policy PDF', type: 'file', file: { accept: 'any', maxMb: 10, maxFiles: 1 } },
    ],
  },
  {
    title: 'Customer side contact',
    fields: [
      { key: 'contactPersonName', label: 'Customer side contact person name', type: 'text', required: true },
      { key: 'contactPersonMobile', label: 'Customer side contact person mobile number', type: 'mobile', required: true },
    ],
  },
  {
    title: 'Accident',
    fields: [
      { key: 'accidentDate', label: 'Accident date', type: 'date', required: true },
      { key: 'accidentTime', label: 'Accident time', type: 'time', required: true },
      { key: 'accidentLocation', label: 'Accident location name', type: 'text', required: true },
      { key: 'claimCoverageType', label: 'OD claim or TP claim', type: 'select', required: true, options: ['OD', 'TP'] },
      { key: 'claimNumber', label: 'Claim number', type: 'text' },
    ],
  },
  {
    title: 'Recordings & documents',
    fields: [
      { key: 'claimInformDocUrl', label: 'Claim inform call recording of customer or signed letter', type: 'file', file: { accept: 'any', maxMb: 10, maxFiles: 3 } },
      { key: 'claimIntimationDocUrl', label: 'Claim intimation call recording', type: 'file', file: { accept: 'any', maxMb: 10, maxFiles: 3 } },
      { key: 'spotPhotosVideosUrl', label: 'Spot photos and videos', type: 'file', file: { accept: 'media', maxMb: 100, maxFiles: 20 } },
      { key: 'kycDocsUrl', label: 'RC, mParivahan screenshot, DL, KYC etc. docs', type: 'file', file: { accept: 'any', maxMb: 10, maxFiles: 10 } },
      { key: 'policyCheckFormUrl', label: 'Policy check form', type: 'file', file: { accept: 'any', maxMb: 10, maxFiles: 3 } },
    ],
  },
  {
    title: 'Surveyor & garage',
    fields: [
      { key: 'surveyorName', label: 'Surveyor name', type: 'text' },
      { key: 'surveyorMobile', label: 'Surveyor mobile number', type: 'mobile' },
      { key: 'garageNameAddress', label: 'Garage name and address', type: 'textarea' },
      { key: 'garageContactName', label: 'Garage contact person name', type: 'text' },
      { key: 'garageContactMobile', label: 'Garage contact person mobile number', type: 'mobile' },
    ],
  },
  {
    title: 'Loss & time',
    fields: [
      { key: 'estimatedLoss', label: 'Estimated loss in Rs.', type: 'number' },
      { key: 'estimatedTimeDays', label: 'Estimated time (in days)', type: 'number' },
    ],
  },
]

export const CLAIM_FIELDS = CLAIM_SECTIONS.flatMap((s) => s.fields)
export const columnOf = (f: ClaimField) => f.column || f.key
export const splitRefs = (v: unknown): string[] => String(v || '').split('\n').filter(Boolean)

/** Questions still unanswered on a saved claim. */
export const pendingFields = (claim: any): ClaimField[] =>
  CLAIM_FIELDS.filter((f) => claim[columnOf(f)] === null || claim[columnOf(f)] === undefined || claim[columnOf(f)] === '')

/** Saved claim -> form values (all text; dates 'YYYY-MM-DD'). */
export function claimToForm(claim: any): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of CLAIM_FIELDS) {
    const v = claim?.[columnOf(f)]
    out[f.key] = v === null || v === undefined ? '' : f.type === 'date' ? String(v).slice(0, 10) : String(v)
  }
  return out
}
