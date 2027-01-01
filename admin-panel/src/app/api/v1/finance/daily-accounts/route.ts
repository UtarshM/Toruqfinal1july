import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import {
  ensureDailyAccountsTable,
  logHisabChange,
  requestHisabChange,
  closePendingRequests,
  sameEntry,
  canApproveHisab,
  snapshotEntry,
  canViewOrEditDailyAccounts,
  canEditHisab,
  canAddHisab,
  todayIST,
  parseDateParam,
  parseDateInput,
  NO_STAFF_KEY,
  normalizeMode,
  normalizeType,
  MODE_BUCKET_SQL,
  KIND_SQL,
} from './shared'

const MAX_AMOUNT = 1_000_000_000
const forbidden = (action: string) =>
  NextResponse.json(
    { error: `Forbidden: Only Super Admin, Admin, Manager, and Accountant can ${action} Daily Accounts.` },
    { status: 403 }
  )

function str(v: unknown, max = 500) {
  return String(v ?? '').trim().slice(0, max)
}

/**
 * GET /api/v1/finance/daily-accounts?date=YYYY-MM-DD&page=1&pageSize=50&search=&mode=&type=&staff=
 * `staff` = a staff user id, a free-text staff name (entries with no user id), or '__none__'.
 * Lists entries for one IST date (default today), filtered + paginated in SQL.
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewOrEditDailyAccounts(context)) return forbidden('view')

  try {
    await ensureDailyAccountsTable()
    const { searchParams } = new URL(req.url)
    const rawDate = searchParams.get('date')
    const date = rawDate ? parseDateParam(rawDate) : todayIST()
    if (!date) return NextResponse.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 })

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(500, Math.max(1, parseInt(searchParams.get('pageSize') || '50', 10) || 50))
    const search = str(searchParams.get('search'), 100)
    const modeParam = searchParams.get('mode')
    const mode = modeParam && modeParam !== 'ALL' ? normalizeMode(modeParam) : null
    const typeParam = searchParams.get('type')
    const type = typeParam && typeParam !== 'ALL' ? normalizeType(typeParam) : null

    const staffParam = str(searchParams.get('staff'), 120)
    const categoryParam = str(searchParams.get('category'), 60)

    const where: string[] = ['entry_date = $1::date']
    const params: unknown[] = [date]
    if (staffParam === NO_STAFF_KEY) {
      where.push(`staff_user_id IS NULL AND TRIM(COALESCE(staff_name, '')) = ''`)
    } else if (staffParam) {
      params.push(staffParam)
      const p = `$${params.length}`
      where.push(
        `(staff_user_id = ${p} OR (staff_user_id IS NULL AND LOWER(TRIM(COALESCE(staff_name, ''))) = LOWER(${p})))`
      )
    }
    if (categoryParam && categoryParam !== 'ALL') {
      params.push(categoryParam)
      where.push(`LOWER(COALESCE(category, '')) = LOWER($${params.length})`)
    }
    if (mode) {
      params.push(mode.toLowerCase())
      where.push(`${MODE_BUCKET_SQL} = $${params.length}`)
    }
    if (type) {
      params.push(type.toLowerCase())
      where.push(`${KIND_SQL} = $${params.length}`)
    }
    if (search) {
      params.push(`%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
      const p = `$${params.length}`
      where.push(
        `(COALESCE(description,'') ILIKE ${p} OR COALESCE(category,'') ILIKE ${p} OR COALESCE(note,'') ILIKE ${p} OR COALESCE(staff_name,'') ILIKE ${p}
          OR COALESCE(gadi_number,'') ILIKE ${p} OR COALESCE(created_by_name,'') ILIKE ${p})`
      )
    }
    const whereSql = where.join(' AND ')

    const [rows, agg] = await Promise.all([
      prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `
        SELECT
          id::text,
          to_char(entry_date, 'YYYY-MM-DD') AS "entryDate",
          CASE WHEN UPPER(COALESCE(entry_type,'INCOME')) = 'EXPENSE' THEN 'EXPENSE' ELSE 'INCOME' END AS "entryType",
          amount::float8 AS amount,
          COALESCE(category, '') AS category,
          COALESCE(description, '') AS description,
          COALESCE(note, '') AS note,
          COALESCE(gadi_number, '') AS "gadiNumber",
          COALESCE(staff_name, '') AS "staffName",
          staff_user_id AS "staffUserId",
          CASE WHEN LOWER(payment_mode) = 'cash' THEN 'Cash'
               WHEN LOWER(payment_mode) = 'online' THEN 'Online'
               ELSE 'Other' END AS "paymentMode",
          created_by AS "createdBy",
          COALESCE(created_by_name, '') AS "createdByName",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM "daily_accounts"
        WHERE ${whereSql}
        ORDER BY created_at DESC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
        `,
        ...params
      ),
      prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `
        SELECT
          COUNT(*)::int AS count,
          COALESCE(SUM(CASE WHEN ${KIND_SQL} = 'income' THEN amount ELSE 0 END), 0)::float8 AS income,
          COALESCE(SUM(CASE WHEN ${KIND_SQL} = 'expense' THEN amount ELSE 0 END), 0)::float8 AS expense,
          COALESCE(SUM(CASE WHEN ${KIND_SQL} = 'income' AND ${MODE_BUCKET_SQL} = 'cash' THEN amount ELSE 0 END), 0)::float8 AS cash,
          COALESCE(SUM(CASE WHEN ${KIND_SQL} = 'income' AND ${MODE_BUCKET_SQL} = 'online' THEN amount ELSE 0 END), 0)::float8 AS online,
          COALESCE(SUM(CASE WHEN ${KIND_SQL} = 'income' AND ${MODE_BUCKET_SQL} = 'other' THEN amount ELSE 0 END), 0)::float8 AS other
        FROM "daily_accounts"
        WHERE ${whereSql}
        `,
        ...params
      ),
    ])

    const a = agg[0] || {}
    const total = Number(a.count) || 0
    return NextResponse.json({
      date,
      items: rows,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      // Legacy shape (older app builds): income totals of the filtered set.
      totals: {
        total: Number(a.income) || 0,
        cash: Number(a.cash) || 0,
        online: Number(a.online) || 0,
        check: Number(a.other) || 0,
        income: Number(a.income) || 0,
        expense: Number(a.expense) || 0,
      },
    })
  } catch (err) {
    console.error('[DailyAccounts GET] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : "Internal Server Error" }, { status: 500 })
  }
}

/** POST — create an entry. Admin, Manager, Accountant and staff given an adding right. */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAddHisab(context)) {
    return NextResponse.json({ error: 'You do not have the right to add Hisab entries.' }, { status: 403 })
  }

  try {
    await ensureDailyAccountsTable()
    const body = await req.json().catch(() => ({}))

    const entryDate = body.entryDate ? parseDateInput(body.entryDate) : todayIST()
    if (!entryDate) return NextResponse.json({ error: 'Date must be DD/MM/YYYY.' }, { status: 400 })
    if (entryDate > todayIST()) return NextResponse.json({ error: 'Date cannot be in the future.' }, { status: 400 })

    // Legacy clients don't send entryType: they were recording payments received.
    const entryType = body.entryType === undefined ? 'INCOME' : normalizeType(body.entryType)
    if (!entryType) return NextResponse.json({ error: 'Type must be Income or Expense.' }, { status: 400 })

    const amount = Math.round(Number(body.amount) * 100) / 100
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
      return NextResponse.json({ error: 'Valid positive Amount is required.' }, { status: 400 })
    }
    const paymentMode = normalizeMode(body.paymentMode)
    if (!paymentMode) {
      return NextResponse.json({ error: 'Payment Mode must be Cash, Online, or Other.' }, { status: 400 })
    }

    const description = str(body.description, 1000)
    const category = str(body.category, 60)
    const note = str(body.note, 500)
    const gadiNumber = str(body.gadiNumber, 30).toUpperCase()
    const staffName = str(body.staffName, 120)
    const staffUserId = str(body.staffUserId, 64) || null

    const userRecord = await prisma.user
      .findUnique({ where: { id: context.userId }, select: { fullName: true } })
      .catch(() => null)
    const createdByName = userRecord?.fullName || context.email || 'Staff'

    const inserted = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `
      INSERT INTO "daily_accounts"
        (entry_date, entry_type, amount, description, note, gadi_number, staff_name, staff_user_id,
         payment_mode, created_by, created_by_name, category)
      VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING id::text
      `,
      entryDate,
      entryType,
      amount,
      description,
      note,
      gadiNumber,
      staffName,
      staffUserId,
      paymentMode,
      context.userId,
      createdByName,
      category
    )

    const newId = inserted?.[0]?.id
    if (newId) await logHisabChange(newId, 'create', context, null, await snapshotEntry(newId))
    return NextResponse.json({ success: true, id: newId, message: 'Hisab entry saved.' })
  } catch (err) {
    console.error('[DailyAccounts POST] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : "Internal Server Error" }, { status: 500 })
  }
}

