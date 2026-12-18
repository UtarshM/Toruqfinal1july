import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureAttendanceTables, getAttendancePermission } from '@/lib/hr-attendance'
import { roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/attendance-permissions?me=1  -> my permission + branch (used by the app before punching)
// GET /hr/attendance-permissions       -> every active employee (Super Admin / HR)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureAttendanceTables()
    const sp = new URL(req.url).searchParams
    if (sp.get('me') === '1' || !roleOf(context).hrAdmin) {
      return NextResponse.json({ item: await getAttendancePermission(context.userId) })
    }
    const [users, perms] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true, deletedAt: null },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
        orderBy: { fullName: 'asc' },
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT p.*, p.branch_id::text AS branch_id, b.name AS branch_name
           FROM hr_attendance_permissions p LEFT JOIN hr_branches b ON b.id = p.branch_id`
      ),
    ])
    const map = new Map(perms.map((p) => [String(p.user_id), p]))
    const items = users.map((u) => {
      const p = map.get(u.id)
      return {
        userId: u.id,
        fullName: u.fullName || u.email,
        role: u.role?.name || 'Staff',
        mobilePunch: p ? p.mobile_punch : true,
        geofence: p ? p.geofence : false,
        photoRequired: p ? p.photo_required : false,
        autoPunchOut: p ? p.auto_punch_out : false,
        branchId: p?.branch_id || null,
        branchName: p?.branch_name || null,
      }
    })
    return NextResponse.json({ items })
  } catch (err) {
    console.error('[attendance-permissions GET]', err)
    return NextResponse.json({ error: 'Failed to load permissions' }, { status: 500 })
  }
}

// PUT /hr/attendance-permissions — bulk update (Super Admin / HR)
// body: { userIds: string[], mobilePunch?, geofence?, photoRequired?, autoPunchOut?, branchId? }
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can change attendance permissions' }, { status: 403 })
  try {
    await ensureAttendanceTables()
    const b = await req.json()
    const userIds: string[] = Array.isArray(b.userIds) ? b.userIds.map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)) : []
    if (!userIds.length) return NextResponse.json({ error: 'userIds is required' }, { status: 400 })
    if (b.branchId !== undefined && b.branchId !== null && !/^[0-9a-f-]{36}$/i.test(String(b.branchId))) {
      return NextResponse.json({ error: 'Invalid branchId' }, { status: 400 })
    }
    if (b.geofence === true && !b.branchId) {
      // geofence needs a branch: either given now or already set
      const missing: any[] = await prisma.$queryRawUnsafe(
        `SELECT u FROM unnest($1::text[]) AS u
          WHERE NOT EXISTS (SELECT 1 FROM hr_attendance_permissions p WHERE p.user_id = u AND p.branch_id IS NOT NULL)`,
        userIds
      )
      if (missing.length) return NextResponse.json({ error: 'Pick a branch before turning on geofence.' }, { status: 400 })
    }
    const bool = (v: any) => (v === undefined ? null : !!v)
    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_attendance_permissions (user_id, mobile_punch, geofence, photo_required, auto_punch_out, branch_id)
       SELECT u, COALESCE($2, TRUE), COALESCE($3, FALSE), COALESCE($4, FALSE), COALESCE($5, FALSE), $6::uuid
         FROM unnest($1::text[]) AS u
       ON CONFLICT (user_id) DO UPDATE SET
         mobile_punch   = COALESCE($2, hr_attendance_permissions.mobile_punch),
         geofence       = COALESCE($3, hr_attendance_permissions.geofence),
         photo_required = COALESCE($4, hr_attendance_permissions.photo_required),
         auto_punch_out = COALESCE($5, hr_attendance_permissions.auto_punch_out),
         branch_id      = CASE WHEN $7 THEN $6::uuid ELSE hr_attendance_permissions.branch_id END,
         updated_at = NOW()`,
      userIds,
      bool(b.mobilePunch),
      bool(b.geofence),
      bool(b.photoRequired),
      bool(b.autoPunchOut),
      b.branchId ? String(b.branchId) : null,
      b.branchId !== undefined
    )
    return NextResponse.json({ success: true, count: userIds.length })
  } catch (err) {
    console.error('[attendance-permissions PUT]', err)
    return NextResponse.json({ error: 'Failed to update permissions' }, { status: 500 })
  }
}
