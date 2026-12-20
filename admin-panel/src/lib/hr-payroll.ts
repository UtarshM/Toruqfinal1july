import prisma from '@/lib/prisma'
import { computeDayWork, ensureHrSwipesTable } from '@/lib/hr-swipes'
import {
  deductionForMonth,
  ensureHrFeatureTables,
  getApprovedAdvances,
  getHolidaySet,
  getLeaveTypes,
  getWeekOffDays,
  minutesBetween,
  normalizeLeaveCode,
} from '@/lib/hr-features'

/**
 * Batch B: shifts & roster, salary structure, payroll groups, payroll lock, arrears,
 * and the single payroll calculation used by the payroll screen, finalisation and payslips.
 */
let ensured = false
export async function ensurePayrollTables() {
  if (ensured) return
  // The shift table used to be created only by the attendance-settings screen; create it here too
  // so the Shifts screen works on a fresh database.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_shift_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:30', end_time TEXT NOT NULL DEFAULT '18:00',
      is_open_shift BOOLEAN NOT NULL DEFAULT FALSE, grace_minutes INT NOT NULL DEFAULT 15,
      is_default BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_employee_shifts (
      user_id UUID PRIMARY KEY, shift_id UUID NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
  await prisma.$executeRawUnsafe(`ALTER TABLE IF EXISTS hr_shift_templates ADD COLUMN IF NOT EXISTS break_minutes INT NOT NULL DEFAULT 0`).catch(() => {})
  await prisma.$executeRawUnsafe(`ALTER TABLE IF EXISTS hr_shift_templates ADD COLUMN IF NOT EXISTS work_days TEXT NOT NULL DEFAULT '1,2,3,4,5,6'`).catch(() => {})
  const existing: any[] = await prisma.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
       AND table_name IN ('hr_shift_weekly','hr_roster','hr_payroll_groups','hr_salary_structures','hr_payroll_locks','hr_arrears')`
  )
  if (existing.length < 6) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_shift_weekly (
        user_id TEXT NOT NULL, dow INT NOT NULL, shift_id UUID, is_off BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, dow))`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_roster (
        user_id TEXT NOT NULL, roster_date TEXT NOT NULL, shift_id UUID, is_off BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, roster_date))`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_payroll_groups (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE,
        pay_type TEXT NOT NULL DEFAULT 'monthly', description TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
    await prisma.$executeRawUnsafe(`
      INSERT INTO hr_payroll_groups (name, pay_type, description) VALUES
        ('Monthly', 'monthly', 'Fixed monthly salary'),
        ('Hourly', 'hourly', 'Paid per worked hour')
      ON CONFLICT (name) DO NOTHING`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_salary_structures (
        user_id TEXT PRIMARY KEY, group_id UUID,
        basic NUMERIC(12,2) NOT NULL DEFAULT 0, hra NUMERIC(12,2) NOT NULL DEFAULT 0,
        conveyance NUMERIC(12,2) NOT NULL DEFAULT 0, special NUMERIC(12,2) NOT NULL DEFAULT 0,
        other_allowance NUMERIC(12,2) NOT NULL DEFAULT 0, fixed_deduction NUMERIC(12,2) NOT NULL DEFAULT 0,
        fixed_deduction_label TEXT DEFAULT '', hourly_rate NUMERIC(10,2) NOT NULL DEFAULT 0,
        bank_account TEXT DEFAULT '', bank_ifsc TEXT DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_payroll_locks (
        month TEXT PRIMARY KEY, locked_by TEXT, locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_arrears (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id TEXT NOT NULL, user_name TEXT DEFAULT '',
        month TEXT NOT NULL, kind TEXT NOT NULL, amount NUMERIC(12,2) NOT NULL, note TEXT DEFAULT '',
        created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS hr_roster_date_idx ON hr_roster(roster_date)`)
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS hr_arrears_user_idx ON hr_arrears(user_id)`)
  }
  ensured = true
}

export const istMonth = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 7)

export async function isMonthLocked(ym: string): Promise<boolean> {
  await ensurePayrollTables()
  const r: any[] = await prisma.$queryRawUnsafe(`SELECT 1 FROM hr_payroll_locks WHERE month = $1`, ym)
  return r.length > 0
}

/** Error message if the date's payroll month is locked, else null. */
export async function lockedMessage(dateYmd: string): Promise<string | null> {
  const ym = dateYmd.slice(0, 7)
  return (await isMonthLocked(ym)) ? `Payroll for ${ym} is finalised and locked. Ask Super Admin to unlock it first.` : null
}

const num = (v: any) => Number(v) || 0
export function structureGross(s: any): number {
  if (!s) return 0
  return num(s.basic) + num(s.hra) + num(s.conveyance) + num(s.special) + num(s.other_allowance)
}

export interface PayrollRow {
  userId: string
  empCode: number
  fullName: string
  role: string
  groupName: string | null
  payType: 'monthly' | 'hourly'
  baseSalary: number
  earnings: { basic: number; hra: number; conveyance: number; special: number; otherAllowance: number }
  payableDays: number
  fullDays: number
  halfDays: number
  absentDays: number
  notJoinedDays: number
  weekOffs: number
  leaves: number
  unpaidLeaves: number
  holidays: number
  workedHours: number
  overtimeHours: string
  missingPunchOutDays: number
  attendanceDeduction: number
  advanceDeduction: number
  fixedDeduction: number
  fixedDeductionLabel: string
  arrearsHeld: number
  arrearsPaid: number
  deductions: number
  netAmount: number
  status: string
}

/**
 * The one payroll calculation. `onlyUserId` limits it to one employee (self view / payslip).
 * Finalised months return the stored Salary figures (deductions / net) so payslips never change.
 */
export async function computePayroll(monthStr: string, opts: { onlyUserId?: string } = {}) {
  await Promise.all([ensureHrSwipesTable(), ensureHrFeatureTables(), ensurePayrollTables()])
  const [yearStr, mStr] = monthStr.split('-')
  const year = Number(yearStr) || new Date().getFullYear()
  const month = Number(mStr) || new Date().getMonth() + 1
  const ym = `${year}-${String(month).padStart(2, '0')}`
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const startDate = `${ym}-01`
  const endDate = `${ym}-${String(daysInMonth).padStart(2, '0')}`
  const only = opts.onlyUserId

  const [users, salaries, swipesRaw, attendanceRaw, leavesRaw, rulesRows] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, ...(only ? { id: only } : {}) },
      select: { id: true, fullName: true, email: true, joiningDate: true, role: { select: { name: true } } },
      orderBy: { fullName: 'asc' },
    }),
    prisma.salary.findMany({ where: { month, year, ...(only ? { userId: only } : {}) } }),
    prisma.$queryRawUnsafe<any[]>(
      `SELECT user_id::text AS user_id, swipe_type, swipe_time, date_ist FROM hr_swipes
        WHERE date_ist >= $1 AND date_ist <= $2 ${only ? 'AND user_id::text = $3' : ''} ORDER BY swipe_time ASC`,
      ...(only ? [startDate, endDate, only] : [startDate, endDate])
    ),
    prisma.attendance.findMany({
      where: { date: { gte: new Date(`${startDate}T00:00:00.000Z`), lte: new Date(`${endDate}T23:59:59.999Z`) }, ...(only ? { userId: only } : {}) },
    }),
    prisma.leaveRequest.findMany({
      where: {
        status: { equals: 'approved', mode: 'insensitive' },
        startDate: { lte: new Date(`${endDate}T23:59:59.999Z`) },
        endDate: { gte: new Date(`${startDate}T00:00:00.000Z`) },
        ...(only ? { userId: only } : {}),
      },
    }),
    prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_attendance_rules WHERE id = 'default' LIMIT 1`).catch(() => [] as any[]),
  ])
  const userIds = users.map((u) => u.id)
  const fdMin = Number(rulesRows?.[0]?.full_day_minutes ?? 420)
  const hdMin = Number(rulesRows?.[0]?.half_day_minutes ?? 240)
  const otMin = Number(rulesRows?.[0]?.overtime_after_minutes ?? 510)

  const [holidayMap, globalWeekOff, leaveTypes, outdoorRows, advances, structures, groups, shifts, empShifts, weekly, roster, arrears] =
    await Promise.all([
      getHolidaySet(startDate, endDate),
      getWeekOffDays(),
      getLeaveTypes(),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id, request_date, from_time, to_time FROM hr_outdoor_requests
          WHERE status = 'approved' AND kind = 'outdoor_duty' AND request_date >= $1 AND request_date <= $2`,
        startDate, endDate
      ),
      getApprovedAdvances(userIds),
      prisma.$queryRawUnsafe<any[]>(`SELECT *, group_id::text AS group_id FROM hr_salary_structures WHERE user_id = ANY($1::text[])`, userIds),
      prisma.$queryRawUnsafe<any[]>(`SELECT id::text AS id, name, pay_type FROM hr_payroll_groups`),
      prisma.$queryRawUnsafe<any[]>(`SELECT id::text AS id, * FROM hr_shift_templates`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id::text AS user_id, shift_id::text AS shift_id FROM hr_employee_shifts`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id, dow, shift_id::text AS shift_id, is_off FROM hr_shift_weekly WHERE user_id = ANY($1::text[])`, userIds),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id, roster_date, shift_id::text AS shift_id, is_off FROM hr_roster
          WHERE roster_date >= $1 AND roster_date <= $2 AND user_id = ANY($3::text[])`,
        startDate, endDate, userIds
      ),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id, month, kind, amount FROM hr_arrears WHERE month = $1 AND user_id = ANY($2::text[])`, ym, userIds),
    ])

  const unpaidCodes = new Set(leaveTypes.filter((t) => !t.is_paid).map((t) => t.code))
  const outdoorMins = new Map<string, number>()
  for (const o of outdoorRows) {
    const k = `${o.user_id}|${o.request_date}`
    outdoorMins.set(k, (outdoorMins.get(k) || 0) + minutesBetween(o.from_time, o.to_time))
  }
  const salaryMap = new Map(salaries.map((s) => [s.userId, s]))
  const fallbackSalaries = await prisma.salary.findMany({
    where: { baseAmount: { gt: 0 }, userId: { in: userIds } },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    select: { userId: true, baseAmount: true },
  })
  const fallbackMap = new Map<string, number>()
  for (const s of fallbackSalaries) if (!fallbackMap.has(s.userId)) fallbackMap.set(s.userId, s.baseAmount)
  const structMap = new Map(structures.map((s) => [String(s.user_id), s]))
  const groupMap = new Map(groups.map((g) => [g.id, g]))
  const shiftById = new Map(shifts.map((s) => [String(s.id), s]))
  const defaultShift = shifts.find((s) => s.is_default) || null
  const empShiftMap = new Map(empShifts.map((e) => [e.user_id, e.shift_id]))
  const weeklyMap = new Map(weekly.map((w) => [`${w.user_id}|${w.dow}`, w]))
  const rosterMap = new Map(roster.map((r) => [`${r.user_id}|${r.roster_date}`, r]))
  const swipeMap = new Map<string, any[]>()
  for (const s of swipesRaw) {
    const k = `${s.user_id}|${s.date_ist}`
    if (!swipeMap.has(k)) swipeMap.set(k, [])
    swipeMap.get(k)!.push(s)
  }
  const manualMap = new Map(attendanceRaw.map((a) => [`${a.userId}|${a.date.toISOString().slice(0, 10)}`, a]))
  const todayIST = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)

  /** Shift + week-off for a user on a date: roster > weekly pattern > assigned shift work days > global week-off. */
  const dayPlan = (uid: string, dateStr: string, dow: number) => {
    const r = rosterMap.get(`${uid}|${dateStr}`)
    if (r) return { off: !!r.is_off, shift: r.shift_id ? shiftById.get(r.shift_id) : undefined }
    const w = weeklyMap.get(`${uid}|${dow}`)
    if (w) return { off: !!w.is_off, shift: w.shift_id ? shiftById.get(w.shift_id) : undefined }
    const sh = shiftById.get(empShiftMap.get(uid) || '') || defaultShift
    if (sh && sh.work_days && empShiftMap.has(uid)) {
      const days = String(sh.work_days).split(',').map((x: string) => Number(x.trim()))
      return { off: !days.includes(dow), shift: sh }
    }
    return { off: globalWeekOff.has(dow), shift: sh || undefined }
  }

  const rows: PayrollRow[] = users.map((u, idx) => {
    let fullDays = 0, halfDays = 0, absentDays = 0, weekOffs = 0, leaves = 0, holidays = 0
    let overtimeMins = 0, missingPunchOutDays = 0, unpaidLeaves = 0, workedMins = 0, notJoinedDays = 0
    const joinedOn = u.joiningDate ? new Date(u.joiningDate).toISOString().slice(0, 10) : ''

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${ym}-${String(d).padStart(2, '0')}`
      if (dateStr > todayIST) continue
      // Days before the joining date are not worked and not paid, but they are not "absent" either
      if (joinedOn && dateStr < joinedOn) { notJoinedDays++; continue }
      const k = `${u.id}|${dateStr}`
      const manual = manualMap.get(k)
      const daySwipes = swipeMap.get(k) || []
      const dow = new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()
      const plan = dayPlan(u.id, dateStr, dow)
      const leaveToday = leavesRaw.find(
        (l) => l.userId === u.id && dateStr >= l.startDate.toISOString().slice(0, 10) && dateStr <= l.endDate.toISOString().slice(0, 10)
      )
      const isHoliday = holidayMap.has(dateStr)
      const onLeave = !!leaveToday && !plan.off && !isHoliday
      const approvedOutdoor = outdoorMins.get(k) || 0

      let code = 'A'
      if (manual && (manual.notes?.includes('[MANUAL]') || ['FD', 'HD', 'A', 'L1', 'WO', 'H'].includes((manual.status || '').toUpperCase()))) {
        code = manual.status.toUpperCase()
      } else if (onLeave) {
        code = unpaidCodes.has(normalizeLeaveCode(leaveToday!.type, leaveTypes)) ? 'LWP' : 'L1'
      } else if (daySwipes.length === 0 && approvedOutdoor > 0) {
        workedMins += approvedOutdoor
        code = approvedOutdoor >= fdMin ? 'FD' : approvedOutdoor >= hdMin ? 'HD' : 'A'
      } else if (daySwipes.length > 0) {
        const { workMins: rawMins, breakMins, hasPunchIn, hasPunchOut } = computeDayWork(
          daySwipes.map((s: any) => ({ type: s.swipe_type, time: s.swipe_time }))
        )
        // Fixed break: if the shift has a break and the employee didn't punch for lunch, deduct it
        const fixedBreak = Number(plan.shift?.break_minutes || 0)
        const workMins = breakMins === 0 && fixedBreak > 0 ? Math.max(0, rawMins - fixedBreak) : rawMins
        if (!hasPunchIn) code = 'A'
        else if (!hasPunchOut) {
          if (dateStr < todayIST) missingPunchOutDays++
          code = 'HD'
        } else {
          workedMins += workMins
          if (workMins >= fdMin) {
            code = 'FD'
            overtimeMins += Math.max(0, workMins - otMin)
          } else code = workMins >= hdMin ? 'HD' : 'A'
        }
      } else if (isHoliday) code = 'H'
      else if (plan.off) code = 'WO'

      if (code === 'FD') fullDays++
      else if (code === 'HD') halfDays++
      else if (code === 'WO') weekOffs++
      else if (code === 'L1') leaves++
      else if (code === 'H') holidays++
      else if (code === 'LWP') unpaidLeaves++
      else if (code === 'A') absentDays++
    }

    const st = structMap.get(u.id)
    const grp = st?.group_id ? groupMap.get(st.group_id) : null
    const payType: 'monthly' | 'hourly' = grp?.pay_type === 'hourly' ? 'hourly' : 'monthly'
    const sal = salaryMap.get(u.id)
    const gross = structureGross(st)
    const workedHours = Math.round((workedMins / 60) * 100) / 100
    const baseSalary =
      payType === 'hourly'
        ? Math.round(workedHours * num(st?.hourly_rate))
        : gross > 0 ? gross : sal?.baseAmount ?? fallbackMap.get(u.id) ?? 0
    const perDay = payType === 'monthly' && baseSalary > 0 ? baseSalary / daysInMonth : 0
    const attendanceDeduction = payType === 'monthly' ? Math.round((absentDays + notJoinedDays + unpaidLeaves + halfDays * 0.5) * perDay) : 0
    const advanceDeduction = advances.filter((a) => a.user_id === u.id).reduce((s, a) => s + deductionForMonth(a, ym), 0)
    const fixedDeduction = Math.round(num(st?.fixed_deduction))
    const myArrears = arrears.filter((a) => String(a.user_id) === u.id)
    const arrearsHeld = Math.round(myArrears.filter((a) => a.kind === 'held').reduce((s, a) => s + num(a.amount), 0))
    const arrearsPaid = Math.round(myArrears.filter((a) => a.kind === 'paid').reduce((s, a) => s + num(a.amount), 0))
    const computedDeductions = attendanceDeduction + advanceDeduction + fixedDeduction + arrearsHeld
    const finalized = sal && (sal.status || '').toLowerCase() === 'finalized'
    const deductions = finalized ? sal!.deductions : computedDeductions
    const netAmount = finalized ? sal!.netAmount : Math.max(0, Math.round(baseSalary - computedDeductions + arrearsPaid))

    return {
      userId: u.id,
      empCode: idx + 1,
      fullName: u.fullName || u.email,
      role: u.role?.name || 'Staff',
      groupName: grp?.name || null,
      payType,
      baseSalary,
      earnings: {
        basic: num(st?.basic), hra: num(st?.hra), conveyance: num(st?.conveyance),
        special: num(st?.special), otherAllowance: num(st?.other_allowance),
      },
      payableDays: fullDays + halfDays * 0.5 + weekOffs + leaves + holidays,
      fullDays, halfDays, absentDays, notJoinedDays, weekOffs, leaves, unpaidLeaves, holidays,
      workedHours,
      overtimeHours: `${Math.floor(overtimeMins / 60)}h ${Math.round(overtimeMins % 60)}m`,
      missingPunchOutDays,
      attendanceDeduction,
      advanceDeduction,
      fixedDeduction,
      fixedDeductionLabel: st?.fixed_deduction_label || '',
      arrearsHeld,
      arrearsPaid,
      deductions,
      netAmount,
      status: sal?.status || 'Draft',
    }
  })

  return { month: ym, daysInMonth, locked: await isMonthLocked(ym), rows }
}
