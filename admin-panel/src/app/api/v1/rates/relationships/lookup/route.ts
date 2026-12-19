import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canSeeRateMargins } from '@/lib/rate-privacy'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canSeeRateMargins(context)) {
    return NextResponse.json({ error: 'Profit and margin are visible to Admin only. Use /rates/quote.' }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const companyId = searchParams.get('companyId')
    const categoryId = searchParams.get('categoryId')

    if (!companyId) {
      return NextResponse.json({ error: 'companyId is required' }, { status: 400 })
    }

    const where: any = {
      companyId,
      status: 1 // Must be active
    }
    if (categoryId) {
      where.categoryId = categoryId
    }

    const relation = await prisma.quotationRelationship.findFirst({
      where,
      orderBy: { updatedAt: 'desc' }
    })

    if (relation) {
      return NextResponse.json({
        qtr_percentage: parseFloat(relation.percentage.toString()),
        qtr_profit: parseFloat(relation.profit.toString()),
        qtr_remarks: (relation as any).remarks || ''
      })
    }

    return NextResponse.json({
      qtr_percentage: 0,
      qtr_profit: 0,
      qtr_remarks: ''
    })
  } catch (err) {
    console.error('Relationship lookup GET error:', err)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
