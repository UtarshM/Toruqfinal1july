import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { formatDateDMY } from '@/lib/date-format'
import { validateAuth } from '@/lib/auth-guard'
import { notify, notifyRole } from '@/lib/notify'
import { ensureAttendanceTables } from '@/lib/hr-attendance'
import { getTodayIstDate } from '@/lib/hr-swipes'
import { isValidTime, isValidYmd } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const TYPES = ['punch_in', 'punch_out', 'lunch_out', 'lunch_in']

// GET /hr/corrections — my missed-punch requests
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureAttendanceTables()
    const items = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text, request_date AS "date", swipe_type AS "swipeType", swipe_time AS "time", reason, status, remarks, created_at AS "createdAt"
         FROM hr_attendance_corrections WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
      context.userId
    )
    return NextResponse.json({ items })
  } catch (err) {
    console.error('[corrections GET]', err)
    return NextResponse.json({ error: 'Failed to load requests' }, { status: 500 })
  }
}

// POST /hr/corrections — { date: 'YYYY-MM-DD', swipeType, time: 'HH:MM', reason }
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureAttendanceTables()
    const b = await req.json()
    const date = String(b.date || '')
    const swipeType = String(b.swipeType || '')
    const time = String(b.time || '')
    const reason = String(b.reason || '').trim()
    if (!isValidYmd(date) || date > getTodayIstDate()) return NextResponse.json({ error: 'Pick a valid past date.' }, { status: 400 })
    if (!TYPES.includes(swipeType)) return NextResponse.json({ error: 'Pick what you missed (punch in / out / lunch).' }, { status: 400 })
    if (!isValidTime(time)) return NextResponse.json({ error: 'Enter the time as HH:MM.' }, { status: 400 })
    if (!reason) return NextResponse.json({ error: 'Please give a reason.' }, { status: 400 })
    const dup: any[] = await prisma.$queryRawUnsafe(
      `SELECT 1 FROM hr_attendance_corrections WHERE user_id = $1 AND request_date = $2 AND swipe_type = $3 AND status IN ('pending','l1_approved') LIMIT 1`,
      context.userId, date, swipeType
    )
    if (dup.length) return NextResponse.json({ error: 'You already asked for this correction.' }, { status: 400 })

    const u = await prisma.user.findUnique({ where: { id: context.userId }, select: { fullName: true, managerId: true } })
    const userName = u?.fullName || context.email
    const ins: any[] = await prisma.$queryRawUnsafe(
      `INSERT INTO hr_attendance_corrections (user_id, user_name, request_date, swipe_type, swipe_time, reason)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id::text`,
      context.userId, userName, date, swipeType, time, reason
    )
    const payload = {
      title: `🕒 Missed punch: ${userName}`,
      body: `${userName} asks to add ${swipeType.replace('_', ' ')} at ${time} on ${formatDateDMY(date)}. Reason: ${reason}`,
      type: 'action' as const,
      entityType: 'hr_correction',
      entityId: ins[0]?.id,
    }
    await Promise.race([
      Promise.allSettled([
        u?.managerId ? notify({ ...payload, userId: u.managerId }) : Promise.resolve(),
        notifyRole('HR Manager', payload),
      ]),
      new Promise((r) => setTimeout(r, 1200)),
    ])
    return NextResponse.json({ success: true, id: ins[0]?.id })
  } catch (err) {
    console.error('[corrections POST]', err)
    return NextResponse.json({ error: 'Failed to submit request' }, { status: 500 })
  }
}
