import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { lockedMessage } from '@/lib/hr-payroll'

export const dynamic = 'force-dynamic'

const VALID_CODES = new Set(['FD', 'HD', 'A', 'L1', 'HDL1', 'HD/HDL1', 'WO', 'H'])

export async function POST(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const ctx = auth.context

    const roleUpper = (ctx.role || '').toUpperCase()
    const canAdjust =
      roleUpper.includes('SUPER') ||
      roleUpper.includes('ADMIN') ||
      roleUpper.includes('HR') ||
      roleUpper.includes('MANAGER')

    if (!canAdjust) {
      return NextResponse.json(
        { error: 'Only HR, Manager, or Super Admin can adjust attendance.' },
        { status: 403 }
      )
    }

    const body = await req.json()
    const adjustments: Array<{ userId: string; date: string; status: string; notes?: string }> =
      Array.isArray(body?.adjustments) ? body.adjustments : []

    if (adjustments.length === 0) {
      return NextResponse.json({ error: 'No adjustments provided.' }, { status: 400 })
    }

    for (const adj of adjustments) {
      const msg = adj?.date ? await lockedMessage(String(adj.date)) : null
      if (msg) return NextResponse.json({ error: msg }, { status: 409 })
    }

    const results: any[] = []
    for (const adj of adjustments) {
      const code = (adj.status || '').toUpperCase().trim()
      if (!adj.userId || !adj.date || !VALID_CODES.has(code)) continue

      const dateObj = new Date(`${adj.date}T00:00:00.000Z`)
      if (isNaN(dateObj.getTime())) continue

      const record = await prisma.attendance.upsert({
        where: {
          userId_date: {
            userId: adj.userId,
            date: dateObj,
          },
        },
        update: {
          status: code,
          notes: `[MANUAL] Adjusted by ${ctx.fullName || ctx.email}${adj.notes ? ` — ${adj.notes}` : ''}`,
        },
        create: {
          userId: adj.userId,
          date: dateObj,
          status: code,
          notes: `[MANUAL] Adjusted by ${ctx.fullName || ctx.email}${adj.notes ? ` — ${adj.notes}` : ''}`,
        },
      })
      results.push(record)
    }

    if (results.length === 0) {
      return NextResponse.json(
        { error: 'Nothing saved. Use a valid date and one of: FD, HD, A, WO, L1, H.' },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      updatedCount: results.length,
      skipped: adjustments.length - results.length,
    })
  } catch (err: any) {
    console.error('Bulk attendance adjustment error:', err)
    return NextResponse.json(
      { error: 'Failed to save attendance adjustments', details: err.message },
      { status: 500 }
    )
  }
}
