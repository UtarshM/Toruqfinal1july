import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { can } from '@/lib/access'
import { ensureDailyAccountsTable, canAddHisab, canViewOrEditDailyAccounts } from '../shared'

/**
 * Hisab categories. Everyone who can see Hisab or add to it gets the list (for the drop-down);
 * Admin, Manager and staff given "Hisab categories" create, rename and remove them.
 * Removing only hides a category: old entries keep their category name.
 */
type Row = { id: string; name: string; type: string; active: boolean; createdByName: string; createdAt: string }

const TYPES = ['INCOME', 'EXPENSE', 'BOTH']
const normType = (v: unknown) => {
  const t = String(v ?? 'BOTH').trim().toUpperCase()
  return TYPES.includes(t) ? t : null
}
const cleanName = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
const noRight = () => NextResponse.json({ error: 'Only Admin and Manager can change Hisab categories.' }, { status: 403 })
const fail = (e: unknown) => {
  const msg = e instanceof Error ? e.message : 'Internal Server Error'
  if (/hisab_categories_name_uq|unique|23505|already exists/i.test(msg)) {
    return NextResponse.json({ error: 'A category with this name already exists.' }, { status: 409 })
  }
  console.error('[HisabCategories]', e)
  return NextResponse.json({ error: msg }, { status: 500 })
}

async function list(all: boolean) {
  return prisma.$queryRawUnsafe<Row[]>(
    `SELECT id::text, name, type, active, COALESCE(created_by_name,'') AS "createdByName", created_at AS "createdAt"
       FROM "hisab_categories" ${all ? '' : 'WHERE active'} ORDER BY active DESC, LOWER(name)`
  )
}

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const canManage = can(context, 'hisab.categories')
  if (!canViewOrEditDailyAccounts(context) && !canAddHisab(context) && !canManage) {
    return NextResponse.json({ error: 'You do not have access to Hisab.' }, { status: 403 })
  }
  try {
    await ensureDailyAccountsTable()
    const all = new URL(req.url).searchParams.get('all') === '1' && canManage
    return NextResponse.json({ items: await list(all), canManage })
  } catch (e) {
    return fail(e)
  }
}

/** POST { name, type } — type is INCOME, EXPENSE or BOTH. */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!can(context, 'hisab.categories')) return noRight()
  try {
    await ensureDailyAccountsTable()
    const body = await req.json().catch(() => ({}))
    const name = cleanName(body.name)
    const type = normType(body.type)
    if (!name) return NextResponse.json({ error: 'Enter a category name.' }, { status: 400 })
    if (!type) return NextResponse.json({ error: 'Type must be Income, Expense or Both.' }, { status: 400 })
    const u = await prisma.user.findUnique({ where: { id: context.userId }, select: { fullName: true } }).catch(() => null)
    // A removed category with the same name comes back instead of making a second one
    const back = await prisma.$executeRawUnsafe(
      `UPDATE "hisab_categories" SET active = true, type = $2, name = $1, updated_at = NOW()
        WHERE LOWER(name) = LOWER($1) AND NOT active`,
      name,
      type
    )
    if (!back) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "hisab_categories" (name, type, created_by, created_by_name) VALUES ($1, $2, $3, $4)`,
        name,
        type,
        context.userId,
        u?.fullName || context.email || 'Staff'
      )
    }
    return NextResponse.json({ success: true, items: await list(true) })
  } catch (e) {
    return fail(e)
  }
}

/** PATCH { id, name?, type?, active? } — rename, change type, remove (active false) or bring back. */
export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!can(context, 'hisab.categories')) return noRight()
  try {
    await ensureDailyAccountsTable()
    const body = await req.json().catch(() => ({}))
    const id = String(body.id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Category id is required.' }, { status: 400 })
    const sets: string[] = []
    const params: unknown[] = []
    if (body.name !== undefined) {
      const name = cleanName(body.name)
      if (!name) return NextResponse.json({ error: 'Enter a category name.' }, { status: 400 })
      params.push(name)
      sets.push(`name = $${params.length}`)
    }
    if (body.type !== undefined) {
      const type = normType(body.type)
      if (!type) return NextResponse.json({ error: 'Type must be Income, Expense or Both.' }, { status: 400 })
      params.push(type)
      sets.push(`type = $${params.length}`)
    }
    if (body.active !== undefined) {
      params.push(!!body.active)
      sets.push(`active = $${params.length}`)
    }
    if (!sets.length) return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 })
    params.push(id)
    const n = await prisma.$executeRawUnsafe(
      `UPDATE "hisab_categories" SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length}::uuid`,
      ...params
    )
    if (!n) return NextResponse.json({ error: 'Category not found.' }, { status: 404 })
    return NextResponse.json({ success: true, items: await list(true) })
  } catch (e) {
    return fail(e)
  }
}
