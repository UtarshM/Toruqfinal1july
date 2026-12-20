import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { notify, notifyRole } from '@/lib/notify'
import { ensureHrFeatureTables, isValidYm, recoveredUpTo, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const istMonth = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 7)
const nextMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

function shape(r: any) {
  const row = { ...r, amount: Number(r.amount), emi_amount: Number(r.emi_amount), months: Number(r.months) }
  const recovered = row.status === 'approved' || row.status === 'closed' ? recoveredUpTo(row, istMonth()) : 0
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    kind: row.kind,
    amount: row.amount,
    reason: row.reason,
    status: row.status,
    months: row.months,
    emiAmount: row.emi_amount,
    startMonth: row.start_month,
    remarks: row.remarks,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    recovered,
    outstanding: Math.max(0, row.amount - recovered),
  }
}

// GET /hr/advances          -> my advances & loans
// GET /hr/advances?all=1    -> everyone (Super Admin / HR / Accountant)
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const roles = roleOf(context)
    const all = new URL(req.url).searchParams.get('all') === '1' && (roles.hrAdmin || roles.accountant)
    const rows: any[] = all
      ? await prisma.$queryRawUnsafe(`SELECT *, id::text AS id FROM hr_advances ORDER BY created_at DESC LIMIT 500`)
      : await prisma.$queryRawUnsafe(
          `SELECT *, id::text AS id FROM hr_advances WHERE user_id = $1 ORDER BY created_at DESC`,
          context.userId
        )
    return NextResponse.json({ items: rows.map(shape) })
  } catch (err: any) {
    console.error('[advances GET]', err)
    return NextResponse.json({ error: 'Failed to load advances' }, { status: 500 })
  }
}

// POST /hr/advances — employee asks for a salary advance or loan
// body: { kind: 'advance'|'loan', amount, reason, months? }
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const body = await req.json()
    const kind = body.kind === 'loan' ? 'loan' : 'advance'
    const amount = Number(body.amount)
    const reason = String(body.reason || '').trim()
    const months = kind === 'loan' ? Math.min(24, Math.max(1, Number(body.months) || 6)) : 1
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      return NextResponse.json({ error: 'Enter a valid amount.' }, { status: 400 })
    }
    if (!reason) return NextResponse.json({ error: 'Please enter a reason.' }, { status: 400 })

    // Admin / HR can log an advance or loan directly against an employee (already approved),
    // the way Attendo's "Log Advances" works. Anyone else can only request for themselves.
    const targetId = body.userId ? String(body.userId) : ''
    if (targetId && targetId !== context.userId) {
      if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can add an advance for someone else' }, { status: 403 })
      const emp = await prisma.user.findUnique({ where: { id: targetId }, select: { fullName: true, email: true } })
      if (!emp) return NextResponse.json({ error: 'Employee not found' }, { status: 404 })
      const m = kind === 'loan' ? months : Math.min(3, Math.max(1, Number(body.months) || 1))
      const startMonth = isValidYm(String(body.startMonth || '')) ? String(body.startMonth) : new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 7)
      const emi = Number(body.emiAmount) > 0 ? Math.round(Number(body.emiAmount)) : Math.round(amount / m)
      const empName = emp.fullName || emp.email
      const rows: any[] = await prisma.$queryRawUnsafe(
        `INSERT INTO hr_advances (user_id, user_name, kind, amount, reason, months, status, emi_amount, start_month, approved_by, approved_at, remarks)
         VALUES ($1, $2, $3, $4, $5, $6, 'approved', $7, $8, $9, NOW(), $10) RETURNING *, id::text AS id`,
        targetId, empName, kind, amount, reason, m, emi, startMonth, context.userId, 'Added by HR'
      )
      await Promise.race([
        notify({
          userId: targetId,
          title: kind === 'loan' ? '💰 Loan added' : '💸 Salary advance (Upaad) added',
          body: `₹${amount} added by HR. ₹${emi}/month will be deducted from salary starting ${startMonth.split('-').reverse().join('/')}.`,
          type: 'info',
          entityType: 'hr_advance',
          entityId: rows[0]?.id,
        }).catch(() => {}),
        new Promise((r) => setTimeout(r, 1200)),
      ])
      return NextResponse.json({ success: true, item: shape(rows[0]) })
    }

    const pending: any[] = await prisma.$queryRawUnsafe(
      `SELECT 1 FROM hr_advances WHERE user_id = $1 AND status = 'pending' LIMIT 1`,
      context.userId
    )
    if (pending.length) return NextResponse.json({ error: 'You already have a pending request.' }, { status: 400 })

    // A salary advance can't exceed the latest known monthly salary
    if (kind === 'advance') {
      const sal = await prisma.salary.findFirst({
        where: { userId: context.userId, baseAmount: { gt: 0 } },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
        select: { baseAmount: true },
      })
      if (sal && amount > sal.baseAmount) {
        return NextResponse.json({ error: `A salary advance can be at most one month's salary (₹${sal.baseAmount}).` }, { status: 400 })
      }
    }

    const u = await prisma.user.findUnique({ where: { id: context.userId }, select: { fullName: true } })
    const userName = u?.fullName || context.email
    const inserted: any[] = await prisma.$queryRawUnsafe(
      `INSERT INTO hr_advances (user_id, user_name, kind, amount, reason, months)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *, id::text AS id`,
      context.userId,
      userName,
      kind,
      amount,
      reason,
      months
    )
    const payload = {
      title: kind === 'loan' ? `💰 Loan request: ${userName}` : `💸 Salary advance request: ${userName}`,
      body: `${userName} requested ₹${amount}${kind === 'loan' ? ` over ${months} months` : ''}. Reason: ${reason}`,
      type: 'action' as const,
      entityType: 'hr_advance',
      entityId: inserted[0]?.id,
    }
    await Promise.race([
      Promise.allSettled([notifyRole('Super Admin', payload), notifyRole('HR Manager', payload)]),
      new Promise((r) => setTimeout(r, 1200)),
    ])
    return NextResponse.json({ success: true, item: shape(inserted[0]) })
  } catch (err: any) {
    console.error('[advances POST]', err)
    return NextResponse.json({ error: 'Failed to submit request' }, { status: 500 })
  }
}