/** PATCH — update only the fields that are sent (legacy clients send the old shape). */
export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditHisab(context)) return forbidden('edit')

  try {
    await ensureDailyAccountsTable()
    const body = await req.json().catch(() => ({}))
    const id = str(body.id, 64)
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Entry ID is required.' }, { status: 400 })

    const sets: string[] = []
    const params: unknown[] = []
    const next: Record<string, unknown> = {}
    const set = (col: string, val: unknown, cast = '') => {
      next[col] = val
      params.push(val)
      sets.push(`${col} = $${params.length}${cast}`)
    }

    if (body.entryDate !== undefined) {
      const d = parseDateInput(body.entryDate)
      if (!d) return NextResponse.json({ error: 'Date must be DD/MM/YYYY.' }, { status: 400 })
      if (d > todayIST()) return NextResponse.json({ error: 'Date cannot be in the future.' }, { status: 400 })
      set('entry_date', d, '::date')
    }
    if (body.entryType !== undefined) {
      const t = normalizeType(body.entryType)
      if (!t) return NextResponse.json({ error: 'Type must be Income or Expense.' }, { status: 400 })
      set('entry_type', t)
    }
    if (body.amount !== undefined) {
      const amount = Math.round(Number(body.amount) * 100) / 100
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
        return NextResponse.json({ error: 'Valid positive Amount is required.' }, { status: 400 })
      }
      set('amount', amount)
    }
    if (body.paymentMode !== undefined) {
      const m = normalizeMode(body.paymentMode)
      if (!m) return NextResponse.json({ error: 'Payment Mode must be Cash, Online, or Other.' }, { status: 400 })
      set('payment_mode', m)
    }
    if (body.description !== undefined) set('description', str(body.description, 1000))
    if (body.category !== undefined) set('category', str(body.category, 60))
    if (body.note !== undefined) set('note', str(body.note, 500))
    if (body.gadiNumber !== undefined) set('gadi_number', str(body.gadiNumber, 30).toUpperCase())
    if (body.staffName !== undefined) set('staff_name', str(body.staffName, 120))
    if (body.staffUserId !== undefined) set('staff_user_id', str(body.staffUserId, 64) || null)

    if (sets.length === 0) return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 })

    const before = await snapshotEntry(id)
    if (!before) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })
    if (!canApproveHisab(context)) {
      const after = { ...before, ...next }
      if (sameEntry(before, after)) return NextResponse.json({ error: 'Nothing was changed.' }, { status: 400 })
      await requestHisabChange(context, id, 'update', before, after)
      return NextResponse.json({ success: true, pending: true, message: 'Sent to the Manager. The entry changes after approval.' })
    }
    params.push(id)
    const updated = await prisma.$executeRawUnsafe(
      `UPDATE "daily_accounts" SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = $${params.length}::uuid`,
      ...params
    )
    if (!updated) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })
    await closePendingRequests(id)
    await logHisabChange(id, 'update', context, before, await snapshotEntry(id))

    return NextResponse.json({ success: true, message: 'Hisab entry updated.' })
  } catch (err) {
    console.error('[DailyAccounts PATCH] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : "Internal Server Error" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  return PATCH(req)
}

/** DELETE ?id=<uuid> */
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canEditHisab(context)) return forbidden('delete')

  try {
    await ensureDailyAccountsTable()
    const { searchParams } = new URL(req.url)
    let id = str(searchParams.get('id'), 64)
    if (!id) {
      const body = await req.json().catch(() => ({}))
      id = str(body?.id, 64)
    }
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Entry ID is required.' }, { status: 400 })

    const before = await snapshotEntry(id)
    if (!before) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })
    if (!canApproveHisab(context)) {
      await requestHisabChange(context, id, 'delete', before, null)
      return NextResponse.json({ success: true, pending: true, message: 'Sent to the Manager. The entry is deleted after approval.' })
    }
    const deleted = await prisma.$executeRawUnsafe(`DELETE FROM "daily_accounts" WHERE id = $1::uuid`, id)
    if (!deleted) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })
    await closePendingRequests(id)
    await logHisabChange(id, 'delete', context, before, null)
    return NextResponse.json({ success: true, message: 'Hisab entry deleted.' })
  } catch (err) {
    console.error('[DailyAccounts DELETE] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : "Internal Server Error" }, { status: 500 })
  }
}
