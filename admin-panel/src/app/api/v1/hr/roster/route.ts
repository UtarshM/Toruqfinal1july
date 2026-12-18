import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables, isMonthLocked } from '@/lib/hr-payroll'
import { getWeekOffDays, isValidYmd, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f-]{36}$/i

/**
 * GET /hr/roster?from=YYYY-MM-DD&days=7
 *  -> { dates, shifts:[{id,name,startTime,endTime}], rows:[{userId, fullName, role, defaultShiftId,
 *        weekly:{0..6:{shiftId,isOff}}, cells:{date:{shiftId,isOff,source:'roster'|'weekly'|'default'}}}] }
 * Managers see their team; HR / Super Admin see everyone; others see only themselves.
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensurePayrollTables()
    const sp = new URL(req.url).searchParams
    const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
    const from = isValidYmd(sp.get('from') || '') ? String(sp.get('from')) : today
    const n = Math.min(31, Math.max(1, Number(sp.get('days')) || 7))
    const dates: string[] = []
    for (let i = 0; i < n; i++) {
      const d = new Date(`${from}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() + i)
      dates.push(d.toISOString().slice(0, 10))
    }
    const roles = roleOf(context)
    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        ...(roles.hrAdmin ? {} : roles.manager ? { OR: [{ managerId: context.userId }, { id: context.userId }] } : { id: context.userId }),
      },
      select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
      orderBy: { fullName: 'asc' },
    })
    const ids = users.map((u) => u.id)
    const [shifts, emp, weekly, roster, globalOff] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(`SELECT id::text AS id, name, start_time, end_time, work_days, is_default FROM hr_shift_templates ORDER BY start_time`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id::text AS user_id, shift_id::text AS shift_id FROM hr_employee_shifts`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id, dow, shift_id::text AS shift_id, is_off FROM hr_shift_weekly WHERE user_id = ANY($1::text[])`, ids),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id, roster_date, shift_id::text AS shift_id, is_off FROM hr_roster WHERE user_id = ANY($1::text[]) AND roster_date >= $2 AND roster_date <= $3`,
        ids, dates[0], dates[dates.length - 1]
      ),
      getWeekOffDays(),
    ])
    const defaultShift = shifts.find((s) => s.is_default)
    const empMap = new Map(emp.map((e) => [e.user_id, e.shift_id]))
    const shiftMap = new Map(shifts.map((s) => [s.id, s]))
    const rows = users.map((u) => {
      const wk: Record<number, { shiftId: string | null; isOff: boolean }> = {}
      for (const w of weekly.filter((x) => x.user_id === u.id)) wk[w.dow] = { shiftId: w.shift_id, isOff: w.is_off }
      const defId = empMap.get(u.id) || defaultShift?.id || null
      const cells: Record<string, { shiftId: string | null; isOff: boolean; source: string }> = {}
      for (const d of dates) {
        const r = roster.find((x) => x.user_id === u.id && x.roster_date === d)
        const dow = new Date(`${d}T00:00:00Z`).getUTCDay()
        if (r) cells[d] = { shiftId: r.shift_id, isOff: r.is_off, source: 'roster' }
        else if (wk[dow]) cells[d] = { ...wk[dow], source: 'weekly' }
        else {
          const sh = defId ? shiftMap.get(defId) : null
          const off = sh && empMap.has(u.id) ? !String(sh.work_days || '1,2,3,4,5,6').split(',').map(Number).includes(dow) : globalOff.has(dow)
          cells[d] = { shiftId: off ? null : defId, isOff: off, source: 'default' }
        }
      }
      return { userId: u.id, fullName: u.fullName || u.email, role: u.role?.name || 'Staff', defaultShiftId: defId, weekly: wk, cells }
    })
    return NextResponse.json({
      dates,
      shifts: shifts.map((s) => ({ id: s.id, name: s.name, startTime: s.start_time, endTime: s.end_time })),
      rows,
    })
  } catch (err) {
    console.error('[roster GET]', err)
    return NextResponse.json({ error: 'Failed to load roster' }, { status: 500 })
  }
}

/**
 * PUT /hr/roster (Super Admin / HR; Managers for their team)
 * body: { roster?: [{userId, date, shiftId|null, isOff}], weekly?: [{userId, dow, shiftId|null, isOff}],
 *         clear?: [{userId, date}], defaultShift?: [{userId, shiftId}] }
 */
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const roles = roleOf(context)
  if (!roles.hrAdmin && !roles.manager) return NextResponse.json({ error: 'Not allowed to plan shifts' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const b = await req.json()
    const roster: any[] = Array.isArray(b.roster) ? b.roster : []
    const weekly: any[] = Array.isArray(b.weekly) ? b.weekly : []
    const clear: any[] = Array.isArray(b.clear) ? b.clear : []
    const defaults: any[] = Array.isArray(b.defaultShift) ? b.defaultShift : []
    const all = [...roster, ...weekly, ...clear, ...defaults]
    if (!all.length) return NextResponse.json({ error: 'Nothing to save' }, { status: 400 })
    if (all.length > 2000) return NextResponse.json({ error: 'Too many changes at once' }, { status: 400 })

    const userIds = Array.from(new Set(all.map((e) => String(e.userId))))
    if (userIds.some((u) => !UUID.test(u))) return NextResponse.json({ error: 'Invalid userId' }, { status: 400 })
    if (!roles.hrAdmin) {
      const team = await prisma.user.findMany({ where: { managerId: context.userId, id: { in: userIds } }, select: { id: true } })
      if (team.length !== userIds.length) return NextResponse.json({ error: 'You can only plan shifts for your team' }, { status: 403 })
    }
    for (const e of [...roster, ...clear]) {
      if (!isValidYmd(String(e.date))) return NextResponse.json({ error: `Invalid date ${e.date}` }, { status: 400 })
      if (await isMonthLocked(String(e.date).slice(0, 7))) return NextResponse.json({ error: `Payroll for ${String(e.date).slice(0, 7)} is locked` }, { status: 409 })
    }
    const shiftOk = (s: any) => s === null || s === undefined || s === '' || UUID.test(String(s))
    if (![...roster, ...weekly, ...defaults].every((e) => shiftOk(e.shiftId))) return NextResponse.json({ error: 'Invalid shiftId' }, { status: 400 })

    await prisma.$transaction(async (tx) => {
      for (const e of roster) {
        await tx.$executeRawUnsafe(
          `INSERT INTO hr_roster (user_id, roster_date, shift_id, is_off) VALUES ($1, $2, $3::uuid, $4)
           ON CONFLICT (user_id, roster_date) DO UPDATE SET shift_id = $3::uuid, is_off = $4, updated_at = NOW()`,
          String(e.userId), String(e.date), e.isOff ? null : e.shiftId || null, !!e.isOff
        )
      }
      for (const e of clear) {
        await tx.$executeRawUnsafe(`DELETE FROM hr_roster WHERE user_id = $1 AND roster_date = $2`, String(e.userId), String(e.date))
      }
      for (const e of weekly) {
        const dow = Number(e.dow)
        if (!(dow >= 0 && dow <= 6)) continue
        // "Default" (no shift, not off) removes the weekly override
        if (!e.isOff && !e.shiftId) {
          await tx.$executeRawUnsafe(`DELETE FROM hr_shift_weekly WHERE user_id = $1 AND dow = $2`, String(e.userId), dow)
          continue
        }
        await tx.$executeRawUnsafe(
          `INSERT INTO hr_shift_weekly (user_id, dow, shift_id, is_off) VALUES ($1, $2, $3::uuid, $4)
           ON CONFLICT (user_id, dow) DO UPDATE SET shift_id = $3::uuid, is_off = $4, updated_at = NOW()`,
          String(e.userId), dow, e.isOff ? null : e.shiftId || null, !!e.isOff
        )
      }
      for (const e of defaults) {
        if (!e.shiftId) continue
        await tx.$executeRawUnsafe(
          `INSERT INTO hr_employee_shifts (user_id, shift_id, updated_at) VALUES ($1::uuid, $2::uuid, NOW())
           ON CONFLICT (user_id) DO UPDATE SET shift_id = $2::uuid, updated_at = NOW()`,
          String(e.userId), String(e.shiftId)
        )
      }
    })
    return NextResponse.json({ success: true, saved: all.length })
  } catch (err) {
    console.error('[roster PUT]', err)
    return NextResponse.json({ error: 'Failed to save roster' }, { status: 500 })
  }
}
