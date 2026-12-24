import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { canAddHisab, canViewOrEditDailyAccounts } from '../shared'

/**
 * GET /api/v1/finance/daily-accounts/staff
 * Staff Name suggestions for the Hisab form: ALL active users (not limited to a
 * manager's own team). For everyone who can see Hisab or add to it.
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewOrEditDailyAccounts(context) && !canAddHisab(context)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const users = await prisma.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    })
    return NextResponse.json({
      items: users.filter((u) => u.fullName?.trim()).map((u) => ({ id: u.id, name: u.fullName.trim() })),
    })
  } catch (err) {
    console.error('[DailyAccounts Staff] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 })
  }
}
