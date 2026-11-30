import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'

let tableEnsured = false
async function ensureHrSwipesTable() {
  if (tableEnsured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "hr_swipes" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "user_id" TEXT NOT NULL,
      "user_name" TEXT DEFAULT '',
      "swipe_date" TEXT NOT NULL,
      "swipe_type" TEXT NOT NULL,
      "note" TEXT DEFAULT '',
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "hr_swipes_user_date_idx" ON "hr_swipes"("user_id", "swipe_date")`
  ).catch(() => {})
  tableEnsured = true
}

function isHrManagerOrSuperAdmin(context: { role: string; email?: string | null }) {
  const roleUpper = (context.role || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    (context.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isHr = roleUpper.includes('HR')
  return isSuperAdmin || isManager || isHr
}

function getTodayIstDate(): string {
  const now = new Date()
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().split('T')[0]
}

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
        SELECT id::text, user_id AS "userId", user_name AS "userName",
               swipe_date AS "swipeDate", swipe_type AS "swipeType",
               note, created_at AS "createdAt"
        FROM "hr_swipes"
        WHERE swipe_date = $1
        ORDER BY created_at DESC
        LIMIT 300
        `,
        date
      )
      return NextResponse.json({ items: rows, date })
    }

    // Default: return current user's swipes for the date
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT id::text, user_id AS "userId", user_name AS "userName",
             swipe_date AS "swipeDate", swipe_type AS "swipeType",
             note, created_at AS "createdAt"
      FROM "hr_swipes"
      WHERE user_id = $1 AND swipe_date = $2
      ORDER BY created_at DESC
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

    const userRecord = await prisma.user
      .findUnique({ where: { id: context.userId }, select: { fullName: true } })
      .catch(() => null)
    const userName = userRecord?.fullName || context.email || 'Staff'

    const inserted: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO "hr_swipes" (user_id, user_name, swipe_date, swipe_type, note)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id::text, user_id AS "userId", user_name AS "userName",
                swipe_date AS "swipeDate", swipe_type AS "swipeType",
                note, created_at AS "createdAt"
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
