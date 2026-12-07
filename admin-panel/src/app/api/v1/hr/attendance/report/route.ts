import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'

export const dynamic = 'force-dynamic'

function getISTDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().slice(0, 10)
}

function getDateRange(startStr: string, endStr: string): string[] {
  const dates: string[] = []
  const start = new Date(`${startStr}T00:00:00.000Z`)
  const end = new Date(`${endStr}T00:00:00.000Z`)
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return dates
  const cur = new Date(start)
  let guard = 0
  while (cur <= end && guard < 62) {
    dates.push(cur.toISOString().slice(0, 10))
    cur.setUTCDate(cur.getUTCDate() + 1)
    guard++
  }
  return dates
}

function formatTime12h(isoOrDate: Date | string | null): string {
  if (!isoOrDate) return '-'
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase()
}

function formatDuration(mins: number): string {
  if (mins <= 0) return '-'
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const STATUS_CODE_MAP: Record<string, string> = {
  FD: 'FD',
  PRESENT: 'FD',
  HD: 'HD',
  HALF_DAY: 'HD',
  'HALF-DAY': 'HD',
  A: 'A',
  ABSENT: 'A',
  L1: 'L1',
  LEAVE: 'L1',
  HDL1: 'HDL1',
  'HD/HDL1': 'HD/HDL1',
  WO: 'WO',
  WEEK_OFF: 'WO',
  H: 'H',
  HOLIDAY: 'H',
}

export async function GET(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const ctx = auth.context

    const roleUpper = (ctx.role || '').toUpperCase()
    const isManagerOrHr =
      roleUpper.includes('SUPER') ||
      roleUpper.includes('ADMIN') ||
      roleUpper.includes('HR') ||
      roleUpper.includes('MANAGER')

    const { searchParams } = new URL(req.url)
    const todayIST = getISTDateString()
    const defaultStart = `${todayIST.slice(0, 8)}01`
    const startDate = searchParams.get('startDate') || defaultStart
    const endDate = searchParams.get('endDate') || todayIST
    const quickDate = searchParams.get('date') || todayIST
    const roleFilter = (searchParams.get('role') || '').trim()
    const search = (searchParams.get('search') || '').trim().toLowerCase()
    const scopeMineOnly = !isManagerOrHr || searchParams.get('mine') === '1'

    // Ensure hr_swipes table exists
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_swipes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        swipe_type TEXT NOT NULL,
        swipe_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        date_ist TEXT NOT NULL,
        note TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `)

    const dates = getDateRange(startDate, endDate)
    const allDatesNeeded = Array.from(new Set([...dates, quickDate])).sort()
    const minDate = allDatesNeeded[0] || todayIST
    const maxDate = allDatesNeeded[allDatesNeeded.length - 1] || todayIST

    const [users, swipesRaw, attendanceRaw, leavesRaw] = await Promise.all([
      prisma.user.findMany({
        where: {
          isActive: true,
          ...(scopeMineOnly ? { id: ctx.userId } : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: { select: { name: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT id, user_id, swipe_type, swipe_time, date_ist, note
         FROM hr_swipes
         WHERE date_ist >= $1 AND date_ist <= $2
         ${scopeMineOnly ? 'AND user_id = $3::uuid' : ''}
         ORDER BY swipe_time ASC`,
        ...(scopeMineOnly ? [minDate, maxDate, ctx.userId] : [minDate, maxDate])
      ),
      prisma.attendance.findMany({
        where: {
          date: {
            gte: new Date(`${minDate}T00:00:00.000Z`),
            lte: new Date(`${maxDate}T23:59:59.999Z`),
          },
          ...(scopeMineOnly ? { userId: ctx.userId } : {}),
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: 'approved',
          startDate: { lte: new Date(`${maxDate}T23:59:59.999Z`) },
          endDate: { gte: new Date(`${minDate}T00:00:00.000Z`) },
          ...(scopeMineOnly ? { userId: ctx.userId } : {}),
        },
      }),
    ])

    // Load configurable shift templates & attendance rules (Attendo defaults: 7h FD, 4h HD, 8h30m OT)
    const [rulesRows, shiftsRows, empShiftsRows] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_attendance_rules WHERE id = 'default' LIMIT 1`).catch(() => []),
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_shift_templates`).catch(() => []),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id, shift_id FROM hr_employee_shifts`).catch(() => []),
    ])
    const fdMins = Number(rulesRows?.[0]?.full_day_minutes ?? 420)
    const hdMins = Number(rulesRows?.[0]?.half_day_minutes ?? 240)
    const otMins = Number(rulesRows?.[0]?.overtime_after_minutes ?? 510)
    const weekOffSet = new Set(
      String(rulesRows?.[0]?.week_off_days ?? '0')
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((x) => !isNaN(x))
    )
    const shiftById = new Map<string, any>()
    let defaultShift: any = { name: '9:30 - 6:00', start_time: '09:30', is_open_shift: false, grace_minutes: 15 }
    for (const s of shiftsRows || []) {
      shiftById.set(String(s.id), s)
      if (s.is_default) defaultShift = s
    }
    const userShiftMap = new Map<string, any>()
    for (const es of empShiftsRows || []) {
      const sh = shiftById.get(String(es.shift_id))
      if (sh) userShiftMap.set(String(es.user_id), sh)
    }

    // Index swipes by `${userId}|${dateIST}`
    const swipeMap = new Map<string, any[]>()
    for (const s of swipesRaw || []) {
      const uid = String(s.user_id)
      const d = String(s.date_ist)
      const key = `${uid}|${d}`
      if (!swipeMap.has(key)) swipeMap.set(key, [])
      swipeMap.get(key)!.push({
        id: s.id,
        type: s.swipe_type,
        time: s.swipe_time,
        timeLabel: formatTime12h(s.swipe_time),
        note: s.note || '',
      })
    }

    // Index manual attendance overrides by `${userId}|${dateStr}`
    const manualMap = new Map<string, any>()
    for (const a of attendanceRaw || []) {
      const d = a.date.toISOString().slice(0, 10)
      manualMap.set(`${a.userId}|${d}`, a)
    }

    // Filter users by roleFilter & search
    const filteredUsers = users.filter((u) => {
      const rName = u.role?.name || 'Staff'
      if (roleFilter && roleFilter !== 'ALL' && rName !== roleFilter) return false
      if (search) {
        const hay = `${u.fullName || ''} ${u.email || ''} ${rName}`.toLowerCase()
        if (!hay.includes(search)) return false
      }
      return true
    })

    // Helper to compute day metrics for a user & date
    const computeDay = (userId: string, dateStr: string) => {
      const key = `${userId}|${dateStr}`
      const daySwipes = swipeMap.get(key) || []
      const manual = manualMap.get(key)
      const isManualAdjusted = Boolean(manual && (manual.notes?.includes('[MANUAL]') || STATUS_CODE_MAP[(manual.status || '').toUpperCase()]))

      const dayDateObj = new Date(`${dateStr}T00:00:00.000Z`)
      const dayOfWeek = dayDateObj.getUTCDay()
      const dayName = DAY_NAMES[dayOfWeek]

      // Check approved leave
      const hasLeave = leavesRaw.some((l) => {
        if (l.userId !== userId) return false
        const ls = l.startDate.toISOString().slice(0, 10)
        const le = l.endDate.toISOString().slice(0, 10)
        return dateStr >= ls && dateStr <= le
      })

      // Compute firstPunch, lastPunch, breakMins, workMins
      let firstPunchDate: Date | null = null
      let lastPunchDate: Date | null = null
      let breakMins = 0
      let activeBreakStart: Date | null = null
      let isCurrentlyWorking = false
      let isOnBreak = false

      if (daySwipes.length > 0) {
        const punchIns = daySwipes.filter((s) => s.type === 'punch_in')
        const punchOuts = daySwipes.filter((s) => s.type === 'punch_out')
        firstPunchDate = new Date((punchIns[0] || daySwipes[0]).time)
        const lastSwipe = daySwipes[daySwipes.length - 1]
        if (punchOuts.length > 0) {
          lastPunchDate = new Date(punchOuts[punchOuts.length - 1].time)
        } else if (daySwipes.length > 1) {
          lastPunchDate = new Date(lastSwipe.time)
        }

        for (const s of daySwipes) {
          const t = new Date(s.time)
          if (s.type === 'lunch_out' || s.type === 'personal_work') {
            if (!activeBreakStart) activeBreakStart = t
          } else if (s.type === 'lunch_in' || s.type === 'punch_in' || s.type === 'punch_out') {
            if (activeBreakStart) {
              breakMins += Math.max(0, (t.getTime() - activeBreakStart.getTime()) / 60000)
              activeBreakStart = null
            }
          }
        }

        if (dateStr === todayIST) {
          if (lastSwipe.type === 'lunch_out' || lastSwipe.type === 'personal_work') {
            isOnBreak = true
            if (activeBreakStart) {
              breakMins += Math.max(0, (Date.now() - activeBreakStart.getTime()) / 60000)
            }
          } else if (lastSwipe.type !== 'punch_out') {
            isCurrentlyWorking = true
          }
        }
      } else if (manual?.checkInTime) {
        firstPunchDate = manual.checkInTime
        lastPunchDate = manual.checkOutTime || null
      }

      let workMins = 0
      let isOngoing = false
      if (firstPunchDate) {
        const endRef =
          lastPunchDate && !(dateStr === todayIST && isCurrentlyWorking)
            ? lastPunchDate
            : dateStr === todayIST && isCurrentlyWorking
            ? new Date()
            : null
        if (endRef) {
          isOngoing = dateStr === todayIST && isCurrentlyWorking
          workMins = Math.max(0, (endRef.getTime() - firstPunchDate.getTime()) / 60000 - breakMins)
        }
      }

      const overtimeMins = Math.max(0, workMins - otMins)

      // Shift punctuality
      const empShift = userShiftMap.get(userId) || defaultShift
      let punctuality = 'Open Shift'
      if (!empShift.is_open_shift && firstPunchDate) {
        const [sh, sm] = String(empShift.start_time || '09:30').split(':').map(Number)
        const istPunch = new Date(firstPunchDate.getTime() + 5.5 * 60 * 60 * 1000)
        const punchMins = istPunch.getUTCHours() * 60 + istPunch.getUTCMinutes()
        const limitMins = (sh || 9) * 60 + (sm || 30) + Number(empShift.grace_minutes ?? 15)
        punctuality = punchMins <= limitMins ? 'On Time' : 'Late'
      }

      // Determine Attendo status code
      let statusCode = 'A'
      if (isManualAdjusted && manual) {
        statusCode = STATUS_CODE_MAP[(manual.status || '').toUpperCase()] || 'FD'
      } else if (hasLeave) {
        statusCode = 'L1'
      } else if (daySwipes.length > 0) {
        if (dateStr === todayIST && isCurrentlyWorking && workMins < fdMins) {
          statusCode = 'FD'
        } else if (workMins >= fdMins || (firstPunchDate && !lastPunchDate && dateStr === todayIST)) {
          statusCode = 'FD'
        } else if (workMins >= hdMins) {
          statusCode = 'HD'
        } else if (firstPunchDate && lastPunchDate) {
          statusCode = 'HD'
        } else {
          statusCode = dateStr === todayIST ? 'FD' : 'HD'
        }
      } else if (weekOffSet.has(dayOfWeek)) {
        statusCode = 'WO'
      } else if (dateStr > todayIST) {
        statusCode = '-'
      } else {
        statusCode = 'A'
      }

      return {
        date: dateStr,
        day: dayName,
        shiftName: empShift.name || '9:30 - 6:00',
        punctuality,
        firstPunch: formatTime12h(firstPunchDate),
        lastPunch: formatTime12h(lastPunchDate),
        workingHours: formatDuration(workMins),
        workingMinutes: Math.round(workMins),
        breakHours: formatDuration(breakMins),
        breakMinutes: Math.round(breakMins),
        overtimeHours: formatDuration(overtimeMins),
        status: statusCode,
        isManualAdjusted,
        isOngoing,
        isCurrentlyWorking,
        isOnBreak,
        hasLeave,
        punches: daySwipes,
      }
    }

    // 1. Quick Attendance & KPIs for `quickDate`
    let currentlyWorkingCount = 0
    let onBreakCount = 0
    let timeOffCount = 0
    let checkedInCount = 0
    let notInYetCount = 0

    const quickRows = filteredUsers.map((u, idx) => {
      const day = computeDay(u.id, quickDate)
      if (day.hasLeave || day.status === 'L1') {
        timeOffCount++
      } else if (day.punches.length > 0 || day.firstPunch !== '-') {
        checkedInCount++
        if (day.isOnBreak) onBreakCount++
        else if (day.isCurrentlyWorking) currentlyWorkingCount++
      } else {
        notInYetCount++
      }

      return {
        userId: u.id,
        empCode: idx + 1,
        fullName: u.fullName || u.email,
        email: u.email,
        role: u.role?.name || 'Staff',
        ...day,
      }
    })

    // 2. Attendance Master (flat rows for date range) & Muster + Daily Punch Matrix
    const masterRows: any[] = []
    const musterRows: any[] = []
    const punchMatrixRows: any[] = []

    for (let i = 0; i < filteredUsers.length; i++) {
      const u = filteredUsers[i]
      const rName = u.role?.name || 'Staff'
      const daysData: Record<string, any> = {}
      let fullDays = 0
      let halfDays = 0
      let absentDays = 0
      let weekOffs = 0
      let leavesCount = 0
      let holidays = 0

      for (const d of dates) {
        const day = computeDay(u.id, d)
        daysData[d] = day

        if (day.status === 'FD') fullDays++
        else if (day.status === 'HD') halfDays++
        else if (day.status === 'HD/HDL1') {
          halfDays += 0.5
          leavesCount += 0.5
        } else if (day.status === 'HDL1') {
          leavesCount += 0.5
        } else if (day.status === 'L1') leavesCount++
        else if (day.status === 'WO') weekOffs++
        else if (day.status === 'H') holidays++
        else if (day.status === 'A') absentDays++

        masterRows.push({
          userId: u.id,
          empCode: i + 1,
          fullName: u.fullName || u.email,
          role: rName,
          ...day,
        })
      }

      musterRows.push({
        userId: u.id,
        empCode: i + 1,
        fullName: u.fullName || u.email,
        role: rName,
        summary: {
          fullDays,
          halfDays,
          absentDays,
          weekOffs,
          leavesCount,
          holidays,
        },
        days: daysData,
      })

      punchMatrixRows.push({
        userId: u.id,
        empCode: i + 1,
        fullName: u.fullName || u.email,
        role: rName,
        days: daysData,
      })
    }

    const roleCounts: Record<string, number> = {}
    for (const u of users) {
      const rn = u.role?.name || 'Staff'
      roleCounts[rn] = (roleCounts[rn] || 0) + 1
    }

    return NextResponse.json({
      success: true,
      meta: {
        todayIST,
        quickDate,
        startDate,
        endDate,
        dates: dates.map((d) => ({
          date: d,
          day: DAY_NAMES[new Date(`${d}T00:00:00.000Z`).getUTCDay()],
        })),
        canManage: isManagerOrHr,
        roleCounts,
      },
      kpis: {
        totalEmployees: filteredUsers.length,
        currentlyWorking: currentlyWorkingCount,
        onBreak: onBreakCount,
        timeOff: timeOffCount,
        checkedIn: checkedInCount,
        notInYet: notInYetCount,
      },
      quickRows,
      masterRows,
      musterRows,
      punchMatrixRows,
    })
  } catch (err: any) {
    console.error('Attendo attendance report error:', err)
    return NextResponse.json(
      { error: 'Failed to generate attendance report', details: err.message },
      { status: 500 }
    )
  }
}
