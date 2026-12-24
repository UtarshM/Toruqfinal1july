import { NextResponse } from 'next/server'
import prisma from './prisma'

/** Managers and Admins review "Policy To Be Done" forms of all staff; HR never does. */
export function isPolicyReviewer(role: string | null | undefined): boolean {
  const r = (role || '').toUpperCase()
  return !r.includes('HR') && (r.includes('MANAGER') || r.includes('ADMIN') || r.includes('SUPER'))
}

/** Given to one person in Users: checks, approves and reverts other people's forms, and nothing else of a manager's. */
export const POLICY_APPROVE = 'policy.approve'

export function canApprovePolicies(context: { role: string; permissions: string[] }): boolean {
  return isPolicyReviewer(context.role) || (context.permissions.includes(POLICY_APPROVE) && !context.role.toUpperCase().includes('HR'))
}

/** Fills the Policy Check Form of other people's forms: everyone who approves, and staff given only "Policy Check". */
export function canCheckPolicies(context: { role: string; permissions: string[] }): boolean {
  return canApprovePolicies(context) || (context.permissions.includes('policy.check') && !context.role.toUpperCase().includes('HR'))
}

/**
 * A policy form is only for the staff member who has the lead, and for reviewers. Returns the refusal, or null.
 * `viewOnly` also lets in staff who were given policy approval: they read forms and PDFs but never change them.
 */
export function refusePolicyForm(context: { userId: string; role: string; permissions: string[] }, lead: { assignedTo: string | null }, viewOnly = false) {
  if (lead.assignedTo === context.userId || isPolicyReviewer(context.role) || (viewOnly && canApprovePolicies(context))) return null
  return NextResponse.json({ error: 'This policy form belongs to another staff member. Please ask your manager.' }, { status: 403 })
}

/** Every active Manager and Admin, and staff who were given policy approval. */
export async function getPolicyReviewers() {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true, fullName: true,
      role: { select: { name: true, permissions: { where: { name: POLICY_APPROVE }, select: { name: true } } } },
      permissions: { where: { name: POLICY_APPROVE }, select: { name: true } },
    },
  })
  return users
    .filter((u) => canApprovePolicies({
      role: u.role?.name || '',
      permissions: [...u.permissions, ...(u.role?.permissions || [])].map((p) => p.name),
    }))
    .map((u) => ({ id: u.id, fullName: u.fullName, isManager: !!u.role?.name.toUpperCase().includes('MANAGER') }))
}
