import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables } from '@/lib/hr-payroll'
import { roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

// GET /hr/payroll-groups -> { items:[{id,name,payType,description,employees}] }
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensurePayrollTables()
    const items = await prisma.$queryRawUnsafe<any[]>(
      `SELECT g.id::text AS id, g.name, g.pay_type AS "payType", g.description,
              (SELECT COUNT(*)::int FROM hr_salary_structures s WHERE s.group_id = g.id) AS employees
         FROM hr_payroll_groups g ORDER BY g.name`
    )
    return NextResponse.json({ items })
  } catch (err) {
    console.error('[payroll-groups GET]', err)
    return NextResponse.json({ error: 'Failed to load groups' }, { status: 500 })
  }
}

// POST /hr/payroll-groups — create / update { id?, name, payType: 'monthly'|'hourly', description } (Super Admin / HR)
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage payroll groups' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const b = await req.json()
    const name = String(b.name || '').trim()
    const payType = b.payType === 'hourly' ? 'hourly' : 'monthly'
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    if (b.id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id))) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
      await prisma.$executeRawUnsafe(`UPDATE hr_payroll_groups SET name=$2, pay_type=$3, description=$4 WHERE id=$1::uuid`, String(b.id), name, payType, String(b.description || ''))
    } else {
      await prisma.$executeRawUnsafe(`INSERT INTO hr_payroll_groups (name, pay_type, description) VALUES ($1,$2,$3)`, name, payType, String(b.description || ''))
    }
    return NextResponse.json({ success: true })
  } catch (err: any) {
    if (String(err?.message || '').includes('unique')) return NextResponse.json({ error: 'A group with this name exists' }, { status: 409 })
    console.error('[payroll-groups POST]', err)
    return NextResponse.json({ error: 'Failed to save group' }, { status: 500 })
  }
}
