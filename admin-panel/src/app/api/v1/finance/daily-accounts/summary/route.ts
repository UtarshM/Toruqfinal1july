import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import {
  ensureDailyAccountsTable,
  canViewOrEditDailyAccounts,
  todayIST,
  parseDateParam,
  MODE_BUCKET_SQL,
  KIND_SQL,
} from '../shared'

type Bucket = { cash: number; online: number; other: number; total: number }
const empty = (): Bucket => ({ cash: 0, online: 0, other: 0, total: 0 })
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * GET /api/v1/finance/daily-accounts/summary?date=YYYY-MM-DD
 * Opening = all income − expense before `date` (carried forward), split by mode.
 * Income / expense = that day's totals. Closing = opening + income − expense.
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canViewOrEditDailyAccounts(context)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    await ensureDailyAccountsTable()
    const { searchParams } = new URL(req.url)
    const rawDate = searchParams.get('date')
    const date = rawDate ? parseDateParam(rawDate) : todayIST()
    if (!date) return NextResponse.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 })

    const rows = await prisma.$queryRawUnsafe<{ bucket: string; kind: string; mode: string; total: number }[]>(
      `
      SELECT
        CASE WHEN entry_date < $1::date THEN 'opening' ELSE 'day' END AS bucket,
        ${KIND_SQL} AS kind,
        ${MODE_BUCKET_SQL} AS mode,
        COALESCE(SUM(amount), 0)::float8 AS total
      FROM "daily_accounts"
      WHERE entry_date <= $1::date
      GROUP BY 1, 2, 3
      `,
      date
    )

    const opening = empty()
    const income = empty()
    const expense = empty()
    for (const row of rows) {
      const mode = row.mode as 'cash' | 'online' | 'other'
      const amt = Number(row.total) || 0
      if (row.bucket === 'opening') {
        opening[mode] += row.kind === 'expense' ? -amt : amt
      } else if (row.kind === 'expense') {
        expense[mode] += amt
      } else {
        income[mode] += amt
      }
    }
    const closing = empty()
    for (const b of [opening, income, expense]) {
      b.cash = r2(b.cash)
      b.online = r2(b.online)
      b.other = r2(b.other)
      b.total = r2(b.cash + b.online + b.other)
    }
    closing.cash = r2(opening.cash + income.cash - expense.cash)
    closing.online = r2(opening.online + income.online - expense.online)
    closing.other = r2(opening.other + income.other - expense.other)
    closing.total = r2(closing.cash + closing.online + closing.other)

    return NextResponse.json({ date, opening, income, expense, closing })
  } catch (err) {
    console.error('[DailyAccounts Summary] Error:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : "Internal Server Error" }, { status: 500 })
  }
}
