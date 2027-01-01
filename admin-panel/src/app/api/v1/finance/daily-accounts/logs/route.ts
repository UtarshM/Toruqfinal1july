import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { canViewOrEditDailyAccounts, ensureDailyAccountsTable, entryChanges, entryText, parseDateParam, ymdToDmy } from '../shared'

export const dynamic = 'force-dynamic'

/**
 * GET /finance/daily-accounts/logs?date=YYYY-MM-DD   -> changes for entries of that day (incl. deleted)
 * GET /finance/daily-accounts/logs?entryId=<uuid>    -> history of one entry
 * Optional &page= (50 per page). Admin / Manager / Accountant only.
 * { items:[{ id, entryId, action, changedBy, changedAt, summary, changes:[{field,label,from,to}] }], page, hasMore }
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewOrEditDailyAccounts(context)) {
    return NextResponse.json({ error: 'Only Admin, Manager and Accountant can view Hisab.' }, { status: 403 })
  }
  try {
    await ensureDailyAccountsTable()
    const sp = new URL(req.url).searchParams
    const entryId = sp.get('entryId')
    const date = parseDateParam(sp.get('date'))
    const page = Math.max(1, Number(sp.get('page')) || 1)
    const size = 50
    if (entryId && !/^[0-9a-f-]{36}$/i.test(entryId)) return NextResponse.json({ error: 'Invalid entryId' }, { status: 400 })

    const where = entryId
      ? `WHERE entry_id = $1`
      : date
        ? `WHERE entry_date = $1::date OR (before->>'entry_date') = $1 OR (after->>'entry_date') = $1`
        : ''
    const params: unknown[] = entryId ? [entryId] : date ? [date] : []
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT id::text, entry_id, action, changed_by_name, changed_at, before, after
         FROM "daily_accounts_log" ${where}
        ORDER BY changed_at DESC LIMIT ${size + 1} OFFSET ${(page - 1) * size}`,
      ...params
    )
    const items = rows.slice(0, size).map((r) => {
      const before = r.before || {}
      const after = r.after || {}
      const changes = r.action === 'update' ? entryChanges(before, after) : []
      const e = r.action === 'delete' ? before : after
      const summary = entryText(e)
      return {
        id: r.id,
        entryId: r.entry_id,
        action: r.action,
        changedBy: r.changed_by_name,
        changedAt: r.changed_at,
        entryDate: ymdToDmy(e.entry_date),
        summary,
        changes,
      }
    })
    return NextResponse.json({ items, page, hasMore: rows.length > size })
  } catch (err) {
    console.error('[DailyAccounts logs GET]', err)
    return NextResponse.json({ error: 'Failed to load change log' }, { status: 500 })
  }
}
