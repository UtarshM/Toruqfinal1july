import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { notify, notifyRole } from '@/lib/notify'
import { ensureHrFeatureTables, isValidTime, isValidYmd, minutesBetween, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const SELECT = `SELECT id::text, user_id AS "userId", user_name AS "userName", kind, request_date AS "date",
  from_time AS "fromTime", to_time AS "toTime", place, purpose, status, remarks, created_at AS "createdAt"
  FROM hr_outdoor_requests`

// GET /hr/outdoor          -> my requests (latest 100)
// GET /hr/outdoor?all=1    -> everyone's (Super Admin / HR / Manager), optional &status=pending
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const sp = new URL(req.url).searchParams
    const all = sp.get('all') === '1' && roleOf(context).canApproveOutdoor
    const status = sp.get('status')
    const params: any[] = []
    const conds: string[] = []
    if (!all) { params.push(context.userId); conds.push(`user_id = $${params.length}`) }
    if (status && ['pending', 'approved', 'rejected'].includes(status)) { params.push(status); conds.push(`status = $${params.length}`) }
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `${SELECT} ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''} ORDER BY request_date DESC, created_at DESC LIMIT ${all ? 300 : 100}`,
      ...params
    )
    return NextResponse.json({ items: rows })
  } catch (err: any) {
    console.error('[outdoor GET]', err)
    return NextResponse.json({ error: 'Failed to load outdoor requests' }, { status: 500 })
  }
}

// POST /hr/outdoor — { kind: 'outdoor_duty'|'outdoor_lunch', date, fromTime, toTime, place, purpose }
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureHrFeatureTables()
    const b = await req.json()
    const kind = b.kind === 'outdoor_lunch' ? 'outdoor_lunch' : 'outdoor_duty'
    const date = String(b.date || '').trim()
    const fromTime = String(b.fromTime || '').trim()
    const toTime = String(b.toTime || '').trim()
    const place = String(b.place || '').trim()
    const purpose = String(b.purpose || '').trim()
    if (!isValidYmd(date)) return NextResponse.json({ error: 'Pick a valid date.' }, { status: 400 })
    if (!isValidTime(fromTime) || !isValidTime(toTime) || minutesBetween(fromTime, toTime) <= 0) {
      return NextResponse.json({ error: 'Enter valid From / To times (To must be after From).' }, { status: 400 })
    }
    if (!place) return NextResponse.json({ error: 'Please enter where you are going.' }, { status: 400 })

    const overlap: any[] = await prisma.$queryRawUnsafe(
      `SELECT 1 FROM hr_outdoor_requests WHERE user_id = $1 AND request_date = $2 AND status <> 'rejected'
         AND from_time < $4 AND to_time > $3 LIMIT 1`,
      context.userId,
      date,
      fromTime,
      toTime
    )
    if (overlap.length) return NextResponse.json({ error: 'You already have a request for this time.' }, { status: 400 })

    const u = await prisma.user.findUnique({ where: { id: context.userId }, select: { fullName: true, managerId: true } })
    const userName = u?.fullName || context.email
    const inserted: any[] = await prisma.$queryRawUnsafe(
      `INSERT INTO hr_outdoor_requests (user_id, user_name, kind, request_date, from_time, to_time, place, purpose)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text`,
      context.userId, userName, kind, date, fromTime, toTime, place, purpose
    )
    const label = kind === 'outdoor_lunch' ? 'Outdoor lunch' : 'Out door duty'
    const payload = {
      title: `🚗 ${label}: ${userName}`,
      body: `${userName} – ${date} ${fromTime}–${toTime} at ${place}${purpose ? ` (${purpose})` : ''}`,
      type: 'action' as const,
      entityType: 'hr_outdoor',
      entityId: inserted[0]?.id,
    }
    await Promise.race([
      Promise.allSettled([
        u?.managerId ? notify({ ...payload, userId: u.managerId }) : Promise.resolve(),
        notifyRole('HR Manager', payload),
      ]),
      new Promise((r) => setTimeout(r, 1200)),
    ])
    return NextResponse.json({ success: true, id: inserted[0]?.id })
  } catch (err: any) {
    console.error('[outdoor POST]', err)
    return NextResponse.json({ error: 'Failed to submit request' }, { status: 500 })
  }
}

// PATCH /hr/outdoor — { id, action: 'approve'|'reject', remarks? } (Super Admin / HR / Manager)
export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).canApproveOutdoor) return NextResponse.json({ error: 'Not allowed to approve outdoor requests' }, { status: 403 })
  try {
    await ensureHrFeatureTables()
    const b = await req.json()
    const id = String(b.id || '')
    const action = String(b.action || '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    if (!['approve', 'reject'].includes(action)) return NextResponse.json({ error: 'action must be approve or reject' }, { status: 400 })
    const rows: any[] = await prisma.$queryRawUnsafe(
      `UPDATE hr_outdoor_requests SET status = $2, approved_by = $3, remarks = $4
       WHERE id = $1::uuid AND status = 'pending' RETURNING user_id, request_date, kind`,
      id,
      action === 'approve' ? 'approved' : 'rejected',
      context.userId,
      String(b.remarks || '').trim()
    )
    if (!rows.length) return NextResponse.json({ error: 'Request not found or already reviewed' }, { status: 409 })
    await notify({
      userId: rows[0].user_id,
      title: action === 'approve' ? '✅ Outdoor request approved' : '❌ Outdoor request rejected',
      body: `Your ${rows[0].kind === 'outdoor_lunch' ? 'outdoor lunch' : 'out door duty'} on ${rows[0].request_date} was ${action === 'approve' ? 'approved' : 'rejected'}.`,
      type: action === 'approve' ? 'success' : 'error',
      entityType: 'hr_outdoor',
      entityId: id,
    }).catch(() => {})
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[outdoor PATCH]', err)
    return NextResponse.json({ error: 'Failed to update request' }, { status: 500 })
  }
}
