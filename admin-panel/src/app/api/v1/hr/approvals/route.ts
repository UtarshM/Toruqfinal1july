import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { notify } from '@/lib/notify'
import { ensureAttendanceTables, isTwoLevel, nextApprovalStatus } from '@/lib/hr-attendance'
import { ensureHrFeatureTables, roleOf } from '@/lib/hr-features'
import { ensureHrSwipesTable } from '@/lib/hr-swipes'
import { lockedMessage } from '@/lib/hr-payroll'

const dmy = (v: unknown) => { const t = v instanceof Date ? v.toISOString() : String(v ?? ''); return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10).split('-').reverse().join('/') : t }

export const dynamic = 'force-dynamic'

/**
 * One approval inbox for: leave, outdoor duty, salary advance / loan, missed punch.
 * Two levels: L1 = the employee's manager, L2 = HR / Super Admin (final).
 * If two-level is off, or the employee has no manager, HR approves directly.
 * Advances are always approved by HR (their approve form needs amount / EMI: PATCH /hr/advances).
 */

type Kind = 'leave' | 'outdoor' | 'advance' | 'correction'

async function teamIds(managerId: string): Promise<string[]> {
  const team = await prisma.user.findMany({ where: { managerId }, select: { id: true } })
  return team.map((t) => t.id)
}

