import prisma from '@/lib/prisma'

/**
 * HR phases 2–4: leave types / quotas / holidays, salary advances & loans,
 * outdoor duty / outdoor lunch requests.
 *
 * Tables are created on first use (same pattern as hr_swipes / hr_shift_templates),
 * so a deploy works without a manual migration. The same DDL is kept in
 * prisma/migrations/2026-12-09_hr_phase2_4.sql for reference.
 */
let ensured = false
export async function ensureHrFeatureTables() {
  if (ensured) return
  const existing: any[] = await prisma.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
       AND table_name IN ('hr_leave_types','hr_leave_quotas','hr_holidays','hr_advances','hr_outdoor_requests')`
  )
  if (existing.length === 5) {
    ensured = true
    return
  }
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_leave_types (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      annual_quota NUMERIC(5,1) NOT NULL DEFAULT 0,
      is_paid BOOLEAN NOT NULL DEFAULT TRUE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      sort_order INT NOT NULL DEFAULT 0
    )`)
  await prisma.$executeRawUnsafe(`
    INSERT INTO hr_leave_types (code, name, annual_quota, is_paid, sort_order) VALUES
      ('CL', 'Casual Leave', 12, TRUE, 1),
      ('SL', 'Sick Leave', 6, TRUE, 2),
      ('PL', 'Paid / Earned Leave', 15, TRUE, 3),
      ('LWP', 'Leave Without Pay', 0, FALSE, 4)
    ON CONFLICT (code) DO NOTHING`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_leave_quotas (
      user_id TEXT NOT NULL,
      leave_code TEXT NOT NULL,
      year INT NOT NULL,
      quota NUMERIC(5,1) NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, leave_code, year)
    )`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_holidays (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      holiday_date TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_advances (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT NOT NULL,
      user_name TEXT DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'advance',
      amount NUMERIC(12,2) NOT NULL,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      months INT NOT NULL DEFAULT 1,
      emi_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      start_month TEXT,
      approved_by TEXT,
      approved_at TIMESTAMPTZ,
      remarks TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS hr_advances_user_idx ON hr_advances(user_id, status)`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_outdoor_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT NOT NULL,
      user_name TEXT DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'outdoor_duty',
      request_date TEXT NOT NULL,
      from_time TEXT NOT NULL,
      to_time TEXT NOT NULL,
      place TEXT DEFAULT '',
      purpose TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      approved_by TEXT,
      remarks TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS hr_outdoor_user_date_idx ON hr_outdoor_requests(user_id, request_date)`)
  ensured = true
}

// ───────────────────────── roles ─────────────────────────
export function roleOf(ctx: { role?: string | null; permissions?: string[] }) {
  const r = (ctx.role || '').toUpperCase()
  const superAdmin = r === 'SUPER ADMIN' || r === 'SUPER_ADMIN' || (ctx.permissions || []).includes('*')
  const hr = r === 'HR MANAGER' || r === 'HR' || r.startsWith('HR ')
  const manager = r === 'MANAGER'
  const accountant = r.includes('ACCOUNTANT')
  // Staff given "HR setup" (lib/access.ts) manage HR like HR does
  const hrRight = (ctx.permissions || []).includes('hr.manage')
  return { superAdmin, hr, manager, accountant, hrAdmin: superAdmin || hr || hrRight, canApproveOutdoor: superAdmin || hr || manager }
}

// ───────────────────────── leave ─────────────────────────
export interface LeaveType { code: string; name: string; annual_quota: number; is_paid: boolean; is_active: boolean }

export async function getLeaveTypes(): Promise<LeaveType[]> {
  await ensureHrFeatureTables()
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT * FROM hr_leave_types ORDER BY sort_order, code`)
  return rows.map((r) => ({ ...r, annual_quota: Number(r.annual_quota) }))
}

/** Map legacy free-text leave types ("Casual", "sick", "Paid") to a leave code. */
export function normalizeLeaveCode(raw: string | null | undefined, types: LeaveType[]): string {
  const v = String(raw || '').trim()
  const upper = v.toUpperCase()
  if (types.some((t) => t.code === upper)) return upper
  const byName = types.find((t) => t.name.toUpperCase() === upper)
  if (byName) return byName.code
  const l = v.toLowerCase()
  if (l.startsWith('cas')) return 'CL'
  if (l.startsWith('sick') || l.startsWith('med')) return 'SL'
  if (l.startsWith('paid') || l.startsWith('earn') || l.startsWith('priv')) return 'PL'
  if (l.includes('unpaid') || l.includes('without') || l === 'lwp') return 'LWP'
  return 'CL'
}

