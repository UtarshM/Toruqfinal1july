import { GCV_3W, GCV_HEAVY, SUB_3W_PASSENGER, PASSENGER_SUBS, deriveVehicleSteps, gvwClassOf } from './policy-form-options'

/**
 * "Policy Check Form": an issued policy is compared with the RC book, quotation and old policy.
 * Questions and their order come from the office's Excel sheet; the category decides which are asked.
 * The phone gets this list from the server, so it is kept only here.
 */
export const CHECK_CATEGORIES = ['2W', '3W-PCV', '3W-GCV', 'LMV', 'LPV', 'LGV', 'MGV', 'HGV', 'OTHER'] as const
export const NA = 'N.A.'
/** A bigger difference than this between quotation and policy premium must be reported. */
export const PREMIUM_LIMIT = 200

/** Every submitted form is in Policy Check; drafts and forms sent back to staff are not */
export const CHECK_STATUSES = ['Pending_Review', 'Documents_Approved', 'Approved', 'Policy_Issued']

export interface CheckQuestion {
  key: string
  text: string
  /** yn: YES/NO · yna: YES/NO/N.A. · date: calendar or N.A. · premium: policy premium or N.A. */
  type: 'yn' | 'yna' | 'date' | 'premium'
  /** Categories that skip this question. */
  skip: string[]
  /** NO is a normal answer here, not a problem. */
  noIsFine?: boolean
  /** Asked only when this other question is YES. */
  onlyIfYes?: string
}

export const CHECK_QUESTIONS: CheckQuestion[] = [
  { key: 'fitnessExpiry', type: 'date', skip: [], text: 'FITNESS EXPIRY DATE' },
  { key: 'numbers', type: 'yn', skip: [], text: 'REG નંબર, એન્જિન નંબર, ચેસીસ નંબર RC બુક મુજબ છે?' },
  { key: 'gvwBodyModel', type: 'yn', skip: [], text: 'GVW, BODY TYPE અને મોડલ RC બુક મુજબ છે?' },
  { key: 'bodyPhoto', type: 'yn', skip: ['2W', '3W-PCV', 'LMV'], text: 'ગાડીનો ફોટો જોઈને RC બુકમાં BODY TYPE સાચું છે એ કન્ફર્મ કર્યું?' },
  { key: 'seating', type: 'yn', skip: [], text: 'Seating Capacity RC બુક મુજબ છે?' },
  { key: 'nameAddress', type: 'yn', skip: [], text: 'પોલિસીમાં નામ અને એડ્રેસ બરાબર છે?' },
  { key: 'ncb', type: 'yna', skip: [], text: 'જૂની પોલિસી મુજબ NCB બરાબર છે?' },
  { key: 'claim', type: 'yna', skip: [], text: 'કલેમ છે કે નહિ એ પાર્ટી સાથે કન્ફર્મ કરેલ છે? NCB Confirmation લીધેલ છે?' },
  { key: 'idv', type: 'yna', skip: ['3W-PCV', '3W-GCV'], text: 'IDV ક્વોટેશન મુજબ છે?' },
  { key: 'cngIdv', type: 'yna', skip: ['2W'], text: 'CNG વાળી ગાડી હોય તો CNG ની IDV અને પ્રીમિયમ લીધેલ છે?' },
  { key: 'cngExpiry', type: 'date', skip: ['2W'], text: 'CNG વાળી ગાડી હોય તો CNG CYLINDER ટેસ્ટિંગ કરાવેલ છે? (EXPIRY DATE)' },
  { key: 'premium', type: 'premium', skip: ['3W-PCV', '3W-GCV'], text: 'ક્વોટેશન અને પોલિસીના ટોટલ પ્રીમિયમમાં કેટલો તફાવત છે? (200 Rs થી વધારે હોય તો જાણ કરવી)' },
  { key: 'policyDate', type: 'yn', skip: [], text: 'પોલિસીની તારીખ બરાબર છે?' },
  { key: 'nilDep', type: 'yna', skip: [], text: 'જો ક્વોટેશનમાં NIL DEP કરવાનું હોય તો NIL DEP કવર લીધેલ છે?' },
  { key: 'paCover', type: 'yna', skip: [], text: 'PA કવર ક્વોટેશન મુજબ છે?' },
  { key: 'hp', type: 'yna', skip: [], text: 'HP DETAILS RC બુક મુજબ છે?' },
  { key: 'gst', type: 'yna', skip: [], text: 'GST નંબર ADD કરવાના હોય તો કરેલ છે? જો ADD કરવાના હોય તો GST સર્ટીફિકેટ મુજબ છે?' },
  { key: 'imt23', type: 'yna', skip: ['2W', 'LMV'], text: 'IMT 23 લીધેલ છે? (જો લાગુ પડતું હોય તો)' },
  { key: 'permit', type: 'yna', skip: ['2W', '3W-GCV', 'LMV'], noIsFine: true, text: 'પરમીટ લાગુ પડે છે? (બધા પેસેન્જર વાહન (પેસેન્જર રીક્ષા, ટેક્સી, બસ...) માં અને 3000 GVW થી ઉપરનાં બધા loading વાહનમાં પરમીટ લાગુ પડે છે.)' },
  { key: 'permitExpiry', type: 'date', skip: ['2W', '3W-GCV', 'LMV'], onlyIfYes: 'permit', text: 'જો હા હોય તો પરમીટ EXPIRY DATE:' },
  { key: 'online', type: 'yn', skip: [], text: 'વીમો ઓનલાઇન અપડેટ થઇ ગયો છે?' },
  { key: 'informed', type: 'yn', skip: [], text: 'Fitness, Permit, PUC, CNG Certificate (જે લાગુ પડે તે) ની Expiry date ની કસ્ટમરને નિયમ મુજબ Call અને msg દ્વારા જાણ કરેલ છે?' },
]