// GET /hr/approvals  -> { twoLevel, items: [{kind,id,userId,userName,title,details,status,level,createdAt}] }
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const roles = roleOf(context)
  if (!roles.hrAdmin && !roles.manager) return NextResponse.json({ error: 'Not an approver' }, { status: 403 })
  try {
    await Promise.all([ensureAttendanceTables(), ensureHrFeatureTables()])
    const twoLevel = await isTwoLevel()
    // HR sees everything pending (incl. L1-approved, waiting for L2); managers see their team's pending items
    const scope = roles.hrAdmin ? null : await teamIds(context.userId)
    const statuses = roles.hrAdmin ? ['pending', 'l1_approved'] : ['pending']
    const inScope = (uid: string) => !scope || scope.includes(uid)

    const [leaves, outdoor, advances, corrections] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: {
          OR: [
            { status: { equals: 'pending', mode: 'insensitive' } },
            ...(roles.hrAdmin ? [{ status: { in: ['L1 Approved', 'l1_approved'] } }] : []),
          ],
          ...(scope ? { userId: { in: scope } } : {}),
        },
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT * , id::text AS id FROM hr_outdoor_requests WHERE status = ANY($1::text[]) ORDER BY created_at DESC LIMIT 200`,
        statuses
      ),
      roles.hrAdmin
        ? prisma.$queryRawUnsafe<any[]>(`SELECT *, id::text AS id FROM hr_advances WHERE status = 'pending' ORDER BY created_at DESC LIMIT 200`)
        : Promise.resolve([] as any[]),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT *, id::text AS id FROM hr_attendance_corrections WHERE status = ANY($1::text[]) ORDER BY created_at DESC LIMIT 200`,
        statuses
      ),
    ])

    const lvl = (s: string) => (s.toLowerCase().startsWith('l1') ? 'Waiting for HR (L2)' : twoLevel ? 'Waiting for L1' : 'Pending')
    const items = [
      ...leaves.map((l) => ({
        kind: 'leave' as Kind,
        id: l.id,
        userId: l.userId,
        userName: l.user?.fullName || 'Employee',
        title: `${l.type} leave · ${l.days} day(s)`,
        details: `${dmy(l.startDate.toISOString())} → ${dmy(l.endDate.toISOString())}${l.reason ? ` · ${l.reason}` : ''}`,
        status: l.status,
        level: lvl(l.status),
        createdAt: l.createdAt,
      })),
      ...outdoor.filter((o) => inScope(o.user_id)).map((o) => ({
        kind: 'outdoor' as Kind,
        id: o.id,
        userId: o.user_id,
        userName: o.user_name,
        title: o.kind === 'outdoor_lunch' ? 'Outdoor lunch' : 'Out door duty',
        details: `${dmy(o.request_date)} ${o.from_time}–${o.to_time} · ${o.place}${o.purpose ? ` · ${o.purpose}` : ''}`,
        status: o.status,
        level: lvl(o.status),
        createdAt: o.created_at,
      })),
      ...advances.map((a) => ({
        kind: 'advance' as Kind,
        id: a.id,
        userId: a.user_id,
        userName: a.user_name,
        title: a.kind === 'loan' ? `Loan ₹${Number(a.amount)} · ${a.months} months` : `Salary advance ₹${Number(a.amount)}`,
        details: a.reason || '',
        status: a.status,
        level: 'HR approval',
        createdAt: a.created_at,
        amount: Number(a.amount),
        months: Number(a.months),
        advanceKind: a.kind,
      })),
      ...corrections.filter((c) => inScope(c.user_id)).map((c) => ({
        kind: 'correction' as Kind,
        id: c.id,
        userId: c.user_id,
        userName: c.user_name,
        title: `Missed ${String(c.swipe_type).replace('_', ' ')}`,
        details: `${dmy(c.request_date)} at ${c.swipe_time} · ${c.reason}`,
        status: c.status,
        level: lvl(c.status),
        createdAt: c.created_at,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    return NextResponse.json({ twoLevel, items })
  } catch (err) {
    console.error('[approvals GET]', err)
    return NextResponse.json({ error: 'Failed to load approvals' }, { status: 500 })
  }
}

// PATCH /hr/approvals — { kind: 'leave'|'outdoor'|'correction', id, action: 'approve'|'reject', remarks? }
export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const roles = roleOf(context)
  if (!roles.hrAdmin && !roles.manager) return NextResponse.json({ error: 'Not an approver' }, { status: 403 })
  try {
    await Promise.all([ensureAttendanceTables(), ensureHrFeatureTables()])
    const b = await req.json()
    const kind = String(b.kind || '') as Kind
    const id = String(b.id || '')
    const action = String(b.action || '')
    const remarks = String(b.remarks || '').trim()
    if (!['leave', 'outdoor', 'correction'].includes(kind)) return NextResponse.json({ error: 'Use /hr/advances to approve advances' }, { status: 400 })
    if (!['approve', 'reject'].includes(action)) return NextResponse.json({ error: 'action must be approve or reject' }, { status: 400 })
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })

    // Load the item
    let ownerId = ''
    let current = ''
    let row: any = null
    if (kind === 'leave') {
      row = await prisma.leaveRequest.findUnique({ where: { id }, include: { user: { select: { managerId: true } } } })
      ownerId = row?.userId || ''
      current = row?.status || ''
    } else {
      const table = kind === 'outdoor' ? 'hr_outdoor_requests' : 'hr_attendance_corrections'
      const r: any[] = await prisma.$queryRawUnsafe(`SELECT * FROM ${table} WHERE id = $1::uuid`, id)
      row = r[0]
      ownerId = row?.user_id || ''
      current = row?.status || ''
    }
    if (!row) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
    if (ownerId === context.userId) return NextResponse.json({ error: 'You cannot approve your own request' }, { status: 403 })

    // Managers may only act on their own team
    if (!roles.hrAdmin) {
      const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { managerId: true } })
      if (owner?.managerId !== context.userId) return NextResponse.json({ error: 'Not your team member' }, { status: 403 })
    }

    let newStatus: string
    let level: 'L1' | 'L2' = roles.hrAdmin ? 'L2' : 'L1'
    if (action === 'reject') {
      const cur = current.toLowerCase()
      if (!['pending', 'l1_approved', 'l1 approved'].includes(cur)) return NextResponse.json({ error: 'Already reviewed' }, { status: 409 })
      if (!roles.hrAdmin && cur !== 'pending') return NextResponse.json({ error: 'Already approved at L1; HR decides now' }, { status: 409 })
      newStatus = 'rejected'
    } else {
      const next = nextApprovalStatus(current, roles, await isTwoLevel())
      if (!next) return NextResponse.json({ error: 'Already reviewed, or waiting for HR' }, { status: 409 })
      newStatus = next.status
      level = next.level
    }

    // A finalised (locked) payroll month can't be changed by a late approval
    if (newStatus === 'approved') {
      const day = kind === 'leave' ? new Date(row.startDate).toISOString().slice(0, 10) : String(row.request_date)
      const msg = await lockedMessage(day)
      if (msg) return NextResponse.json({ error: msg }, { status: 409 })
    }

    // Apply
    if (kind === 'leave') {
      const display = newStatus === 'approved' ? 'Approved' : newStatus === 'rejected' ? 'Rejected' : 'L1 Approved'
      await prisma.leaveRequest.update({
        where: { id },
        data: {
          status: display,
          ...(newStatus !== 'l1_approved' ? { approvedBy: context.userId, approvedAt: new Date() } : {}),
        },
      })
    } else {
      const table = kind === 'outdoor' ? 'hr_outdoor_requests' : 'hr_attendance_corrections'
      if (newStatus === 'l1_approved') {
        await prisma.$executeRawUnsafe(`UPDATE ${table} SET status = 'l1_approved', l1_by = $2, l1_at = NOW(), remarks = $3 WHERE id = $1::uuid`, id, context.userId, remarks)
      } else {
        await prisma.$executeRawUnsafe(
          `UPDATE ${table} SET status = $2, approved_by = $3, ${kind === 'correction' ? 'approved_at = NOW(),' : ''} remarks = $4 WHERE id = $1::uuid`,
          id, newStatus, context.userId, remarks
        )
      }
      // Final approval of a missed punch adds the swipe at the requested IST time
      if (kind === 'correction' && newStatus === 'approved') {
        await ensureHrSwipesTable()
        await prisma.$executeRawUnsafe(
          `INSERT INTO hr_swipes (user_id, user_name, swipe_date, date_ist, swipe_type, swipe_time, note, source)
           VALUES ($1, $2, $3, $3, $4, ($3 || ' ' || $5 || ':00+05:30')::timestamptz, $6, 'correction')`,
          row.user_id, row.user_name, row.request_date, row.swipe_type, row.swipe_time, `Correction approved: ${row.reason}`
        )
      }
    }

    const label = kind === 'leave' ? 'leave request' : kind === 'outdoor' ? 'outdoor request' : 'missed-punch request'
    await notify({
      userId: ownerId,
      title: newStatus === 'approved' ? `✅ ${label} approved` : newStatus === 'rejected' ? `❌ ${label} rejected` : `👍 ${label} approved by manager`,
      body: newStatus === 'l1_approved' ? 'Your manager approved it. Waiting for HR.' : remarks ? `Note: ${remarks}` : `Your ${label} was ${newStatus}.`,
      type: newStatus === 'rejected' ? 'error' : 'success',
      entityType: `hr_${kind}`,
      entityId: id,
    }).catch(() => {})
    return NextResponse.json({ success: true, status: newStatus, level })
  } catch (err) {
    console.error('[approvals PATCH]', err)
    return NextResponse.json({ error: 'Failed to update request' }, { status: 500 })
  }
}
