import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { computePayroll, ensurePayrollTables, isMonthLocked, istMonth } from '@/lib/hr-payroll'
import { isValidYm, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

function canSeeAll(ctx: { role?: string | null; permissions?: string[] }) {
  const r = roleOf(ctx)
  return r.hrAdmin || r.manager || (ctx.permissions || []).includes('salaries.view')
}

// GET /hr/payroll?month=YYYY-MM — everyone's payroll (HR / Manager / Accountant / Super Admin) or my own row
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const monthStr = new URL(req.url).searchParams.get('month') || istMonth()
    if (!isValidYm(monthStr)) return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    const all = canSeeAll(context)
    const result = await computePayroll(monthStr, all ? {} : { onlyUserId: context.userId })
    return NextResponse.json({ success: true, canManage: all, ...result })
  } catch (err: any) {
    console.error('Payroll GET error:', err)
    return NextResponse.json({ error: 'Failed to load payroll', details: err.message }, { status: 500 })
  }
}

/**
 * POST /hr/payroll — finalise a month (Super Admin / HR / Accountant)
 * body: { month: 'YYYY-MM', userIds?: string[] }  (default: everyone)
 * Figures are always recalculated on the server (client numbers are ignored), stored in `salaries`
 * with a JSON snapshot for payslips, and the month is locked.
 */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const r = roleOf(context)
  if (!r.hrAdmin && !r.manager && !context.permissions.includes('salaries.view')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const body = await req.json()
    const monthStr = String(body.month || istMonth())
    if (!isValidYm(monthStr)) return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    if (await isMonthLocked(monthStr)) {
      return NextResponse.json({ error: `Payroll for ${monthStr} is already finalised and locked.` }, { status: 409 })
    }
    const [year, month] = monthStr.split('-').map(Number)
    const wanted: string[] | null = Array.isArray(body.userIds) && body.userIds.length ? body.userIds.map(String) : null
    // also accept the legacy `items: [{userId}]` shape from older screens
    const legacy: string[] | null = Array.isArray(body.items) && body.items.length ? body.items.map((i: any) => String(i.userId)) : null
    const filter = wanted || legacy

    const { rows } = await computePayroll(monthStr)
    const target = filter ? rows.filter((row) => filter.includes(row.userId)) : rows
    if (!target.length) return NextResponse.json({ error: 'No employees to finalise' }, { status: 400 })

    for (const row of target) {
      const snapshot = JSON.stringify({ ...row, finalizedAt: new Date().toISOString(), finalizedBy: context.userId })
      await prisma.salary.upsert({
        where: { userId_month_year: { userId: row.userId, month, year } },
        update: { baseAmount: row.baseSalary, deductions: row.deductions, netAmount: row.netAmount, status: 'Finalized', notes: snapshot },
        create: { userId: row.userId, month, year, baseAmount: row.baseSalary, deductions: row.deductions, netAmount: row.netAmount, status: 'Finalized', notes: snapshot },
      })
    }
    // Lock the month only when everyone is finalised
    if (!filter || target.length === rows.length) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_payroll_locks (month, locked_by) VALUES ($1, $2) ON CONFLICT (month) DO NOTHING`,
        monthStr, context.userId
      )
    }
    return NextResponse.json({ success: true, count: target.length, locked: !filter || target.length === rows.length })
  } catch (err: any) {
    console.error('Payroll POST error:', err)
    return NextResponse.json({ error: 'Failed to finalise payroll', details: err.message }, { status: 500 })
  }
}