export interface CheckForm {
  /** Only for a policy that has no form in the app. */
  clientName?: string
  /** MM/YYYY */
  month: string
  regNo: string
  category: string
  gvw: string
  answers: Record<string, string>
  /** Why an answer is a problem, by question key. */
  notes: Record<string, string>
  quotationPremium: string
  specialNote: string
  checkerName: string
  /** DD/MM/YYYY */
  checkDate: string
  /** Strokes of [x, y, x, y, …] inside a SIGN_W × SIGN_H box. */
  signature: number[][]
}
export const SIGN_W = 300
export const SIGN_H = 150

const num = (v: unknown) => {
  const s = String(v ?? '').replace(/[₹,\s]/g, '')
  return s && Number.isFinite(Number(s)) ? Number(s) : null
}

export const askedQuestions = (f: Pick<CheckForm, 'category' | 'answers'>) =>
  CHECK_QUESTIONS.filter((q) => !q.skip.includes(f.category) && (!q.onlyIfYes || f.answers[q.onlyIfYes] === 'YES'))

/** Policy premium minus quotation premium, or null when it cannot be worked out. */
export function premiumDifference(f: Pick<CheckForm, 'answers' | 'quotationPremium'>): number | null {
  const a = num(f.answers.premium)
  const b = num(f.quotationPremium)
  return a === null || b === null ? null : Math.round((a - b) * 100) / 100
}

export function isProblem(q: CheckQuestion, f: Pick<CheckForm, 'answers' | 'quotationPremium'>): boolean {
  if (q.type === 'premium') return Math.abs(premiumDifference(f) ?? 0) > PREMIUM_LIMIT
  return !q.noIsFine && f.answers[q.key] === 'NO'
}

export const isDmy = (v: string) => {
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return false
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]))
  return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1
}

const str = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')

