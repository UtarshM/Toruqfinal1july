import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { roleOf, isValidYm } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

/**
 * GET /hr/payslip                 -> list of my finalised months [{month, netAmount}]
 * GET /hr/payslip?month=YYYY-MM   -> my payslip (only once payroll is finalised)
 * HR / Super Admin / Accountant may pass &userId=...
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const sp = new URL(req.url).searchParams
    const r = roleOf(context)
    const requested = sp.get('userId')
    const userId = requested && (r.hrAdmin || r.manager || context.permissions.includes('salaries.view')) ? requested : context.userId
    const month = sp.get('month')

    if (!month) {
      const list = await prisma.salary.findMany({
        where: { userId, status: 'Finalized' },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
        select: { month: true, year: true, netAmount: true },
        take: 36,
      })
      return NextResponse.json({
        items: list.map((s) => ({ month: `${s.year}-${String(s.month).padStart(2, '0')}`, netAmount: s.netAmount })),
      })
    }
    if (!isValidYm(month)) return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    const [y, m] = month.split('-').map(Number)
    const [sal, user] = await Promise.all([
      prisma.salary.findUnique({ where: { userId_month_year: { userId, month: m, year: y } } }),
      prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true, joiningDate: true, role: { select: { name: true } } } }),
    ])
    if (!sal || sal.status !== 'Finalized') {
      return NextResponse.json({ error: 'Payslip is available once payroll for this month is finalised.' }, { status: 404 })
    }
    let snap: any = {}
    try { snap = sal.notes ? JSON.parse(sal.notes) : {} } catch { snap = {} }
    const e = snap.earnings || {}
    const earnings = [
      { label: 'Basic', amount: e.basic || 0 },
      { label: 'HRA', amount: e.hra || 0 },
      { label: 'Conveyance', amount: e.conveyance || 0 },
      { label: 'Special allowance', amount: e.special || 0 },
      { label: 'Other allowance', amount: e.otherAllowance || 0 },
      ...(snap.arrearsPaid ? [{ label: 'Arrears paid', amount: snap.arrearsPaid }] : []),
    ].filter((x) => x.amount > 0)
    if (!earnings.length) earnings.push({ label: 'Salary', amount: sal.baseAmount })
    const deductions = [
      { label: 'Absent / half days / unpaid leave', amount: snap.attendanceDeduction || 0 },
      { label: 'Advance / loan EMI', amount: snap.advanceDeduction || 0 },
      { label: snap.fixedDeductionLabel || 'Fixed deduction', amount: snap.fixedDeduction || 0 },
      { label: 'Salary held (arrears)', amount: snap.arrearsHeld || 0 },
    ].filter((x) => x.amount > 0)
    if (!snap.attendanceDeduction && sal.deductions > 0 && !deductions.length) deductions.push({ label: 'Deductions', amount: sal.deductions })

    return NextResponse.json({
      month,
      employee: { name: user?.fullName || user?.email, role: user?.role?.name || 'Staff', joiningDate: user?.joiningDate || null },
      company: 'Torque Auto Advisor',
      attendance: {
        daysInMonth: new Date(Date.UTC(y, m, 0)).getUTCDate(),
        payableDays: snap.payableDays ?? null,
        fullDays: snap.fullDays ?? null,
        halfDays: snap.halfDays ?? null,
        absentDays: snap.absentDays ?? null,
        notJoinedDays: snap.notJoinedDays ? snap.notJoinedDays : null,
        leaves: snap.leaves ?? null,
        unpaidLeaves: snap.unpaidLeaves ?? null,
        weekOffs: snap.weekOffs ?? null,
        holidays: snap.holidays ?? null,
        overtime: snap.overtimeHours ?? null,
      },
      earnings,
      deductions,
      grossEarnings: earnings.reduce((s, x) => s + x.amount, 0),
      totalDeductions: sal.deductions,
      netPay: sal.netAmount,
      finalizedAt: snap.finalizedAt || sal.updatedAt,
    })
  } catch (err) {
    console.error('[payslip GET]', err)
    return NextResponse.json({ error: 'Failed to load payslip' }, { status: 500 })
  }
}
