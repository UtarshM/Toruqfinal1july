import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { signedPhotoUrl } from '@/lib/hr-attendance'
import { ensureHrSwipesTable, isHrManagerOrSuperAdmin } from '@/lib/hr-swipes'

export const dynamic = 'force-dynamic'

// GET /hr/swipes/photo?id=<swipeId> -> { url } short-lived signed URL (own photo, or HR / Manager / Super Admin)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrSwipesTable()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    const rows: any[] = await prisma.$queryRawUnsafe(`SELECT user_id::text AS user_id, photo_path FROM hr_swipes WHERE id = $1::uuid`, id)
    const row = rows[0]
    if (!row?.photo_path) return NextResponse.json({ error: 'No photo for this punch' }, { status: 404 })
    if (row.user_id !== context.userId && !isHrManagerOrSuperAdmin(context)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    return NextResponse.json({ url: await signedPhotoUrl(row.photo_path) })
  } catch (err) {
    console.error('[swipe photo GET]', err)
    return NextResponse.json({ error: 'Failed to load photo' }, { status: 500 })
  }
}
