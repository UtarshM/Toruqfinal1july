import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { ensureHrSwipesTable, getTodayIstDate } from '@/lib/hr-swipes'
import { ensureAttendanceTables } from '@/lib/hr-attendance'

export const dynamic = 'force-dynamic'

/**
 * GET /api/v1/hr/auto-punch-out — run by Vercel Cron every evening (see vercel.json "crons").
 * For employees with auto punch-out ON who are still punched in today, adds a punch_out at
 * their shift end time (or now, if earlier), marked source = 'auto' for HR to review.
 * Protected by CRON_SECRET (Vercel sends `Authorization: Bearer <CRON_SECRET>`).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    await Promise.all([ensureHrSwipesTable(), ensureAttendanceTables()])
    const today = getTodayIstDate()
    // Last swipe today per auto-punch-out employee, with their shift end time
    const open: any[] = await prisma.$queryRawUnsafe<any[]>(
      `WITH last AS (
         SELECT DISTINCT ON (s.user_id) s.user_id::text AS user_id, s.user_name, s.swipe_type
           FROM hr_swipes s WHERE s.date_ist = $1
          ORDER BY s.user_id, s.swipe_time DESC
       )
       SELECT l.user_id, l.user_name, COALESCE(t.end_time, d.end_time, '18:00') AS end_time
         FROM last l
         JOIN hr_attendance_permissions p ON p.user_id = l.user_id AND p.auto_punch_out = TRUE
         LEFT JOIN hr_employee_shifts es ON es.user_id::text = l.user_id
         LEFT JOIN hr_shift_templates t ON t.id = es.shift_id
         LEFT JOIN LATERAL (SELECT end_time FROM hr_shift_templates WHERE is_default LIMIT 1) d ON TRUE
        WHERE l.swipe_type <> 'punch_out'`,
      today
    ).catch(() => [] as any[])

    let count = 0
    for (const o of open) {
      const end = /^\d{2}:\d{2}$/.test(String(o.end_time)) ? String(o.end_time) : '18:00'
      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_swipes (user_id, user_name, swipe_date, date_ist, swipe_type, swipe_time, note, source)
         VALUES ($1, $2, $3, $3, 'punch_out', LEAST(NOW(), ($3 || ' ' || $4 || ':00+05:30')::timestamptz), 'Auto punch-out (forgot to punch out)', 'auto')`,
        o.user_id, o.user_name, today, end
      )
      count++
    }
    return NextResponse.json({ success: true, date: today, autoPunchedOut: count })
  } catch (err) {
    console.error('[auto-punch-out]', err)
    return NextResponse.json({ error: 'Auto punch-out failed' }, { status: 500 })
  }
}
