import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ACCESS, canGiveAccess, ensureAccess } from '@/lib/access'

export const dynamic = 'force-dynamic'

/** GET → every access right, which roles have it, and the latest access changes (Admin and Manager) */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canGiveAccess(context)) return NextResponse.json({ error: 'Only Admin and Manager can see access.' }, { status: 403 })

  await ensureAccess()
  const [log, given] = await Promise.all([
    prisma.$queryRawUnsafe<any[]>(`SELECT at, by_name, user_name, right_key, action FROM access_log ORDER BY at DESC LIMIT 200`),
    prisma.user.findMany({
      where: { permissions: { some: { name: { in: ACCESS.map((a) => a.key) } } } },
      select: { id: true, fullName: true, role: { select: { name: true } }, permissions: { select: { name: true } } },
    }),
  ])
  const label = (k: string) => ACCESS.find((a) => a.key === k)?.label || k
  return NextResponse.json({
    rights: ACCESS.map(({ bundle: _b, ...a }) => a),
    given: given.map((u) => ({
      id: u.id, fullName: u.fullName, role: u.role?.name || 'Staff',
      rights: u.permissions.map((p) => p.name).filter((n) => ACCESS.some((a) => a.key === n)).map(label),
    })),
    log: log.map((l) => ({ at: l.at, by: l.by_name, user: l.user_name, right: label(l.right_key), action: l.action })),
  })
}