// PATCH /hr/advances — approve / reject / close (Super Admin / HR)
// body: { id, action: 'approve'|'reject'|'close', amount?, months?, startMonth?, emiAmount?, remarks? }
export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can approve advances' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const body = await req.json()
    const id = String(body.id || '')
    const action = String(body.action || '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    const rows: any[] = await prisma.$queryRawUnsafe(`SELECT *, id::text AS id FROM hr_advances WHERE id = $1::uuid`, id)
    const cur = rows[0]
    if (!cur) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    const remarks = String(body.remarks || '').trim()

    if (action === 'approve') {
      if (cur.status !== 'pending') return NextResponse.json({ error: 'Only pending requests can be approved' }, { status: 409 })
      const amount = body.amount !== undefined ? Number(body.amount) : Number(cur.amount)
      const months = cur.kind === 'loan' ? Math.min(24, Math.max(1, Number(body.months ?? cur.months) || 1)) : Math.min(3, Math.max(1, Number(body.months ?? 1) || 1))
      const startMonth = String(body.startMonth || nextMonth(istMonth()))
      if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: 'Invalid amount' }, { status: 400 })
      if (!isValidYm(startMonth)) return NextResponse.json({ error: 'startMonth must be YYYY-MM' }, { status: 400 })
      const emi = body.emiAmount !== undefined && Number(body.emiAmount) > 0 ? Number(body.emiAmount) : Math.round(amount / months)
      await prisma.$executeRawUnsafe(
        `UPDATE hr_advances SET status = 'approved', amount = $2, months = $3, emi_amount = $4, start_month = $5,
           approved_by = $6, approved_at = NOW(), remarks = $7 WHERE id = $1::uuid`,
        id,
        amount,
        months,
        emi,
        startMonth,
        context.userId,
        remarks
      )
    } else if (action === 'reject') {
      if (cur.status !== 'pending') return NextResponse.json({ error: 'Only pending requests can be rejected' }, { status: 409 })
      await prisma.$executeRawUnsafe(
        `UPDATE hr_advances SET status = 'rejected', approved_by = $2, approved_at = NOW(), remarks = $3 WHERE id = $1::uuid`,
        id,
        context.userId,
        remarks
      )
    } else if (action === 'close') {
      await prisma.$executeRawUnsafe(`UPDATE hr_advances SET status = 'closed', remarks = $2 WHERE id = $1::uuid`, id, remarks)
    } else {
      return NextResponse.json({ error: 'action must be approve, reject or close' }, { status: 400 })
    }

    const updated: any[] = await prisma.$queryRawUnsafe(`SELECT *, id::text AS id FROM hr_advances WHERE id = $1::uuid`, id)
    const item = shape(updated[0])
    if (action !== 'close') {
      await notify({
        userId: cur.user_id,
        title: action === 'approve' ? '✅ Advance approved' : '❌ Advance rejected',
        body:
          action === 'approve'
            ? `Your ${cur.kind} of ₹${item.amount} is approved. ₹${item.emiAmount}/month will be deducted from salary starting ${String(item.startMonth || '').split('-').reverse().join('/')}.`
            : `Your ${cur.kind} request was rejected.${remarks ? ` Note: ${remarks}` : ''}`,
        type: action === 'approve' ? 'success' : 'error',
        entityType: 'hr_advance',
        entityId: id,
      }).catch(() => {})
    }
    return NextResponse.json({ success: true, item })
  } catch (err: any) {
    console.error('[advances PATCH]', err)
    return NextResponse.json({ error: 'Failed to update request' }, { status: 500 })
  }
}
