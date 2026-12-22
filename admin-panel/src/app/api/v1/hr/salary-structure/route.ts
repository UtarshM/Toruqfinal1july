import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables, structureGross } from '@/lib/hr-payroll'
import { roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const n = (v: any) => Number(v) || 0
const mask = (acc: string) => (acc ? `••••${String(acc).slice(-4)}` : '')

function shape(u: { id: string; fullName: string | null; email: string; role?: { name: string } | null }, s: any, full: boolean) {
  return {
    userId: u.id,
    fullName: u.fullName || u.email,
    role: u.role?.name || 'Staff',
    groupId: s?.group_id || null,
    basic: n(s?.basic), hra: n(s?.hra), conveyance: n(s?.conveyance), special: n(s?.special),
    otherAllowance: n(s?.other_allowance),
    fixedDeduction: n(s?.fixed_deduction), fixedDeductionLabel: s?.fixed_deduction_label || '',
    hourlyRate: n(s?.hourly_rate),
    gross: structureGross(s),
    bankAccount: full ? s?.bank_account || '' : mask(s?.bank_account || ''),
    bankIfsc: s?.bank_ifsc || '',
  }
}

// GET /hr/salary-structure          -> everyone (Super Admin / HR / Accountant)
// GET /hr/salary-structure?me=1     -> my own structure
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensurePayrollTables()
    const r = roleOf(context)
    const all = (r.hrAdmin || r.manager || context.permissions.includes('salaries.view')) && new URL(req.url).searchParams.get('me') !== '1'
    const users = await prisma.user.findMany({
      where: { isActive: true, deletedAt: null, ...(all ? {} : { id: context.userId }) },
      select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
      orderBy: { fullName: 'asc' },
    })
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT *, group_id::text AS group_id FROM hr_salary_structures WHERE user_id = ANY($1::text[])`,
      users.map((u) => u.id)
    )
    const map = new Map(rows.map((x) => [String(x.user_id), x]))
    return NextResponse.json({ items: users.map((u) => shape(u, map.get(u.id), r.hrAdmin || u.id === context.userId)) })
  } catch (err) {
    console.error('[salary-structure GET]', err)
    return NextResponse.json({ error: 'Failed to load salary structures' }, { status: 500 })
  }
}

// PUT /hr/salary-structure — { userId, groupId?, basic, hra, conveyance, special, otherAllowance, fixedDeduction,
//                              fixedDeductionLabel, hourlyRate, bankAccount?, bankIfsc? } (Super Admin / HR)
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can change salaries' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const b = await req.json()
    const userId = String(b.userId || '')
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ error: 'Valid userId is required' }, { status: 400 })
    if (b.groupId && !/^[0-9a-f-]{36}$/i.test(String(b.groupId))) return NextResponse.json({ error: 'Invalid groupId' }, { status: 400 })
    const vals = ['basic', 'hra', 'conveyance', 'special', 'otherAllowance', 'fixedDeduction', 'hourlyRate'].map((k) => n(b[k]))
    if (vals.some((v) => v < 0 || v > 10000000)) return NextResponse.json({ error: 'Amounts must be between 0 and 1,00,00,000' }, { status: 400 })
    const ifsc = String(b.bankIfsc || '').trim().toUpperCase()
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return NextResponse.json({ error: 'IFSC looks wrong (e.g. HDFC0001234)' }, { status: 400 })
    const acc = typeof b.bankAccount === 'string' && !b.bankAccount.includes('•') ? b.bankAccount.replace(/\s/g, '') : null
    if (acc && !/^\d{6,18}$/.test(acc)) return NextResponse.json({ error: 'Bank account must be 6–18 digits' }, { status: 400 })

    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_salary_structures (user_id, group_id, basic, hra, conveyance, special, other_allowance, fixed_deduction, fixed_deduction_label, hourly_rate, bank_account, bank_ifsc)
       VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, ''), $12)
       ON CONFLICT (user_id) DO UPDATE SET group_id = $2::uuid, basic = $3, hra = $4, conveyance = $5, special = $6,
         other_allowance = $7, fixed_deduction = $8, fixed_deduction_label = $9, hourly_rate = $10,
         bank_account = COALESCE($11, hr_salary_structures.bank_account), bank_ifsc = $12, updated_at = NOW()`,
      userId, b.groupId || null, ...vals.slice(0, 6), String(b.fixedDeductionLabel || ''), vals[6], acc, ifsc
    )
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[salary-structure PUT]', err)
    return NextResponse.json({ error: 'Failed to save salary structure' }, { status: 500 })
  }
}
