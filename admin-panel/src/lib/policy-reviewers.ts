import prisma from './prisma'

/** Managers and Admins review "Policy To Be Done" forms of all staff; HR never does. */
export function isPolicyReviewer(role: string | null | undefined): boolean {
  const r = (role || '').toUpperCase()
  return !r.includes('HR') && (r.includes('MANAGER') || r.includes('ADMIN') || r.includes('SUPER'))
}

/** Every active Manager and Admin. */
export async function getPolicyReviewers() {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, fullName: true, role: { select: { name: true } } },
  })
  return users
    .filter((u) => isPolicyReviewer(u.role?.name))
    .map((u) => ({ id: u.id, fullName: u.fullName, isManager: !!u.role?.name.toUpperCase().includes('MANAGER') }))
}
