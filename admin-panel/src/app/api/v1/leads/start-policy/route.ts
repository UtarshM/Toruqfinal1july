import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { normalizeVehicleNo } from '@/lib/vehicle-helper'
import { isPolicyReviewer } from '@/lib/policy-reviewers'

/**
 * Opens a "Policy To Be Done" form for a vehicle: returns its lead, or creates one for the caller.
 * Staff may not add leads in general (POST /leads), but a policy form always needs a saved lead.
 */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req, 'leads.view')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await req.json().catch(() => ({}))
    const vehicleNo = normalizeVehicleNo(body.vehicleNo)
    const clientName = String(body.clientName || '').trim()
    const clientPhone = String(body.clientPhone || '').replace(/\D/g, '')
    if (!vehicleNo) return NextResponse.json({ error: 'Please enter a valid vehicle number' }, { status: 400 })
    if (!clientName) return NextResponse.json({ error: 'Please enter the customer name' }, { status: 400 })
    if (clientPhone.length !== 10) return NextResponse.json({ error: 'Please enter a valid 10-digit phone number' }, { status: 400 })

    const matches = await prisma.lead.findMany({
      where: { vehicleNoNormalized: vehicleNo, deletedAt: null, status: { not: 'Trashed' } },
      include: { assignee: { select: { fullName: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    })
    const reviewer = isPolicyReviewer(context.role)
    const mine = matches.find((l) => l.assignedTo === context.userId)
    const lead = mine || (reviewer ? matches[0] : undefined)
    if (lead) return NextResponse.json({ lead })

    const other = matches.find((l) => l.assignedTo)
    if (other) {
      return NextResponse.json(
        { error: `${vehicleNo} is already with ${other.assignee?.fullName || 'another staff member'}. Please ask your manager to assign it to you.` },
        { status: 409 }
      )
    }

    // Nobody has it: take the free lead. Agent contacts are never assigned to staff.
    const free = matches.find((l) => l.existingAgent !== 'Agent')
    if (free) {
      const taken = await prisma.lead.update({ where: { id: free.id }, data: { assignedTo: context.userId } })
      return NextResponse.json({ lead: taken })
    }
    if (matches.length) {
      return NextResponse.json({ error: `${vehicleNo} belongs to an agent. Please ask your manager.` }, { status: 409 })
    }

    const created = await prisma.lead.create({
      data: { clientName, clientPhone, vehicleNo, vehicleNoNormalized: vehicleNo, status: 'interested', assignedTo: context.userId },
    })
    return NextResponse.json({ lead: created }, { status: 201 })
  } catch (err) {
    console.error('[start-policy] Error:', err)
    return NextResponse.json({ error: 'Could not open the policy form. Please try again.' }, { status: 500 })
  }
}