export async function getHolidaySet(fromDate: string, toDate: string): Promise<Map<string, string>> {
  await ensureHrFeatureTables()
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT holiday_date, name FROM hr_holidays WHERE holiday_date >= $1 AND holiday_date <= $2`,
    fromDate,
    toDate
  )
  return new Map(rows.map((r) => [String(r.holiday_date), String(r.name)]))
}

export async function getWeekOffDays(): Promise<Set<number>> {
  const rows: any[] = await prisma
    .$queryRawUnsafe<any[]>(`SELECT week_off_days FROM hr_attendance_rules WHERE id = 'default' LIMIT 1`)
    .catch(() => [] as any[])
  const raw = String(rows?.[0]?.week_off_days ?? '0')
  const set = new Set(raw.split(',').map((x) => Number(x.trim())).filter((x) => !isNaN(x)))
  return set.size ? set : new Set([0])
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** Working leave days between two dates (inclusive), skipping week-offs and holidays. */
export function countLeaveDays(start: Date, end: Date, weekOff: Set<number>, holidays: Map<string, string>): number {
  let n = 0
  const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()))
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()))
  let guard = 0
  while (cur <= last && guard++ < 400) {
    if (!weekOff.has(cur.getUTCDay()) && !holidays.has(ymd(cur))) n++
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return n
}

export interface LeaveBalanceRow {
  code: string
  name: string
  isPaid: boolean
  quota: number
  used: number
  pending: number
  remaining: number
}

/** Leave balance per type for the given users and year. */
export async function computeLeaveBalances(userIds: string[], year: number): Promise<Map<string, LeaveBalanceRow[]>> {
  const types = (await getLeaveTypes()).filter((t) => t.is_active)
  const yearStart = new Date(Date.UTC(year, 0, 1))
  const yearEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59))
  const [quotas, leaves] = await Promise.all([
    prisma.$queryRawUnsafe<any[]>(
      `SELECT user_id, leave_code, quota FROM hr_leave_quotas WHERE year = $1 AND user_id = ANY($2::text[])`,
      year,
      userIds
    ),
    prisma.leaveRequest.findMany({
      where: { userId: { in: userIds }, startDate: { lte: yearEnd }, endDate: { gte: yearStart } },
      select: { userId: true, type: true, days: true, status: true },
    }),
  ])
  const quotaMap = new Map(quotas.map((q) => [`${q.user_id}|${q.leave_code}`, Number(q.quota)]))
  const out = new Map<string, LeaveBalanceRow[]>()
  for (const uid of userIds) {
    out.set(
      uid,
      types.map((t) => {
        const mine = leaves.filter((l) => l.userId === uid && normalizeLeaveCode(l.type, types) === t.code)
        const used = mine.filter((l) => (l.status || '').toLowerCase() === 'approved').reduce((s, l) => s + (l.days || 0), 0)
        const pending = mine.filter((l) => ['pending', 'l1 approved', 'l1_approved'].includes((l.status || '').toLowerCase())).reduce((s, l) => s + (l.days || 0), 0)
        const quota = quotaMap.get(`${uid}|${t.code}`) ?? t.annual_quota
        return {
          code: t.code,
          name: t.name,
          isPaid: t.is_paid,
          quota,
          used,
          pending,
          remaining: t.is_paid ? Math.max(0, quota - used) : 0,
        }
      })
    )
  }
  return out
}

// ───────────────────────── advances & loans ─────────────────────────
export interface AdvanceRow {
  id: string
  user_id: string
  kind: 'advance' | 'loan'
  amount: number
  status: string
  months: number
  emi_amount: number
  start_month: string | null
}

const monthIndex = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return y * 12 + (m - 1)
}

/**
 * Amount to deduct from a given payroll month (YYYY-MM) for one approved advance/loan.
 * Advance: deducted in full (or over `months` instalments) starting start_month.
 * Loan: EMI each month from start_month for `months` months (last EMI absorbs rounding).
 */
export function deductionForMonth(a: AdvanceRow, ym: string): number {
  if (!a.start_month || !['approved', 'closed'].includes(a.status)) return 0
  const months = Math.max(1, Number(a.months) || 1)
  const idx = monthIndex(ym) - monthIndex(a.start_month)
  if (idx < 0 || idx >= months) return 0
  const total = Number(a.amount)
  const emi = Number(a.emi_amount) > 0 ? Number(a.emi_amount) : Math.round(total / months)
  if (idx === months - 1) return Math.max(0, Math.round(total - emi * (months - 1)))
  return Math.min(emi, total)
}

/** Total recovered up to and including `ym`. */
export function recoveredUpTo(a: AdvanceRow, ym: string): number {
  if (!a.start_month) return 0
  let sum = 0
  const months = Math.max(1, Number(a.months) || 1)
  for (let i = 0; i < months; i++) {
    const idx = monthIndex(a.start_month) + i
    if (idx > monthIndex(ym)) break
    const y = Math.floor(idx / 12)
    const m = (idx % 12) + 1
    sum += deductionForMonth(a, `${y}-${String(m).padStart(2, '0')}`)
  }
  return sum
}

export async function getApprovedAdvances(userIds?: string[]): Promise<AdvanceRow[]> {
  await ensureHrFeatureTables()
  const rows: any[] = userIds
    ? await prisma.$queryRawUnsafe(
        `SELECT * FROM hr_advances WHERE status IN ('approved','closed') AND user_id = ANY($1::text[])`,
        userIds
      )
    : await prisma.$queryRawUnsafe(`SELECT * FROM hr_advances WHERE status IN ('approved','closed')`)
  return rows.map((r) => ({ ...r, amount: Number(r.amount), emi_amount: Number(r.emi_amount), months: Number(r.months) }))
}

// ───────────────────────── outdoor ─────────────────────────
/** Minutes between "HH:MM" strings (same day). */
export function minutesBetween(from: string, to: string): number {
  const [fh, fm] = from.split(':').map(Number)
  const [th, tm] = to.split(':').map(Number)
  if ([fh, fm, th, tm].some((x) => isNaN(x))) return 0
  return Math.max(0, th * 60 + tm - (fh * 60 + fm))
}

export const isValidTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export const isValidYmd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(`${d}T00:00:00Z`).getTime())
export const isValidYm = (d: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(d)
