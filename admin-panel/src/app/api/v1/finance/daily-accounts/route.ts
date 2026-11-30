import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'

let tableEnsured = false
async function ensureDailyAccountsTable() {
  if (tableEnsured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "daily_accounts" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "gadi_number" TEXT NOT NULL,
      "note" TEXT DEFAULT '',
      "description" TEXT DEFAULT '',
      "amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "payment_mode" TEXT NOT NULL,
      "created_by" TEXT NOT NULL,
      "created_by_name" TEXT DEFAULT '',
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "daily_accounts_created_at_idx" ON "daily_accounts"("created_at" DESC)`
  ).catch(() => {})
  tableEnsured = true
}

function canViewOrEditDailyAccounts(context: { role: string; email?: string | null }) {
  const roleUpper = (context.role || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    (context.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isAccountant =
    roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE')
  return isSuperAdmin || isManager || isAccountant
}

const VALID_MODES = ['Online', 'Cash', 'Check'] as const

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Strict privacy: Only Super Admin, Manager, and Accountant can view/read
  if (!canViewOrEditDailyAccounts(context)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Super Admin, Manager, and Accountant can view Daily Accounts.' },
      { status: 403 }
    )
  }

  try {
    await ensureDailyAccountsTable()
    const { searchParams } = new URL(req.url)
    const mode = searchParams.get('mode')
    const search = (searchParams.get('search') || '').trim().toLowerCase()

    const rows: any[] = await prisma.$queryRawUnsafe(`
      SELECT
        id::text,
        gadi_number AS "gadiNumber",
        note,
        description,
        amount::float8 AS amount,
        payment_mode AS "paymentMode",
        created_by AS "createdBy",
        created_by_name AS "createdByName",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM "daily_accounts"
      ORDER BY created_at DESC
      LIMIT 300
    `)

    const filtered = rows.filter((r) => {
      if (mode && mode !== 'ALL' && r.paymentMode !== mode) return false
      if (!search) return true
      return (
        (r.gadiNumber || '').toLowerCase().includes(search) ||
        (r.note || '').toLowerCase().includes(search) ||
        (r.description || '').toLowerCase().includes(search) ||
        (r.createdByName || '').toLowerCase().includes(search)
      )
    })

    const totals = filtered.reduce(
      (acc, r) => {
        const amt = Number(r.amount) || 0
        acc.total += amt
        if (r.paymentMode === 'Online') acc.online += amt
        else if (r.paymentMode === 'Cash') acc.cash += amt
        else if (r.paymentMode === 'Check') acc.check += amt
        return acc
      },
      { total: 0, online: 0, cash: 0, check: 0 }
    )

    return NextResponse.json({ items: filtered, totals })
  } catch (err: any) {
    console.error('[DailyAccounts GET] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureDailyAccountsTable()
    const body = await req.json()
    const gadiNumber = String(body.gadiNumber || '').trim().toUpperCase()
    const note = String(body.note || '').trim()
    const description = String(body.description || '').trim()
    const amount = Number(body.amount)
    const paymentMode = String(body.paymentMode || '').trim()

    if (!gadiNumber) {
      return NextResponse.json({ error: 'Gadi Number is required.' }, { status: 400 })
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Valid positive Amount is required.' }, { status: 400 })
    }
    if (!VALID_MODES.includes(paymentMode as any)) {
      return NextResponse.json({ error: 'Payment Mode must be Online, Cash, or Check.' }, { status: 400 })
    }

    const userRecord = await prisma.user.findUnique({
      where: { id: context.userId },
      select: { fullName: true, email: true },
    }).catch(() => null)

    const createdByName = userRecord?.fullName || context.email || 'Staff'

    const inserted: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO "daily_accounts" (gadi_number, note, description, amount, payment_mode, created_by, created_by_name)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id::text
      `,
      gadiNumber,
      note,
      description,
      amount,
      paymentMode,
      context.userId,
      createdByName
    )

    return NextResponse.json({
      success: true,
      id: inserted?.[0]?.id,
      message: 'Daily account entry submitted successfully.',
    })
  } catch (err: any) {
    console.error('[DailyAccounts POST] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Strict privacy: Only Super Admin, Manager, and Accountant can edit
  if (!canViewOrEditDailyAccounts(context)) {
    return NextResponse.json(
      { error: 'Forbidden: Only Super Admin, Manager, and Accountant can edit Daily Accounts.' },
      { status: 403 }
    )
  }

  try {
    await ensureDailyAccountsTable()
    const body = await req.json()
    const id = String(body.id || '').trim()
    const gadiNumber = String(body.gadiNumber || '').trim().toUpperCase()
    const note = String(body.note || '').trim()
    const description = String(body.description || '').trim()
    const amount = Number(body.amount)
    const paymentMode = String(body.paymentMode || '').trim()

    if (!id) return NextResponse.json({ error: 'Entry ID is required.' }, { status: 400 })
    if (!gadiNumber) return NextResponse.json({ error: 'Gadi Number is required.' }, { status: 400 })
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Valid positive Amount is required.' }, { status: 400 })
    }
    if (!VALID_MODES.includes(paymentMode as any)) {
      return NextResponse.json({ error: 'Payment Mode must be Online, Cash, or Check.' }, { status: 400 })
    }

    await prisma.$executeRawUnsafe(
      `
      UPDATE "daily_accounts"
      SET gadi_number = $1,
          note = $2,
          description = $3,
          amount = $4,
          payment_mode = $5,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $6::uuid
      `,
      gadiNumber,
      note,
      description,
      amount,
      paymentMode,
      id
    )

    return NextResponse.json({ success: true, message: 'Daily account entry updated.' })
  } catch (err: any) {
    console.error('[DailyAccounts PATCH] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}
