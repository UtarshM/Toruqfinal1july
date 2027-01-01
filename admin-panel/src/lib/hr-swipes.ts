import prisma from '@/lib/prisma'

/**
 * Single source of truth for the `hr_swipes` table.
 *
 * Historically /hr/swipes created the table with (swipe_date, created_at) while
 * /hr/attendance/report and /hr/payroll read (date_ist, swipe_time). That meant
 * payroll never saw any punches. Every route now calls this helper, which
 * creates the table with ALL columns and upgrades/backfills an older table.
 */
let ensured = false
export async function ensureHrSwipesTable() {
  if (ensured) return
  // One cheap catalog lookup; only run DDL/backfill when the table is missing or outdated.
  const cols: any[] = await prisma.$queryRawUnsafe(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hr_swipes'`
  )
  const have = new Set(cols.map((c) => String(c.column_name)))
  const upToDate = ['user_name', 'swipe_date', 'date_ist', 'swipe_time', 'lat', 'lng', 'distance_m', 'photo_path', 'source'].every((c) => have.has(c))
  if (upToDate) {
    ensured = true
    return
  }
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "hr_swipes" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "user_id" TEXT NOT NULL,
      "user_name" TEXT DEFAULT '',
      "swipe_date" TEXT,
      "date_ist" TEXT,
      "swipe_type" TEXT NOT NULL,
      "swipe_time" TIMESTAMPTZ DEFAULT NOW(),
      "note" TEXT DEFAULT '',
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  for (const col of [
    `"user_name" TEXT DEFAULT ''`,
    `"swipe_date" TEXT`,
    `"date_ist" TEXT`,
    `"swipe_time" TIMESTAMPTZ DEFAULT NOW()`,
    `"lat" DOUBLE PRECISION`,
    `"lng" DOUBLE PRECISION`,
    `"distance_m" INT`,
    `"photo_path" TEXT`,
    `"source" TEXT DEFAULT 'mobile'`,
  ]) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "hr_swipes" ADD COLUMN IF NOT EXISTS ${col}`)
  }
  // Older tables may have NOT NULL on a column the other writer never filled.
  await prisma.$executeRawUnsafe(`ALTER TABLE "hr_swipes" ALTER COLUMN "swipe_date" DROP NOT NULL`).catch(() => {})
  await prisma.$executeRawUnsafe(`ALTER TABLE "hr_swipes" ALTER COLUMN "date_ist" DROP NOT NULL`).catch(() => {})
  // Backfill rows written by either old format.
  await prisma.$executeRawUnsafe(`UPDATE "hr_swipes" SET "swipe_time" = "created_at" WHERE "swipe_time" IS NULL`)
  await prisma.$executeRawUnsafe(`UPDATE "hr_swipes" SET "date_ist" = "swipe_date" WHERE "date_ist" IS NULL AND "swipe_date" IS NOT NULL`)
  await prisma.$executeRawUnsafe(`UPDATE "hr_swipes" SET "swipe_date" = "date_ist" WHERE "swipe_date" IS NULL AND "date_ist" IS NOT NULL`)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "hr_swipes_user_dateist_idx" ON "hr_swipes"("user_id", "date_ist")`
  ).catch(() => {})
  ensured = true
}

