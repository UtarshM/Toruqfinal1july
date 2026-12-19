import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { canSeeRateMargins, computeApprovedRate } from '@/lib/rate-privacy'

export const dynamic = 'force-dynamic'

/**
 * POST /rates/quote — { companyId, categoryId?, netPremium, totalPremium }
 *  -> { rate, benefit, found, remarks, percentage?, profit? }  (percentage/profit only for Super Admin / Admin)
 * Calculates the Approved Rate on the server so profit and margin % never reach other users.
 */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const b = await req.json().catch(() => ({}))
    const companyId = String(b.companyId || '')
    const categoryId = b.categoryId ? String(b.categoryId) : null
    const net = Number(b.netPremium)
    const total = Number(b.totalPremium)
    if (!/^[0-9a-f-]{36}$/i.test(companyId)) return NextResponse.json({ error: 'companyId is required' }, { status: 400 })
    if (categoryId && !/^[0-9a-f-]{36}$/i.test(categoryId)) return NextResponse.json({ error: 'Invalid categoryId' }, { status: 400 })

    const rel = await prisma.quotationRelationship.findFirst({
      where: { companyId, status: 1, ...(categoryId ? { categoryId } : {}), company: { status: 1 } },
      orderBy: { updatedAt: 'desc' },
    })
    if (!rel) return NextResponse.json({ found: false, rate: null, benefit: null, remarks: '' })

    const pct = parseFloat(rel.percentage.toString())
    const profit = parseFloat(rel.profit.toString())
    const calc = computeApprovedRate(net, total, pct, profit)
    return NextResponse.json({
      found: true,
      rate: calc?.rate ?? null,
      benefit: calc?.benefit ?? null,
      remarks: (rel as any).remarks || '',
      ...(canSeeRateMargins(context) ? { percentage: pct, profit } : {}),
    })
  } catch (err) {
    console.error('[rates quote]', err)
    return NextResponse.json({ error: 'Failed to calculate rate' }, { status: 500 })
  }
}
