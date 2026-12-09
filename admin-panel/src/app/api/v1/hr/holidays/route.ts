import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureHrFeatureTables, isValidYmd, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/holidays?year=2026 — everyone
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const { searchParams } = new URL(req.url)
    const year = Number(searchParams.get('year')) || new Date().getUTCFullYear()
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text, holiday_date AS "date", name FROM hr_holidays
       WHERE holiday_date >= $1 AND holiday_date <= $2 ORDER BY holiday_date`,
      `${year}-01-01`,
      `${year}-12-31`
    )
    return NextResponse.json({ year, items: rows })
  } catch (err: any) {
    console.error('[holidays GET]', err)
    return NextResponse.json({ error: 'Failed to load holidays' }, { status: 500 })
  }
}

// POST /hr/holidays — { date: 'YYYY-MM-DD', name } (Super Admin / HR)
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage holidays' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const body = await req.json()
    const date = String(body.date || '').trim()
    const name = String(body.name || '').trim()
    if (!isValidYmd(date) || !name) return NextResponse.json({ error: 'Valid date (YYYY-MM-DD) and name are required' }, { status: 400 })
    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_holidays (holiday_date, name) VALUES ($1, $2)
       ON CONFLICT (holiday_date) DO UPDATE SET name = $2`,
      date,
      name
    )
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[holidays POST]', err)
    return NextResponse.json({ error: 'Failed to save holiday' }, { status: 500 })
  }
}

// DELETE /hr/holidays?id=... (Super Admin / HR)
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage holidays' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    await prisma.$executeRawUnsafe(`DELETE FROM hr_holidays WHERE id = $1::uuid`, id)
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[holidays DELETE]', err)
    return NextResponse.json({ error: 'Failed to delete holiday' }, { status: 500 })
  }
}
