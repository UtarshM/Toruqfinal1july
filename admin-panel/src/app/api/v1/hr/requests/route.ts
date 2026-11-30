import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'

let tableEnsured = false
async function ensureHrRequestsTable() {
  if (tableEnsured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "hr_requests" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "user_id" TEXT NOT NULL,
      "user_name" TEXT DEFAULT '',
      "request_type" TEXT NOT NULL,
      "category" TEXT DEFAULT '',
      "title" TEXT DEFAULT '',
      "phone" TEXT DEFAULT '',
      "quantity" TEXT DEFAULT '',
      "description" TEXT DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'pending',
      "hr_remark" TEXT DEFAULT '',
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "hr_requests_type_idx" ON "hr_requests"("request_type", "created_at" DESC)`
  ).catch(() => {})
  tableEnsured = true
}

function canViewOrManageHrRequests(context: { role: string; email?: string | null }) {
  const roleUpper = (context.role || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    (context.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isHr = roleUpper.includes('HR')
  return isSuperAdmin || isManager || isHr
}

const VALID_TYPES = ['maintenance', 'stationery', 'referral'] as const

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Strictly visible ONLY to HR, Manager, and Super Admin
  if (!canViewOrManageHrRequests(context)) {
    return NextResponse.json(
      { error: 'Forbidden: Only HR, Manager, and Super Admin can view submitted requests.' },
      { status: 403 }
    )
  }

  try {
    await ensureHrRequestsTable()
    const { searchParams } = new URL(req.url)
    const requestType = searchParams.get('type')

    const rows: any[] = await prisma.$queryRawUnsafe(`
      SELECT id::text, user_id AS "userId", user_name AS "userName",
             request_type AS "requestType", category, title, phone, quantity,
             description, status, hr_remark AS "hrRemark",
             created_at AS "createdAt", updated_at AS "updatedAt"
      FROM "hr_requests"
      ORDER BY created_at DESC
      LIMIT 300
    `)

    const items =
      requestType && requestType !== 'ALL'
        ? rows.filter((r) => r.requestType === requestType)
        : rows

    return NextResponse.json({ items })
  } catch (err: any) {
    console.error('[HR Requests GET] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    await ensureHrRequestsTable()
    const body = await req.json()
    const requestType = String(body.requestType || '').trim()
    const category = String(body.category || '').trim()
    const title = String(body.title || '').trim()
    const phone = String(body.phone || '').trim()
    const quantity = String(body.quantity || '').trim()
    const description = String(body.description || '').trim()

    if (!VALID_TYPES.includes(requestType as any)) {
      return NextResponse.json({ error: 'Invalid request type.' }, { status: 400 })
    }
    if (requestType === 'maintenance' && !category) {
      return NextResponse.json({ error: 'Please select a maintenance/safai issue.' }, { status: 400 })
    }
    if (requestType === 'stationery' && !title) {
      return NextResponse.json({ error: 'Please specify the stationery or equipment item.' }, { status: 400 })
    }
    if (requestType === 'referral' && (!title || !phone)) {
      return NextResponse.json({ error: 'Candidate name and phone number are required.' }, { status: 400 })
    }

    const userRecord = await prisma.user
      .findUnique({ where: { id: context.userId }, select: { fullName: true } })
      .catch(() => null)
    const userName = userRecord?.fullName || context.email || 'Staff'

    const inserted: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO "hr_requests" (user_id, user_name, request_type, category, title, phone, quantity, description)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id::text
      `,
      context.userId,
      userName,
      requestType,
      category,
      title,
      phone,
      quantity,
      description
    )

    return NextResponse.json({
      success: true,
      id: inserted?.[0]?.id,
      message: 'Your request has been sent to HR, Manager & Super Admin.',
    })
  } catch (err: any) {
    console.error('[HR Requests POST] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!canViewOrManageHrRequests(context)) {
    return NextResponse.json(
      { error: 'Forbidden: Only HR, Manager, and Super Admin can update requests.' },
      { status: 403 }
    )
  }

  try {
    await ensureHrRequestsTable()
    const body = await req.json()
    const id = String(body.id || '').trim()
    const status = String(body.status || 'in_progress').trim()
    const hrRemark = String(body.hrRemark || '').trim()

    if (!id) return NextResponse.json({ error: 'Request ID is required.' }, { status: 400 })

    await prisma.$executeRawUnsafe(
      `
      UPDATE "hr_requests"
      SET status = $1,
          hr_remark = $2,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $3::uuid
      `,
      status,
      hrRemark,
      id
    )

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[HR Requests PATCH] Error:', err)
    return NextResponse.json({ error: err?.message || 'Internal Server Error' }, { status: 500 })
  }
}
