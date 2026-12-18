import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureAttendanceTables } from '@/lib/hr-attendance'
import { roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/branches — office locations (any logged-in user; used by the app to show distance)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureAttendanceTables()
    const items = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text, name, lat, lng, radius_m AS "radiusM" FROM hr_branches ORDER BY name`
    )
    return NextResponse.json({ items })
  } catch (err) {
    console.error('[branches GET]', err)
    return NextResponse.json({ error: 'Failed to load branches' }, { status: 500 })
  }
}

// POST /hr/branches — create / update { id?, name, lat, lng, radiusM } (Super Admin / HR)
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage branches' }, { status: 403 })
  try {
    await ensureAttendanceTables()
    const b = await req.json()
    const name = String(b.name || '').trim()
    const lat = Number(b.lat)
    const lng = Number(b.lng)
    const radius = Math.round(Number(b.radiusM ?? 150))
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ error: 'Valid latitude and longitude are required' }, { status: 400 })
    }
    if (!Number.isFinite(radius) || radius < 20 || radius > 5000) return NextResponse.json({ error: 'Radius must be 20–5000 m' }, { status: 400 })
    if (b.id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id))) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
      await prisma.$executeRawUnsafe(
        `UPDATE hr_branches SET name = $2, lat = $3, lng = $4, radius_m = $5 WHERE id = $1::uuid`,
        String(b.id), name, lat, lng, radius
      )
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_branches (name, lat, lng, radius_m) VALUES ($1, $2, $3, $4)`,
        name, lat, lng, radius
      )
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[branches POST]', err)
    return NextResponse.json({ error: 'Failed to save branch' }, { status: 500 })
  }
}

// DELETE /hr/branches?id=... (Super Admin / HR) — employees on it lose their geofence branch
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage branches' }, { status: 403 })
  try {
    await ensureAttendanceTables()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    await prisma.$executeRawUnsafe(`UPDATE hr_attendance_permissions SET branch_id = NULL, geofence = FALSE WHERE branch_id = $1::uuid`, id)
    await prisma.$executeRawUnsafe(`DELETE FROM hr_branches WHERE id = $1::uuid`, id)
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[branches DELETE]', err)
    return NextResponse.json({ error: 'Failed to delete branch' }, { status: 500 })
  }
}