export function getTodayIstDate(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export interface DaySwipe {
  type: string
  time: Date | string
}

export interface DayWork {
  workMins: number
  breakMins: number
  hasPunchIn: boolean
  hasPunchOut: boolean
}

/**
 * Working minutes for one day = first punch_in → last punch_out, minus lunch
 * and personal-work breaks. Outdoor duty counts as working time.
 * Time between a punch_out and the next punch_in is a break too (people use it for lunch).
 * If there is no punch_out the day is "missing punch-out" (hasPunchOut=false)
 * and workMins is 0 — callers must not treat it as a full day.
 */
export function computeDayWork(swipes: DaySwipe[]): DayWork {
  const sorted = [...swipes].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
  const ins = sorted.filter((s) => s.type === 'punch_in')
  const outs = sorted.filter((s) => s.type === 'punch_out')
  const hasPunchIn = ins.length > 0
  const hasPunchOut = outs.length > 0
  if (!hasPunchIn || !hasPunchOut) return { workMins: 0, breakMins: 0, hasPunchIn, hasPunchOut }

  const start = new Date(ins[0].time).getTime()
  const end = new Date(outs[outs.length - 1].time).getTime()
  if (end <= start) return { workMins: 0, breakMins: 0, hasPunchIn, hasPunchOut }

  let breakMins = 0
  let breakStart: number | null = null
  for (const s of sorted) {
    const t = new Date(s.time).getTime()
    if (t < start || t > end) continue
    if (s.type === 'lunch_out' || s.type === 'personal_work' || s.type === 'punch_out') {
      if (breakStart === null) breakStart = t
    } else if (breakStart !== null && (s.type === 'lunch_in' || s.type === 'punch_in' || s.type === 'outdoor_duty')) {
      breakMins += (t - breakStart) / 60000
      breakStart = null
    }
  }
  if (breakStart !== null) breakMins += (end - breakStart) / 60000

  const workMins = Math.max(0, (end - start) / 60000 - breakMins)
  return { workMins, breakMins, hasPunchIn, hasPunchOut }
}

/** The day started with a punch-in but its last punch is not a punch-out. */
export function isMissingPunchOut(swipes: DaySwipe[]): boolean {
  if (!swipes.some((s) => s.type === 'punch_in')) return false
  const last = swipes.reduce((a, b) => (new Date(b.time).getTime() >= new Date(a.time).getTime() ? b : a))
  return last.type !== 'punch_out'
}

/** Which swipe types are allowed next, given the user's swipes so far today. */
export function nextSwipeError(previousTypes: string[], next: string): string | null {
  // Determine current state from the swipe history
  let state: 'out' | 'in' | 'lunch' | 'away' = 'out'
  for (const t of previousTypes) {
    if (t === 'punch_in') state = 'in'
    else if (t === 'punch_out') state = 'out'
    else if (t === 'lunch_out' || t === 'personal_work') state = 'lunch'
    else if (t === 'lunch_in') state = 'in'
    else if (t === 'outdoor_duty') state = 'in'
  }
  switch (next) {
    case 'punch_in':
      return state === 'out' ? null : 'You are already punched in.'
    case 'punch_out':
      return state === 'out' ? 'Please punch in first.' : null
    case 'lunch_out':
    case 'personal_work':
      if (state === 'out') return 'Please punch in first.'
      return state === 'lunch' ? 'You are already on a break. Mark Lunch In first.' : null
    case 'lunch_in':
      return state === 'lunch' ? null : 'You are not on a break.'
    case 'outdoor_duty':
      return state === 'out' ? 'Please punch in first.' : null
    default:
      return null
  }
}

/**
 * The user's own days in the last 7 (before today) with no final punch-out,
 * leaving out days already corrected by HR or already asked about.
 */
export async function getMissingPunchOutDates(userId: string): Promise<string[]> {
  const today = getTodayIstDate()
  const from = new Date(new Date(`${today}T00:00:00Z`).getTime() - 7 * 86400000).toISOString().slice(0, 10)
  const [swipes, manual, asked] = await Promise.all([
    prisma.$queryRawUnsafe<any[]>(
      `SELECT date_ist, swipe_type, swipe_time FROM hr_swipes WHERE user_id::text = $1 AND date_ist >= $2 AND date_ist < $3`,
      userId, from, today
    ),
    prisma.attendance.findMany({
      where: { userId, date: { gte: new Date(`${from}T00:00:00Z`) }, notes: { contains: '[MANUAL]' } },
      select: { date: true },
    }),
    // The table is created on first use, so it may not exist yet
    prisma.$queryRawUnsafe<any[]>(
      `SELECT request_date FROM hr_attendance_corrections WHERE user_id = $1 AND swipe_type = 'punch_out' AND request_date >= $2`,
      userId, from
    ).catch(() => [] as any[]),
  ])
  const skip = new Set([...manual.map((m) => m.date.toISOString().slice(0, 10)), ...asked.map((a) => String(a.request_date))])
  const byDay = new Map<string, DaySwipe[]>()
  for (const s of swipes) {
    const d = String(s.date_ist)
    byDay.set(d, [...(byDay.get(d) || []), { type: s.swipe_type, time: s.swipe_time }])
  }
  return [...byDay].filter(([d, list]) => !skip.has(d) && isMissingPunchOut(list)).map(([d]) => d).sort().reverse()
}

/** Role helper: Super Admin / Admin / HR / Manager can see everyone. */
export function isHrManagerOrSuperAdmin(context: { role?: string | null; email?: string | null }) {
  const r = (context.role || '').toUpperCase()
  return r.includes('SUPER') || r.includes('ADMIN') || r.includes('HR') || r.includes('MANAGER') ||
    (context.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
}
