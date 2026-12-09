import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { ensureHrSwipesTable, getTodayIstDate, isHrManagerOrSuperAdmin, nextSwipeError } from '@/lib/hr-swipes'

const VALID_SWIPE_TYPES = [
  'punch_in',
  'punch_out',
  'lunch_in',
  'lunch_out',
  'outdoor_duty',
  'personal_work',
] as const

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureHrSwipesTable()
    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date') || getTodayIstDate()
    const all = searchParams.get('all') === '1'
    const canViewAll = isHrManagerOrSuperAdmin(context)

    if (all && canViewAll) {
      const rows: any[] = await prisma.$queryRawUnsafe(
        `
        SELECT id::text, user_id::text AS "userId", user_name AS "userName",
               date_ist AS "swipeDate", swipe_type AS "swipeType",
               note, swipe_time AS "createdAt"
        FROM "hr_swipes"
        WHERE date_ist = $1
        ORDER BY swipe_time DESC
        LIMIT 300
        `,
        date
      )
      return NextResponse.json({ items: rows, date })
    }

    // Default: return current user's swipes for the date
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT id::text, user_id::text AS "userId", user_name AS "userName",
             date_ist AS "swipeDate", swipe_type AS "swipeType",
             note, swipe_time AS "createdAt"
      FROM "hr_swipes"
      WHERE user_id::text = $1 AND date_ist = $2
      ORDER BY swipe_time DESC
      `,
      context.userId,
      date
    )
    return NextResponse.json({ items: rows, date })
  } catch (err: any) {
    console.error('[HR Swipes GET] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureHrSwipesTable()
    const body = await req.json()
    const swipeType = String(body.swipeType || '').trim()
    const note = String(body.note || '').trim()
    const swipeDate = getTodayIstDate()

    if (!VALID_SWIPE_TYPES.includes(swipeType as any)) {
      return NextResponse.json({ error: 'Invalid swipe type.' }, { status: 400 })
    }
    if ((swipeType === 'outdoor_duty' || swipeType === 'personal_work') && !note) {
      return NextResponse.json(
        { error: 'Please enter a short reason/destination for Out Door Duty or Personal Work.' },
        { status: 400 }
      )
    }

    // Enforce a sensible punch order (no double punch-in, no punch-out before punch-in, etc.)
    const [prev, userRecord]: [any[], { fullName: string | null } | null] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(
        `SELECT swipe_type FROM "hr_swipes" WHERE user_id::text = $1 AND date_ist = $2 ORDER BY swipe_time ASC`,
        context.userId,
        swipeDate
      ),
      prisma.user.findUnique({ where: { id: context.userId }, select: { fullName: true } }).catch(() => null),
    ])
    const orderError = nextSwipeError(prev.map((r) => String(r.swipe_type)), swipeType)
    if (orderError) {
      return NextResponse.json({ error: orderError }, { status: 400 })
    }

    const userName = userRecord?.fullName || context.email || 'Staff'

    const inserted: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO "hr_swipes" (user_id, user_name, swipe_date, date_ist, swipe_type, swipe_time, note)
      VALUES ($1, $2, $3, $3, $4, NOW(), $5)
      RETURNING id::text, user_id::text AS "userId", user_name AS "userName",
                date_ist AS "swipeDate", swipe_type AS "swipeType",
                note, swipe_time AS "createdAt"
      `,
      context.userId,
      userName,
      swipeDate,
      swipeType,
      note
    )

    return NextResponse.json({ success: true, item: inserted?.[0] })
  } catch (err: any) {
    console.error('[HR Swipes POST] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}
