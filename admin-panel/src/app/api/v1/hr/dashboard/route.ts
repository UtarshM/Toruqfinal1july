import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureHrSwipesTable, getTodayIstDate } from '@/lib/hr-swipes'
import { ensureAttendanceTables } from '@/lib/hr-attendance'
import { ensureHrFeatureTables, getHolidaySet, getWeekOffDays, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const istMinutes = (d: Date) => {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000)
  return ist.getUTCHours() * 60 + ist.getUTCMinutes()
}

/**
 * GET /hr/dashboard — today's attendance summary (Super Admin / HR / Manager; managers see their team)
 * { date, total, checkedIn, working, onBreak, outdoor, notIn, onLeave, late, onTime, pendingApprovals,
 *   holiday, weekOff, byRole: [{role, total, checkedIn, notIn, onLeave}], people: [{userId, fullName, role, status, firstIn, late}] }
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const roles = roleOf(context)
  if (!roles.hrAdmin && !roles.manager) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  try {
    await Promise.all([ensureHrSwipesTable(), ensureAttendanceTables(), ensureHrFeatureTables()])
    const today = getTodayIstDate()
    const dayStart = new Date(`${today}T00:00:00.000Z`)
    const [users, swipes, leaves, shiftsRows, empShiftRows, holidays, weekOff] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true, deletedAt: null, ...(roles.hrAdmin ? {} : { managerId: context.userId }) },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
        orderBy: { fullName: 'asc' },
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id::text AS user_id, swipe_type, swipe_time FROM hr_swipes WHERE date_ist = $1 ORDER BY swipe_time ASC`,
        today
      ),
      prisma.leaveRequest.findMany({
        where: { status: { equals: 'approved', mode: 'insensitive' }, startDate: { lte: dayStart }, endDate: { gte: dayStart } },
        select: { userId: true },
      }),
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_shift_templates`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id::text AS user_id, shift_id::text AS shift_id FROM hr_employee_shifts`).catch(() => [] as any[]),
      getHolidaySet(today, today),
      getWeekOffDays(),
    ])

    const shiftById = new Map(shiftsRows.map((s) => [String(s.id), s]))
    const defaultShift = shiftsRows.find((s) => s.is_default) || { start_time: '09:30', grace_minutes: 15, is_open_shift: false }
    const empShift = new Map(empShiftRows.map((e) => [e.user_id, shiftById.get(e.shift_id)]))
    const onLeave = new Set(leaves.map((l) => l.userId))
    const byUser = new Map<string, any[]>()
    for (const s of swipes) {
      if (!byUser.has(s.user_id)) byUser.set(s.user_id, [])
      byUser.get(s.user_id)!.push(s)
    }

    const people = users.map((u) => {
      const list = byUser.get(u.id) || []
      const last = list[list.length - 1]?.swipe_type
      const firstIn = list.find((s) => s.swipe_type === 'punch_in')?.swipe_time || null
      let status = 'not_in'
      if (onLeave.has(u.id)) status = 'on_leave'
      else if (!list.length) status = 'not_in'
      else if (last === 'punch_out') status = 'left'
      else if (last === 'lunch_out' || last === 'personal_work') status = 'on_break'
      else if (last === 'outdoor_duty') status = 'outdoor'
      else status = 'working'
      let late = false
      const sh: any = empShift.get(u.id) || defaultShift
      if (firstIn && !sh.is_open_shift) {
        const [h, m] = String(sh.start_time || '09:30').split(':').map(Number)
        late = istMinutes(new Date(firstIn)) > (h || 9) * 60 + (m || 30) + Number(sh.grace_minutes ?? 15)
      }
      return { userId: u.id, fullName: u.fullName || u.email, role: u.role?.name || 'Staff', status, firstIn, late }
    })

    const count = (st: string) => people.filter((p) => p.status === st).length
    const checkedIn = people.filter((p) => p.firstIn).length
    const roleMap = new Map<string, { role: string; total: number; checkedIn: number; notIn: number; onLeave: number }>()
    for (const p of people) {
      const r = roleMap.get(p.role) || { role: p.role, total: 0, checkedIn: 0, notIn: 0, onLeave: 0 }
      r.total++
      if (p.firstIn) r.checkedIn++
      else if (p.status === 'on_leave') r.onLeave++
      else r.notIn++
      roleMap.set(p.role, r)
    }

    // Pending approvals visible to this approver
    const [pl, po, pc, pa] = await Promise.all([
      prisma.leaveRequest.count({ where: { status: { in: roles.hrAdmin ? ['Pending', 'pending', 'L1 Approved'] : ['Pending', 'pending'] }, ...(roles.hrAdmin ? {} : { userId: { in: users.map((u) => u.id) } }) } }),
      prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*)::int AS n FROM hr_outdoor_requests WHERE status = ANY($1::text[]) ${roles.hrAdmin ? '' : 'AND user_id = ANY($2::text[])'}`, roles.hrAdmin ? ['pending', 'l1_approved'] : ['pending'], ...(roles.hrAdmin ? [] : [users.map((u) => u.id)])),
      prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*)::int AS n FROM hr_attendance_corrections WHERE status = ANY($1::text[]) ${roles.hrAdmin ? '' : 'AND user_id = ANY($2::text[])'}`, roles.hrAdmin ? ['pending', 'l1_approved'] : ['pending'], ...(roles.hrAdmin ? [] : [users.map((u) => u.id)])),
      roles.hrAdmin ? prisma.$queryRawUnsafe<any[]>(`SELECT COUNT(*)::int AS n FROM hr_advances WHERE status = 'pending'`) : Promise.resolve([{ n: 0 }]),
    ])

    return NextResponse.json({
      date: today,
      holiday: holidays.get(today) || null,
      weekOff: weekOff.has(new Date(`${today}T00:00:00Z`).getUTCDay()),
      total: people.length,
      checkedIn,
      working: count('working'),
      onBreak: count('on_break'),
      outdoor: count('outdoor'),
      left: count('left'),
      notIn: count('not_in'),
      onLeave: count('on_leave'),
      late: people.filter((p) => p.late).length,
      onTime: people.filter((p) => p.firstIn && !p.late).length,
      pendingApprovals: pl + Number(po[0]?.n || 0) + Number(pc[0]?.n || 0) + Number(pa[0]?.n || 0),
      byRole: Array.from(roleMap.values()).sort((a, b) => b.total - a.total),
      people,
    })
  } catch (err) {
    console.error('[hr dashboard GET]', err)
    return NextResponse.json({ error: 'Failed to load dashboard' }, { status: 500 })
  }
}
