import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureHrSwipesTable, computeDayWork } from '@/lib/hr-swipes'
import { deductionForMonth, ensureHrFeatureTables, getApprovedAdvances, getHolidaySet, getLeaveTypes, getWeekOffDays, minutesBetween, normalizeLeaveCode } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

function getISTMonthString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().slice(0, 7)
}

export async function GET(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const roleUpper = (auth.context.role || '').toUpperCase()
    const canManage =
      roleUpper.includes('SUPER') ||
      roleUpper.includes('ADMIN') ||
      roleUpper.includes('HR') ||
      roleUpper.includes('MANAGER') ||
      roleUpper.includes('ACCOUNTANT')

    const { searchParams } = new URL(req.url)
    const monthStr = searchParams.get('month') || getISTMonthString() // YYYY-MM
    const [yearStr, mStr] = monthStr.split('-')
    const year = Number(yearStr) || new Date().getFullYear()
    const month = Number(mStr) || new Date().getMonth() + 1
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()

    const startDate = `${year}-${String(month).padStart(2, '0')}-01`
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`

    await ensureHrSwipesTable()

    // Call internal muster logic directly by querying users, salaries, swipes, attendance, leaves
    const [users, salaries, swipesRaw, attendanceRaw, leavesRaw] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true, ...(!canManage ? { id: auth.context.userId } : {}) },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
        orderBy: { fullName: 'asc' },
      }),
      prisma.salary.findMany({
        where: { month, year, ...(!canManage ? { userId: auth.context.userId } : {}) },
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id::text AS user_id, swipe_type, swipe_time, date_ist FROM hr_swipes WHERE date_ist >= $1 AND date_ist <= $2 ORDER BY swipe_time ASC`,
        startDate,
        endDate
      ),
      prisma.attendance.findMany({
        where: {
          date: { gte: new Date(`${startDate}T00:00:00.000Z`), lte: new Date(`${endDate}T23:59:59.999Z`) },
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: { equals: 'approved', mode: 'insensitive' },
          startDate: { lte: new Date(`${endDate}T23:59:59.999Z`) },
          endDate: { gte: new Date(`${startDate}T00:00:00.000Z`) },
        },
      }),
    ])

    const rulesRows = await prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_attendance_rules WHERE id = 'default' LIMIT 1`).catch(() => [])
    const fdMin = Number(rulesRows?.[0]?.full_day_minutes ?? 420)
    const hdMin = Number(rulesRows?.[0]?.half_day_minutes ?? 240)
    const otMin = Number(rulesRows?.[0]?.overtime_after_minutes ?? 510)

    // Phase 2–4 inputs: holidays, configured week-offs, unpaid leave types,
    // approved outdoor duty and approved salary advances / loans
    await ensureHrFeatureTables()
    const [holidayMap, weekOffDays, leaveTypes, outdoorRows, advances] = await Promise.all([
      getHolidaySet(startDate, endDate),
      getWeekOffDays(),
      getLeaveTypes(),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id, request_date, from_time, to_time FROM hr_outdoor_requests
         WHERE status = 'approved' AND kind = 'outdoor_duty' AND request_date >= $1 AND request_date <= $2`,
        startDate,
        endDate
      ),
      getApprovedAdvances(users.map((u) => u.id)),
    ])
    const unpaidCodes = new Set(leaveTypes.filter((t) => !t.is_paid).map((t) => t.code))
    const outdoorMins = new Map<string, number>()
    for (const o of outdoorRows) {
      const k = `${o.user_id}|${o.request_date}`
      outdoorMins.set(k, (outdoorMins.get(k) || 0) + minutesBetween(o.from_time, o.to_time))
    }

    const salaryMap = new Map<string, any>()
    for (const s of salaries) salaryMap.set(s.userId, s)

    // Latest known base salary fallback from any previous month
    const fallbackSalaries = await prisma.salary.findMany({
      where: { baseAmount: { gt: 0 } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    })
    const fallbackMap = new Map<string, number>()
    for (const s of fallbackSalaries) {
      if (!fallbackMap.has(s.userId)) fallbackMap.set(s.userId, s.baseAmount)
    }

    const swipeMap = new Map<string, any[]>()
    for (const s of swipesRaw || []) {
      const k = `${s.user_id}|${s.date_ist}`
      if (!swipeMap.has(k)) swipeMap.set(k, [])
      swipeMap.get(k)!.push(s)
    }

    const manualMap = new Map<string, any>()
    for (const a of attendanceRaw) {
      manualMap.set(`${a.userId}|${a.date.toISOString().slice(0, 10)}`, a)
    }

    const todayIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)

    const rows = users.map((u, idx) => {
      let fullDays = 0
      let halfDays = 0
      let absentDays = 0
      let weekOffs = 0
      let leaves = 0
      let holidays = 0
      let overtimeMins = 0
      let missingPunchOutDays = 0
      let unpaidLeaves = 0

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        if (dateStr > todayIST) continue
        const k = `${u.id}|${dateStr}`
        const manual = manualMap.get(k)
        const daySwipes = swipeMap.get(k) || []
        const dow = new Date(`${dateStr}T00:00:00.000Z`).getUTCDay()
        const leaveToday = leavesRaw.find(
          (l) => l.userId === u.id && dateStr >= l.startDate.toISOString().slice(0, 10) && dateStr <= l.endDate.toISOString().slice(0, 10)
        )
        const isWeekOff = weekOffDays.has(dow)
        const isHoliday = holidayMap.has(dateStr)
        const onLeave = !!leaveToday && !isWeekOff && !isHoliday
        const approvedOutdoor = outdoorMins.get(k) || 0

        let code = 'A'
        if (manual && (manual.notes?.includes('[MANUAL]') || ['FD', 'HD', 'A', 'L1', 'WO', 'H'].includes((manual.status || '').toUpperCase()))) {
          code = manual.status.toUpperCase()
        } else if (onLeave) {
          code = unpaidCodes.has(normalizeLeaveCode(leaveToday!.type, leaveTypes)) ? 'LWP' : 'L1'
        } else if (daySwipes.length === 0 && approvedOutdoor > 0) {
          // Approved out door duty for the whole day (no office punches)
          code = approvedOutdoor >= fdMin ? 'FD' : approvedOutdoor >= hdMin ? 'HD' : 'A'
        } else if (daySwipes.length > 0) {
          const { workMins, hasPunchIn, hasPunchOut } = computeDayWork(
            daySwipes.map((s: any) => ({ type: s.swipe_type, time: s.swipe_time }))
          )
          if (!hasPunchIn) {
            code = 'A'
          } else if (!hasPunchOut) {
            // Forgot to punch out: pay half day and flag it for HR to correct (never a free full day)
            if (dateStr < todayIST) missingPunchOutDays++
            code = 'HD'
          } else if (workMins >= fdMin) {
            code = 'FD'
            overtimeMins += Math.max(0, workMins - otMin)
          } else if (workMins >= hdMin) {
            code = 'HD'
          } else {
            code = 'A'
          }
        } else if (isHoliday) {
          code = 'H'
        } else if (isWeekOff) {
          code = 'WO'
        }

        if (code === 'FD') fullDays++
        else if (code === 'HD') halfDays++
        else if (code === 'WO') weekOffs++
        else if (code === 'L1') leaves++
        else if (code === 'H') holidays++
        else if (code === 'LWP') unpaidLeaves++
        else if (code === 'A') absentDays++
      }

      const sal = salaryMap.get(u.id)
      const baseSalary = sal?.baseAmount ?? fallbackMap.get(u.id) ?? 0
      const payableDays = fullDays + halfDays * 0.5 + weekOffs + leaves + holidays
      const perDay = baseSalary > 0 ? baseSalary / daysInMonth : 0
      const advanceDeduction = advances
        .filter((a) => a.user_id === u.id)
        .reduce((sum, a) => sum + deductionForMonth(a, monthStr), 0)
      const attendanceDeduction = Math.round((absentDays + unpaidLeaves + halfDays * 0.5) * perDay)
      const computedDeductions = attendanceDeduction + advanceDeduction
      const deductions = sal ? sal.deductions : computedDeductions
      const netAmount = sal ? sal.netAmount : Math.max(0, Math.round(baseSalary - deductions))

      return {
        userId: u.id,
        empCode: idx + 1,
        fullName: u.fullName || u.email,
        role: u.role?.name || 'Staff',
        baseSalary,
        payableDays,
        fullDays,
        halfDays,
        absentDays,
        weekOffs,
        leaves,
        holidays,
        missingPunchOutDays,
        unpaidLeaves,
        attendanceDeduction,
        advanceDeduction,
        overtimeHours: `${Math.floor(overtimeMins / 60)}h ${Math.round(overtimeMins % 60)}m`,
        deductions,
        netAmount,
        status: sal?.status || 'Draft',
      }
    })

    return NextResponse.json({
      success: true,
      month: monthStr,
      daysInMonth,
      canManage,
      rows,
    })
  } catch (err: any) {
    console.error('Payroll GET error:', err)
    return NextResponse.json({ error: 'Failed to load payroll', details: err.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const roleUpper = (auth.context.role || '').toUpperCase()
    const canManage =
      roleUpper.includes('SUPER') ||
      roleUpper.includes('ADMIN') ||
      roleUpper.includes('HR') ||
      roleUpper.includes('ACCOUNTANT')

    if (!canManage) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await req.json()
    const monthStr = String(body.month || getISTMonthString())
    const [yearStr, mStr] = monthStr.split('-')
    const year = Number(yearStr)
    const month = Number(mStr)
    const items: Array<{ userId: string; baseSalary: number; deductions: number; netAmount: number; status?: string }> =
      Array.isArray(body.items) ? body.items : []

    if (!year || !month || items.length === 0) {
      return NextResponse.json({ error: 'month and items required' }, { status: 400 })
    }

    for (const item of items) {
      await prisma.salary.upsert({
        where: { userId_month_year: { userId: item.userId, month, year } },
        update: {
          baseAmount: Number(item.baseSalary || 0),
          deductions: Number(item.deductions || 0),
          netAmount: Number(item.netAmount || 0),
          status: item.status || 'Finalized',
        },
        create: {
          userId: item.userId,
          month,
          year,
          baseAmount: Number(item.baseSalary || 0),
          deductions: Number(item.deductions || 0),
          netAmount: Number(item.netAmount || 0),
          status: item.status || 'Finalized',
        },
      })
    }

    return NextResponse.json({ success: true, count: items.length })
  } catch (err: any) {
    console.error('Payroll POST error:', err)
    return NextResponse.json({ error: 'Failed to save payroll', details: err.message }, { status: 500 })
  }
}
