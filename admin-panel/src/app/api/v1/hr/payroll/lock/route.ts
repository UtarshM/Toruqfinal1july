import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables } from '@/lib/hr-payroll'
import { isValidYm, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/payroll/lock — locked months
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await ensurePayrollTables()
  const items = await prisma.$queryRawUnsafe<any[]>(`SELECT month, locked_by AS "lockedBy", locked_at AS "lockedAt" FROM hr_payroll_locks ORDER BY month DESC`)
  return NextResponse.json({ items })
}

// DELETE /hr/payroll/lock?month=YYYY-MM — unlock a finalised month (Super Admin only).
// Finalised salary rows are set back to Draft so the month is recalculated.
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).superAdmin) return NextResponse.json({ error: 'Only Super Admin can unlock payroll' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const month = new URL(req.url).searchParams.get('month') || ''
    if (!isValidYm(month)) return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    const [y, m] = month.split('-').map(Number)
    await prisma.$executeRawUnsafe(`DELETE FROM hr_payroll_locks WHERE month = $1`, month)
    await prisma.salary.updateMany({ where: { year: y, month: m, status: 'Finalized' }, data: { status: 'Draft' } })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[payroll unlock]', err)
    return NextResponse.json({ error: 'Failed to unlock' }, { status: 500 })
  }
}
