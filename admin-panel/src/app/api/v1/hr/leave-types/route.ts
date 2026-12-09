import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensureHrFeatureTables, getLeaveTypes, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/leave-types — everyone (used by the apply-leave form)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ items: await getLeaveTypes() })
  } catch (err: any) {
    console.error('[leave-types GET]', err)
    return NextResponse.json({ error: 'Failed to load leave types' }, { status: 500 })
  }
}

// POST /hr/leave-types — create/update a type (Super Admin / HR)
// body: { code, name, annualQuota, isPaid, isActive }
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage leave types' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const body = await req.json()
    const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
    const name = String(body.name || '').trim()
    const quota = Number(body.annualQuota ?? 0)
    if (!code || !name) return NextResponse.json({ error: 'code and name are required' }, { status: 400 })
    if (!Number.isFinite(quota) || quota < 0 || quota > 365) return NextResponse.json({ error: 'annualQuota must be 0–365' }, { status: 400 })
    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_leave_types (code, name, annual_quota, is_paid, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, 99)
       ON CONFLICT (code) DO UPDATE SET name = $2, annual_quota = $3, is_paid = $4, is_active = $5`,
      code,
      name,
      quota,
      body.isPaid !== false,
      body.isActive !== false
    )
    return NextResponse.json({ success: true, items: await getLeaveTypes() })
  } catch (err: any) {
    console.error('[leave-types POST]', err)
    return NextResponse.json({ error: 'Failed to save leave type' }, { status: 500 })
  }
}
