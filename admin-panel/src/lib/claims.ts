import type { Prisma } from '@prisma/client'
import type { AuthContext } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { FileError, FileKind, assertUploaded, refIsIn } from '@/lib/private-files'

/** Upload questions of the claim form. A question can hold several files (one reference per line). */
export const CLAIM_FILE_FIELDS: Record<string, { label: string; kind: FileKind; maxMb: number; maxFiles: number }> = {
  policyPdfUrl: { label: 'Policy PDF', kind: 'any', maxMb: 10, maxFiles: 1 },
  claimInformDocUrl: { label: 'Claim inform call recording or signed letter', kind: 'any', maxMb: 10, maxFiles: 3 },
  claimIntimationDocUrl: { label: 'Claim intimation call recording', kind: 'any', maxMb: 10, maxFiles: 3 },
  spotPhotosVideosUrl: { label: 'Spot photos and videos', kind: 'media', maxMb: 100, maxFiles: 20 },
  kycDocsUrl: { label: 'RC, mParivahan, DL, KYC documents', kind: 'any', maxMb: 10, maxFiles: 10 },
  policyCheckFormUrl: { label: 'Policy check form', kind: 'any', maxMb: 10, maxFiles: 3 },
}

const TEXT_FIELDS = [
  'email', 'vehicleCategory', 'insuranceCompany', 'contactPersonName', 'contactPersonMobile', 'accidentTime',
  'accidentLocation', 'claimCoverageType', 'claimNumber', 'surveyorName', 'surveyorMobile', 'garageNameAddress',
  'garageContactName', 'garageContactMobile',
] as const

const REQUIRED: [string, string][] = [
  ['vehicleNumber', 'Vehicle reg number'],
  ['vehicleCategory', 'Vehicle category'],
  ['contactPersonName', 'Customer side contact person name'],
  ['contactPersonMobile', 'Customer side contact person mobile number'],
  ['accidentDate', 'Accident date'],
  ['accidentTime', 'Accident time'],
  ['accidentLocation', 'Accident location name'],
  ['claimCoverageType', 'OD claim or TP claim'],
]

export const CLAIM_STATUSES = ['filed', 'under_review', 'surveyor_assigned', 'approved', 'settled', 'rejected']

export const isAdminOrManager = (ctx: AuthContext) => {
  const r = (ctx.role || '').toUpperCase()
  return (
    r === 'ADMIN' || r.includes('SUPER') || (r.includes('MANAGER') && !r.includes('HR')) ||
    ctx.permissions.includes('*') || ctx.email === 'torqueautoadvisor@gmail.com'
  )
}

/** Which claims this user may see. */
export async function claimScope(ctx: AuthContext): Promise<Prisma.ClaimWhereInput> {
  if (ctx.role === 'EXECUTIVE') return { assignedTo: ctx.userId }
  if (ctx.role === 'MANAGER') {
    const team = await prisma.user.findMany({ where: { managerId: ctx.userId }, select: { id: true } })
    return { OR: [{ assignedTo: { in: [ctx.userId, ...team.map((t) => t.id)] } }, { assignedTo: null }] }
  }
  return {}
}

const digits = (v: string) => v.replace(/\D/g, '')

function phone(v: string, label: string, mobileOnly: boolean): string {
  let d = digits(v)
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0') && mobileOnly) d = d.slice(1)
  const ok = mobileOnly ? d.length === 10 : d.length >= 10 && d.length <= 11
  if (!ok) throw new FileError(`${label}: enter a 10-digit number.`)
  return d
}

/** Keeps files already on the claim; a new one must be this user's own finished upload. */
async function cleanFiles(field: string, raw: unknown, existing: string | null | undefined, userId: string) {
  const cfg = CLAIM_FILE_FIELDS[field]
  const wanted = [...new Set(String(raw ?? '').split('\n').map((s) => s.trim()).filter(Boolean))]
  const kept = new Set((existing || '').split('\n').filter(Boolean))
  if (wanted.length > cfg.maxFiles && wanted.length > kept.size) {
    throw new FileError(`${cfg.label}: at most ${cfg.maxFiles} file${cfg.maxFiles > 1 ? 's' : ''}.`)
  }
  await Promise.all(
    wanted.filter((ref) => !kept.has(ref)).map(async (ref) => {
      if (!refIsIn(ref, `claims/${userId}`)) throw new FileError(`${cfg.label}: please upload the file again.`)
      await assertUploaded(ref, cfg.maxMb)
    })
  )
  return wanted.join('\n') || null
}

/**
 * Turns form input into claim columns. Only known fields pass through; fields
 * missing from `body` stay untouched. Throws FileError with a clear message.
 */
export async function claimData(body: any, existing: any | null, userId: string) {
  const data: Record<string, any> = {}
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k)

  for (const k of TEXT_FIELDS) if (has(k)) data[k] = String(body[k] ?? '').trim().slice(0, 1000) || null
  if (has('vehicleRegNumber') || has('vehicleNumber')) {
    data.vehicleNumber = String(body.vehicleRegNumber ?? body.vehicleNumber ?? '').toUpperCase().replace(/[\s-]/g, '') || null
  }
  if (data.contactPersonMobile) data.contactPersonMobile = phone(data.contactPersonMobile, 'Customer mobile number', true)
  if (data.surveyorMobile) data.surveyorMobile = phone(data.surveyorMobile, 'Surveyor mobile number', false)
  if (data.garageContactMobile) data.garageContactMobile = phone(data.garageContactMobile, 'Garage mobile number', false)
  if (data.claimCoverageType) {
    if (!['OD', 'TP'].includes(data.claimCoverageType)) throw new FileError('Choose OD claim or TP claim.')
    data.claimType = data.claimCoverageType
  }
  if (data.contactPersonName) data.customerName = data.contactPersonName
  if (data.accidentLocation) data.description = data.accidentLocation

  if (has('accidentDate')) {
    const d = body.accidentDate ? new Date(body.accidentDate) : null
    if (d && Number.isNaN(d.getTime())) throw new FileError('Accident date is not a valid date (DD/MM/YYYY).')
    // One day of slack: the server clock is UTC, the office is ahead of it.
    if (d && d.getTime() > Date.now() + 86400000) throw new FileError('Accident date cannot be in the future.')
    data.accidentDate = data.incidentDate = d
  }
  if (has('estimatedLoss')) {
    const n = body.estimatedLoss === '' || body.estimatedLoss == null ? null : Number(body.estimatedLoss)
    if (n !== null && !(n >= 0 && n < 1e10)) throw new FileError('Estimated loss must be a number.')
    data.estimatedLoss = data.claimAmount = n
  }
  if (has('estimatedTimeDays')) {
    const n = body.estimatedTimeDays === '' || body.estimatedTimeDays == null ? null : Number(body.estimatedTimeDays)
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 3650)) throw new FileError('Estimated time must be a whole number of days.')
    data.estimatedTimeDays = n
  }
  if (has('status')) {
    if (!CLAIM_STATUSES.includes(body.status)) throw new FileError('Unknown claim status.')
    data.status = body.status
  }

  // Required answers: all of them for a new claim, and never blanked out later.
  const missing = REQUIRED.filter(([k]) => (existing ? k in data && !data[k] && existing[k] : !data[k]))
  if (missing.length) throw new FileError(`Please fill: ${missing.map(([, label]) => label).join(', ')}.`)

  await Promise.all(
    Object.keys(CLAIM_FILE_FIELDS).filter(has).map(async (k) => {
      data[k] = await cleanFiles(k, body[k], existing?.[k], userId)
    })
  )
  return data
}
