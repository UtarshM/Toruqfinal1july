import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { notifyLater } from '@/lib/notify'
import {
  canApproveHisab,
  canViewOrEditDailyAccounts,
  ensureDailyAccountsTable,
  entryChanges,
  entryText,
  logHisabChange,
  sameEntry,
  snapshotEntry,
  userName,
  ymdToDmy,
} from '../shared'

export const dynamic = 'force-dynamic'

type Entry = Record<string, unknown>
interface RequestRow {
  id: string
  entry_id: string
  action: 'update' | 'delete'
  before: Entry
  after: Entry | null
  requested_by: string
  requested_by_name: string
  requested_at: Date
}

/** Hisab edits and deletes waiting for approval, all dates, oldest first. */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewOrEditDailyAccounts(context)) return NextResponse.json({ error: 'Only Admin, Manager and Accountant can view Hisab.' }, { status: 403 })
  try {
    await ensureDailyAccountsTable()
    const rows = await prisma.$queryRawUnsafe<RequestRow[]>(
      `SELECT id::text, entry_id::text, action, before, after, requested_by, requested_by_name, requested_at
         FROM "hisab_change_requests" WHERE status = 'pending' ORDER BY requested_at LIMIT 200`
    )
    return NextResponse.json({
      canApprove: canApproveHisab(context),
      items: rows.map((r) => ({
        id: r.id,
        entryId: r.entry_id,
        action: r.action,
        requestedBy: r.requested_by_name,
        requestedAt: r.requested_at,
        entryDate: ymdToDmy(r.before.entry_date),
        summary: entryText(r.before),
        changes: r.after ? entryChanges(r.before, r.after) : [],
      })),
    })
  } catch (err) {
    console.error('[Hisab requests GET]', err)
    return NextResponse.json({ error: 'Could not load the Hisab approvals.' }, { status: 500 })
  }
}

/** { id, decision: 'approve' | 'reject', reason } — Manager and Admin only. A rejection needs a reason. */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canApproveHisab(context)) return NextResponse.json({ error: 'Only a Manager or Admin can approve Hisab changes.' }, { status: 403 })
  try {
    await ensureDailyAccountsTable()
    const body = await req.json().catch(() => ({}))
    const id = String(body.id ?? '')
    const approve = body.decision === 'approve'
    const reason = String(body.reason ?? '').trim().slice(0, 500)
    if (!/^[0-9a-f-]{36}$/i.test(id) || (!approve && body.decision !== 'reject')) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }
    if (!approve && !reason) return NextResponse.json({ error: 'Please write a reason.' }, { status: 400 })

    const byName = await userName(context)
    const done = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRawUnsafe<RequestRow[]>(
        `UPDATE "hisab_change_requests"
            SET status = $2, decided_by = $3, decided_by_name = $4, decided_at = NOW(), reason = $5
          WHERE id = $1::uuid AND status = 'pending'
          RETURNING id::text, entry_id::text, action, before, after, requested_by, requested_by_name, requested_at`,
        id, approve ? 'approved' : 'rejected', context.userId, byName, reason || null
      )
      const r = rows[0]
      if (!r || !approve) return r
      const now = await snapshotEntry(r.entry_id, tx, true)
      if (!now || !sameEntry(now, r.before)) throw new Error('CHANGED')
      if (r.action === 'delete') {
        await tx.$executeRawUnsafe(`DELETE FROM "daily_accounts" WHERE id = $1::uuid`, r.entry_id)
      } else {
        const a = r.after as Entry
        await tx.$executeRawUnsafe(
          `UPDATE "daily_accounts"
              SET entry_date = $2::date, entry_type = $3, amount = $4, payment_mode = $5, category = $6, description = $7,
                  note = $8, staff_name = $9, staff_user_id = $10, gadi_number = $11, updated_at = CURRENT_TIMESTAMP
            WHERE id = $1::uuid`,
          r.entry_id, a.entry_date, a.entry_type, a.amount, a.payment_mode, a.category, a.description,
          a.note, a.staff_name, a.staff_user_id, a.gadi_number
        )
      }
      return r
    })
    if (!done) return NextResponse.json({ error: 'This request was already closed. Please refresh.' }, { status: 409 })

    if (approve) {
      await logHisabChange(done.entry_id, done.action, { userId: done.requested_by }, done.before, done.after, `, approved by ${byName}`)
    }
    notifyLater({
      userId: done.requested_by,
      title: `Hisab ${done.action === 'delete' ? 'delete' : 'edit'} ${approve ? 'approved' : 'not approved'}`,
      body: `${entryText(done.before)}${reason ? `. Reason: ${reason}` : ''}`,
      type: approve ? 'success' : 'warning',
      entityType: 'hisab',
      entityId: done.entry_id,
    })
    return NextResponse.json({ success: true })
  } catch (err) {
    if (err instanceof Error && err.message === 'CHANGED') {
      return NextResponse.json({ error: 'The entry was changed after this request. Please reject it and ask for a new one.' }, { status: 409 })
    }
    console.error('[Hisab requests POST]', err)
    return NextResponse.json({ error: 'Could not save the decision.' }, { status: 500 })
  }
}
