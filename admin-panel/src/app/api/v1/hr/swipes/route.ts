import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { ensureHrSwipesTable, getMissingPunchOutDates, getTodayIstDate, isHrManagerOrSuperAdmin, nextSwipeError } from '@/lib/hr-swipes'
import { distanceMeters, getAttendancePermission, savePunchPhoto } from '@/lib/hr-attendance'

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
               note, swipe_time AS "createdAt",
               (photo_path IS NOT NULL) AS "hasPhoto", distance_m AS "distance", source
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
             note, swipe_time AS "createdAt",
               (photo_path IS NOT NULL) AS "hasPhoto", distance_m AS "distance", source
      FROM "hr_swipes"
      WHERE user_id::text = $1 AND date_ist = $2
      ORDER BY swipe_time DESC
      `,
      context.userId,
      date
    )
    // A reminder only: never let it break the punch screen
    const missingPunchOut = await getMissingPunchOutDates(context.userId).catch((e) => {
      console.error('[HR Swipes GET] missing punch-out check:', e)
      return [] as string[]
    })
    return NextResponse.json({ items: rows, date, missingPunchOut })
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

    // ── Attendance permission: mobile punch, geofence, photo ──
    const perm = await getAttendancePermission(context.userId)
    if (!perm.mobile_punch) {
      return NextResponse.json({ error: 'Mobile punching is turned off for your account. Please use the office device.' }, { status: 403 })
    }
    const lat = body.lat !== undefined ? Number(body.lat) : NaN
    const lng = body.lng !== undefined ? Number(body.lng) : NaN
    const accuracy = Number(body.accuracy) || 0
    const hasLocation = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    let distance: number | null = null
    // Geofence applies to office punches; outdoor duty / personal work are taken outside on purpose
    const geofenced = perm.geofence && perm.branch && ['punch_in', 'punch_out', 'lunch_in', 'lunch_out'].includes(swipeType)
    if (geofenced) {
      if (!hasLocation) {
        return NextResponse.json({ error: 'Turn on location to punch. Your account can only punch at the office.', code: 'LOCATION_REQUIRED' }, { status: 400 })
      }
      distance = Math.round(distanceMeters(lat, lng, perm.branch!.lat, perm.branch!.lng))
      // allow for GPS accuracy, capped so a bad fix can't open the fence
      const allowed = perm.branch!.radius_m + Math.min(accuracy, 100)
      if (distance > allowed) {
        return NextResponse.json(
          { error: `You are ${distance} m from ${perm.branch!.name}. Punching is allowed within ${perm.branch!.radius_m} m.`, code: 'OUTSIDE_GEOFENCE', distance },
          { status: 403 }
        )
      }
    } else if (hasLocation && perm.branch) {
      distance = Math.round(distanceMeters(lat, lng, perm.branch.lat, perm.branch.lng))
    }
    let photoPath: string | null = null
    if (typeof body.photo === 'string' && body.photo.length > 0) {
      photoPath = await savePunchPhoto(context.userId, body.photo)
    } else if (perm.photo_required && (swipeType === 'punch_in' || swipeType === 'punch_out')) {
      return NextResponse.json({ error: 'A photo is required to punch in / out.', code: 'PHOTO_REQUIRED' }, { status: 400 })
    }

    const inserted: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO "hr_swipes" (user_id, user_name, swipe_date, date_ist, swipe_type, swipe_time, note, lat, lng, distance_m, photo_path, source)
      VALUES ($1, $2, $3, $3, $4, NOW(), $5, $6, $7, $8, $9, 'mobile')
      RETURNING id::text, user_id::text AS "userId", user_name AS "userName",
                date_ist AS "swipeDate", swipe_type AS "swipeType",
                note, swipe_time AS "createdAt", distance_m AS "distance"
      `,
      context.userId,
      userName,
      swipeDate,
      swipeType,
      note,
      hasLocation ? lat : null,
      hasLocation ? lng : null,
      distance,
      photoPath
    )

    return NextResponse.json({ success: true, item: inserted?.[0] })
  } catch (err: any) {
    console.error('[HR Swipes POST] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}
