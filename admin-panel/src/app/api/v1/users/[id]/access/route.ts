import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { invalidateAuthCache, validateAuth } from '@/lib/auth-guard'
import { ACCESS, ACCESS_KEYS, canGiveAccess, ensureAccess, givableRights, isTopAdmin, roleRights } from '@/lib/access'

export const dynamic = 'force-dynamic'

async function loadTarget(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, fullName: true, email: true, role: { select: { name: true } }, permissions: { select: { id: true, name: true } } },
  })
}

/** GET → this person's rights: from role, given, and which ones the signed-in person may change */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canGiveAccess(context)) return NextResponse.json({ error: 'Only Admin and Manager can give access.' }, { status: 403 })

  const { id } = await params
  await ensureAccess()
  const target = await loadTarget(id)
  if (!target) return NextResponse.json({ error: 'Staff member not found' }, { status: 404 })

  const targetIsAdmin = isTopAdmin({ role: target.role?.name, email: target.email })
  const fromRole = new Set(roleRights(target.role?.name))
  const given = new Set(target.permissions.map((p) => p.name).filter((n) => ACCESS_KEYS.has(n)))
  const mayGive = givableRights(context)
  const locked = targetIsAdmin || id === context.userId

  const log = await prisma.$queryRawUnsafe<any[]>(
    `SELECT at, by_name, right_key, action FROM access_log WHERE user_id = $1 ORDER BY at DESC LIMIT 50`, id,
  )

  return NextResponse.json({
    user: { id: target.id, fullName: target.fullName, role: target.role?.name || 'Staff', isAdmin: targetIsAdmin },
    note: targetIsAdmin ? 'Admin has every right.' : id === context.userId ? 'You cannot change your own access.' : '',
    rights: ACCESS.map((a) => ({
      key: a.key, group: a.group, label: a.label, hint: a.hint,
      fromRole: targetIsAdmin || fromRole.has(a.key),
      given: given.has(a.key),
      canChange: !locked && !fromRole.has(a.key) && mayGive.has(a.key),
    })),
    log: log.map((l) => ({ at: l.at, by: l.by_name, right: ACCESS.find((a) => a.key === l.right_key)?.label || l.right_key, action: l.action })),
  })
}

/** PUT { keys: string[] } → the rights given to this person (rights from their role are not stored) */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canGiveAccess(context)) return NextResponse.json({ error: 'Only Admin and Manager can give access.' }, { status: 403 })

  const { id } = await params
  if (id === context.userId) return NextResponse.json({ error: 'You cannot change your own access.' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  if (!Array.isArray(body?.keys) || body.keys.some((k: unknown) => typeof k !== 'string' || !ACCESS_KEYS.has(k))) {
    return NextResponse.json({ error: 'keys must be a list of access rights' }, { status: 400 })
  }

  await ensureAccess()
  const target = await loadTarget(id)
  if (!target) return NextResponse.json({ error: 'Staff member not found' }, { status: 404 })
  if (isTopAdmin({ role: target.role?.name, email: target.email })) {
    return NextResponse.json({ error: 'Admin already has every right.' }, { status: 400 })
  }

  const fromRole = new Set(roleRights(target.role?.name))
  const wanted = new Set<string>((body.keys as string[]).filter((k) => !fromRole.has(k)))
  const had = new Set(target.permissions.map((p) => p.name).filter((n) => ACCESS_KEYS.has(n)))
  const add = [...wanted].filter((k) => !had.has(k))
  const remove = [...had].filter((k) => !wanted.has(k))

  const mayGive = givableRights(context)
  const refused = [...add, ...remove].filter((k) => !mayGive.has(k))
  if (refused.length) {
    const names = refused.map((k) => ACCESS.find((a) => a.key === k)?.label || k).join(', ')
    return NextResponse.json({ error: `You can only give rights you have yourself. Not allowed: ${names}` }, { status: 403 })
  }
  if (!add.length && !remove.length) return NextResponse.json({ success: true, changed: 0 })

  const perms = await prisma.permission.findMany({ where: { name: { in: [...add, ...remove] } }, select: { id: true, name: true } })
  const idOf = new Map(perms.map((p) => [p.name, p.id]))
  await prisma.user.update({
    where: { id },
    data: {
      permissions: {
        connect: add.map((k) => ({ id: idOf.get(k)! })),
        disconnect: remove.map((k) => ({ id: idOf.get(k)! })),
      },
    },
  })
  invalidateAuthCache(id)

  const byName = context.fullName || context.name || context.email
  const rows = [...add.map((k) => [k, 'GIVE']), ...remove.map((k) => [k, 'TAKE'])]
  for (const [k, action] of rows) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO access_log (by_id, by_name, user_id, user_name, right_key, action) VALUES ($1, $2, $3, $4, $5, $6)`,
      context.userId, byName, id, target.fullName || target.email, k, action,
    )
  }
  return NextResponse.json({ success: true, changed: rows.length, added: add, removed: remove })
}