/** Keeps only what the form asks and says what is missing. */
export function readCheckForm(raw: any): { form: CheckForm; error: string | null } {
  const form: CheckForm = {
    month: str(raw?.month, 7), regNo: str(raw?.regNo, 20).toUpperCase(), category: str(raw?.category, 10), gvw: str(raw?.gvw, 20),
    answers: {}, notes: {}, quotationPremium: str(raw?.quotationPremium, 20), specialNote: str(raw?.specialNote, 1000),
    checkerName: str(raw?.checkerName, 80), checkDate: str(raw?.checkDate, 10), signature: [],
  }
  const clientName = str(raw?.clientName, 120)
  if (clientName) form.clientName = clientName
  const no = (error: string) => ({ form, error })
  if (!(CHECK_CATEGORIES as readonly string[]).includes(form.category)) return no('Please choose the category.')
  if (!/^(0[1-9]|1[0-2])\/20\d{2}$/.test(form.month)) return no('Please choose the month and year.')
  if (!form.regNo) return no('Please type the registration number.')

  form.answers.permit = str(raw?.answers?.permit, 5)
  const asked = askedQuestions(form)
  form.answers = {}
  for (const [i, q] of asked.entries()) {
    const v = str(raw?.answers?.[q.key], 20)
    const ok = q.type === 'yn' ? ['YES', 'NO'].includes(v)
      : q.type === 'yna' ? ['YES', 'NO', NA].includes(v)
      : q.type === 'date' ? v === NA || isDmy(v)
      : v === NA || (num(v) ?? -1) >= 0
    if (!ok) return no(`Please answer question ${i + 1}.`)
    form.answers[q.key] = v
    if (q.type === 'premium' && v !== NA && num(form.quotationPremium) === null) return no(`Question ${i + 1}: please type the quotation premium.`)
  }
  for (const [i, q] of asked.entries()) {
    if (!isProblem(q, form)) continue
    const note = str(raw?.notes?.[q.key], 500)
    if (!note) return no(`Question ${i + 1}: please write what the problem is.`)
    form.notes[q.key] = note
  }

  if (!form.checkerName) return no("Please type the checker's name.")
  if (!isDmy(form.checkDate)) return no('Please choose the check date.')
  const strokes = Array.isArray(raw?.signature) ? raw.signature : []
  let points = 0
  for (const s of strokes) {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2 || !s.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))) return no('Please sign again.')
    points += s.length / 2
    form.signature.push(s.map((n: number, i: number) => Math.round(Math.min(i % 2 ? SIGN_H : SIGN_W, Math.max(0, n)) * 10) / 10))
  }
  if (points < 5) return no('Please sign the form.')
  if (points > 5000) return no('The signature is too long. Please clear it and sign again.')
  return { form, error: null }
}

/** A new form with what the policy form already says. */
export function blankCheckForm(fd: Record<string, any>, vehicleNo: string, checkerName: string): CheckForm {
  const v = deriveVehicleSteps(fd.vehicleType, fd.gvw, fd)
  const sub = v.vehicleSub
  const category = sub === '2W' || sub === 'LMV' ? sub
    : sub === SUB_3W_PASSENGER ? '3W-PCV'
    : sub === GCV_3W ? '3W-GCV'
    : sub === GCV_HEAVY ? gvwClassOf(v.gvw)?.cls || 'OTHER' // no GVW yet: LGV, MGV, HGV and OTHER share one checklist
    : (PASSENGER_SUBS as readonly string[]).includes(sub) ? 'LPV'
    : sub ? 'OTHER' : ''
  const date = (raw: unknown) => {
    const s = String(raw ?? '').trim()
    const y = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    const d = y ? `${y[3]}/${y[2]}/${y[1]}` : s.replace(/-/g, '/')
    return isDmy(d) ? d : ''
  }
  const iso = (d: string) => d.split('/').reverse().join('')
  // With both permits, the one that ends first matters
  const permit = [date(fd.gujaratPermitExpiry || fd.gujaratPermitExpiryDate), date(fd.nationalPermitExpiry || fd.nationalPermitExpiryDate)]
    .filter(Boolean).sort((a, b) => iso(a).localeCompare(iso(b)))[0]
  const answers: Record<string, string> = {}
  const fitness = date(fd.cfExpiryDate)
  if (fitness) answers.fitnessExpiry = fitness
  if (permit) answers.permitExpiry = permit
  const [y, m, d] = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10).split('-') // India date
  return {
    month: `${m}/${y}`, regNo: String(fd.regNo || vehicleNo || '').toUpperCase(), category, gvw: v.gvw || String(fd.gvw || ''),
    answers, notes: {}, quotationPremium: num(fd.totalPremium) === null ? '' : String(num(fd.totalPremium)),
    specialNote: '', checkerName, checkDate: `${d}/${m}/${y}`, signature: [],
  }
}
