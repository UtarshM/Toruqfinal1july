import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { computeLeaveBalances, ensureHrFeatureTables, getLeaveTypes, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const currentYearIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).getUTCFullYear()

// GET /hr/leave-balance?year=2026            -> my balance
// GET /hr/leave-balance?year=2026&all=1      -> every active employee (Super Admin / HR / Manager)
// GET /hr/leave-balance?userId=...           -> one employee (HR roles, or self)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const { searchParams } = new URL(req.url)
    const year = Number(searchParams.get('year')) || currentYearIST()
    const roles = roleOf(context)
    const canViewOthers = roles.hrAdmin || roles.manager
    const all = searchParams.get('all') === '1'
    const requested = searchParams.get('userId')

    let users: { id: string; fullName: string | null }[]
    if (all && canViewOthers) {
      users = await prisma.user.findMany({
        where: { isActive: true, deletedAt: null, ...(roles.manager && !roles.hrAdmin ? { managerId: context.userId } : {}) },
        select: { id: true, fullName: true },
        orderBy: { fullName: 'asc' },
      })
    } else {
      const uid = requested && canViewOthers ? requested : context.userId
      const u = await prisma.user.findUnique({ where: { id: uid }, select: { id: true, fullName: true } })
      users = u ? [u] : []
    }

    const balances = await computeLeaveBalances(users.map((u) => u.id), year)
    return NextResponse.json({
      year,
      types: await getLeaveTypes(),
      items: users.map((u) => ({ userId: u.id, fullName: u.fullName, balances: balances.get(u.id) || [] })),
    })
  } catch (err: any) {
    console.error('[leave-balance GET]', err)
    return NextResponse.json({ error: 'Failed to load leave balance' }, { status: 500 })
  }
}

// PUT /hr/leave-balance — set a custom yearly quota for one employee (Super Admin / HR)
// body: { userId, code, year, quota }
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can change leave quotas' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const body = await req.json()
    const userId = String(body.userId || '')
    const code = String(body.code || '').toUpperCase()
    const year = Number(body.year) || currentYearIST()
    const quota = Number(body.quota)
    if (!userId || !code) return NextResponse.json({ error: 'userId and code are required' }, { status: 400 })
    if (!Number.isFinite(quota) || quota < 0 || quota > 365) return NextResponse.json({ error: 'quota must be 0–365' }, { status: 400 })
    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_leave_quotas (user_id, leave_code, year, quota) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, leave_code, year) DO UPDATE SET quota = $4, updated_at = NOW()`,
      userId,
      code,
      year,
      quota
    )
    const balances = await computeLeaveBalances([userId], year)
    return NextResponse.json({ success: true, balances: balances.get(userId) || [] })
  } catch (err: any) {
    console.error('[leave-balance PUT]', err)
    return NextResponse.json({ error: 'Failed to update quota' }, { status: 500 })
  }
}
