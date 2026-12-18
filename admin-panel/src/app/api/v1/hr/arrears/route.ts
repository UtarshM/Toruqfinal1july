import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables, isMonthLocked, istMonth } from '@/lib/hr-payroll'
import { isValidYm, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

/**
 * Arrears = salary an employee leaves with the company and takes later as a lump sum.
 *  kind 'held' -> deducted from that month's pay and added to the balance
 *  kind 'paid' -> paid out with that month's salary, reducing the balance
 * GET /hr/arrears          -> my balance + entries
 * GET /hr/arrears?all=1    -> per-employee summary (Super Admin / HR / Accountant)
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensurePayrollTables()
    const r = roleOf(context)
    const all = new URL(req.url).searchParams.get('all') === '1' && (r.hrAdmin || r.accountant)
    if (all) {
      const items = await prisma.$queryRawUnsafe<any[]>(
        `SELECT user_id AS "userId", MAX(user_name) AS "userName",
                SUM(CASE WHEN kind='held' THEN amount ELSE 0 END)::float AS held,
                SUM(CASE WHEN kind='paid' THEN amount ELSE 0 END)::float AS paid
           FROM hr_arrears GROUP BY user_id ORDER BY MAX(user_name)`
      )
      return NextResponse.json({ items: items.map((i) => ({ ...i, outstanding: Math.max(0, i.held - i.paid) })) })
    }
    const entries = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text, month, kind, amount::float AS amount, note, created_at AS "createdAt" FROM hr_arrears WHERE user_id = $1 ORDER BY created_at DESC`,
      context.userId
    )
    const held = entries.filter((e) => e.kind === 'held').reduce((s, e) => s + e.amount, 0)
    const paid = entries.filter((e) => e.kind === 'paid').reduce((s, e) => s + e.amount, 0)
    return NextResponse.json({ held, paid, outstanding: Math.max(0, held - paid), entries })
  } catch (err) {
    console.error('[arrears GET]', err)
    return NextResponse.json({ error: 'Failed to load arrears' }, { status: 500 })
  }
}

// POST /hr/arrears — { userId, kind: 'held'|'paid', amount, month?: 'YYYY-MM', note } (Super Admin / HR)
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can record arrears' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const b = await req.json()
    const userId = String(b.userId || '')
    const kind = b.kind === 'paid' ? 'paid' : 'held'
    const amount = Number(b.amount)
    const month = String(b.month || istMonth())
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ error: 'Valid userId is required' }, { status: 400 })
    if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: 'Enter a valid amount' }, { status: 400 })
    if (!isValidYm(month)) return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    if (await isMonthLocked(month)) return NextResponse.json({ error: `Payroll for ${month} is locked` }, { status: 409 })
    if (kind === 'paid') {
      const bal: any[] = await prisma.$queryRawUnsafe(
        `SELECT COALESCE(SUM(CASE WHEN kind='held' THEN amount ELSE -amount END),0)::float AS o FROM hr_arrears WHERE user_id = $1`, userId
      )
      if (amount > Number(bal[0]?.o || 0)) return NextResponse.json({ error: `Only ₹${Number(bal[0]?.o || 0)} is outstanding` }, { status: 400 })
    }
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true } })
    if (!u) return NextResponse.json({ error: 'Employee not found' }, { status: 404 })
    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_arrears (user_id, user_name, month, kind, amount, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      userId, u.fullName || u.email, month, kind, amount, String(b.note || ''), context.userId
    )
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[arrears POST]', err)
    return NextResponse.json({ error: 'Failed to record arrears' }, { status: 500 })
  }
}
