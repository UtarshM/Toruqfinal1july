import { NextResponse } from 'next/server'
import prisma from './prisma'

/** Managers and Admins review "Policy To Be Done" forms of all staff; HR never does. */
export function isPolicyReviewer(role: string | null | undefined): boolean {
  const r = (role || '').toUpperCase()
  return !r.includes('HR') && (r.includes('MANAGER') || r.includes('ADMIN') || r.includes('SUPER'))
}

/** A policy form is only for the staff member who has the lead, and for reviewers. Returns the refusal, or null. */
export function refusePolicyForm(context: { userId: string; role: string }, lead: { assignedTo: string | null }) {
  if (lead.assignedTo === context.userId || isPolicyReviewer(context.role)) return null
  return NextResponse.json({ error: 'This policy form belongs to another staff member. Please ask your manager.' }, { status: 403 })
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
