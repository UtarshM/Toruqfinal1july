import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { claimData, claimScope, isAdminOrManager, CLAIM_FILE_FIELDS } from '@/lib/claims'
import { FileError } from '@/lib/private-files'
import { logActivity } from '@/lib/activity-logger'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { error, context } = await validateAuth(req, 'claims.view')
  if (error) return error

  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')
    const vehicleCategory = searchParams.get('vehicleCategory')
    const claimCoverageType = searchParams.get('claimCoverageType')
    const search = searchParams.get('search')
    
    // RBAC: executives see their own claims, managers their team's
    const where: any = context ? await claimScope(context) : {}

    if (status && status !== 'all') {
      where.status = status
    }

    if (vehicleCategory && vehicleCategory !== 'all') {
      where.vehicleCategory = vehicleCategory
    }

    if (claimCoverageType && claimCoverageType !== 'all') {
      where.claimCoverageType = claimCoverageType
    }

    if (search && search.trim()) {
      const s = search.trim()
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { vehicleNumber: { contains: s, mode: 'insensitive' } },
            { claimNumber: { contains: s, mode: 'insensitive' } },
            { customerName: { contains: s, mode: 'insensitive' } },
            { contactPersonName: { contains: s, mode: 'insensitive' } },
            { contactPersonMobile: { contains: s, mode: 'insensitive' } },
            { policyNumber: { contains: s, mode: 'insensitive' } },
            { insuranceCompany: { contains: s, mode: 'insensitive' } },
            { surveyorName: { contains: s, mode: 'insensitive' } },
            { garageNameAddress: { contains: s, mode: 'insensitive' } },
            { email: { contains: s, mode: 'insensitive' } }
          ]
        }
      ]
    }

    const claims = await prisma.claim.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        lead: { select: { clientName: true, vehicleNo: true } },
        policy: { select: { policyNumber: true, provider: true } },
        assignee: { select: { fullName: true, email: true } }
      }
    })

    return NextResponse.json(claims)
  } catch (error) {
    console.error('Claims GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

/** FileError carries a message meant for the user; anything else is a server fault. */
function failure(where: string, error: any) {
  if (error instanceof FileError) return NextResponse.json({ error: error.message }, { status: error.status })
  console.error(`Claim ${where} Error:`, error)
  return NextResponse.json({ error: 'Could not save the claim. Please try again.' }, { status: 500 })
}

export async function POST(req: NextRequest) {
  const { error, context } = await validateAuth(req, 'claims.create')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await req.json()

    // Link the policy (and its lead) when one is chosen or the number matches
    const policyId = body.policyId || body.policy_id
    const policyNumber = String(body.policyNumber || '').trim()
    const policy = policyId
      ? await prisma.policy.findUnique({ where: { id: policyId }, include: { lead: true } })
      : policyNumber
        ? await prisma.policy.findFirst({ where: { policyNumber }, include: { lead: true } })
        : null
    const link = {
      policyId: policy?.id,
      leadId: policy?.leadId || body.leadId || undefined,
      policyNumber: policy?.policyNumber || policyNumber || null,
    }

    // App versions from before the 24-question form send only a policy, an amount and a date.
    // Safe to remove once every phone has updated.
    if (!('vehicleRegNumber' in body)) {
      if (!policy) return NextResponse.json({ error: 'Please update the app to file a claim.' }, { status: 400 })
      const amount = Number(body.claimAmount) || null
      const incidentDate = body.incident_date ? new Date(body.incident_date) : null
      const old = await prisma.claim.create({
        data: {
          ...link,
          assignedTo: context.userId,
          customerName: body.customerName || policy.lead?.clientName || 'Customer',
          vehicleNumber: body.vehicleNumber || policy.lead?.vehicleNo || null,
          claimType: body.claimType || 'OD',
          claimAmount: amount,
          estimatedLoss: amount,
          incidentDate,
          accidentDate: incidentDate,
          email: context.email,
        }
      })
      return NextResponse.json(old)
    }

    const data = await claimData({ ...body, status: 'filed' }, null, context.userId)
    const assignedTo = isAdminOrManager(context) && body.assignedTo ? body.assignedTo : context.userId
    const claim = await prisma.claim.create({
      data: { ...data, ...link, assignedTo, email: data.email || context.email } as any
    })
    logActivity(context.userId, 'create', 'claim', claim.id, { vehicleNumber: claim.vehicleNumber })
    return NextResponse.json(claim)
  } catch (error: any) {
    return failure('POST', error)
  }
}

export async function PATCH(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id, ...updates } = await req.json()
    if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 })

    const existing = await prisma.claim.findFirst({ where: { AND: [{ id }, await claimScope(context)] } })
    if (!existing) return NextResponse.json({ error: 'Claim not found' }, { status: 404 })

    // Staff who file a claim can complete it later without the wider edit permission
    const can = (p: string) => isAdminOrManager(context) || context.permissions.includes(p)
    const ownClaim = existing.assignedTo === context.userId && can('claims.create')
    const keys = Object.keys(updates)
    const allowed = keys.every((k) =>
      k === 'status'
        ? can('claims.update_status') || can('claims.edit')
        : can('claims.edit') || ownClaim || (k in CLAIM_FILE_FIELDS && can('claims.upload_documents'))
    )
    if (!allowed) return NextResponse.json({ error: 'You do not have permission to change this claim.' }, { status: 403 })

    const data = await claimData(updates, existing, context.userId)
    if (!Object.keys(data).length) return NextResponse.json(existing)
    const claim = await prisma.claim.update({ where: { id }, data })
    logActivity(context.userId, 'update', 'claim', id, { fields: Object.keys(data) })
    return NextResponse.json(claim)
  } catch (error: any) {
    return failure('PATCH', error)
  }
}

export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req, 'claims.delete')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')

    if (!id) return NextResponse.json({ error: 'Missing Claim ID' }, { status: 400 })

    const { count } = await prisma.claim.deleteMany({ where: { AND: [{ id }, await claimScope(context)] } })
    if (!count) return NextResponse.json({ error: 'Claim not found' }, { status: 404 })
    logActivity(context.userId, 'delete', 'claim', id)

    return NextResponse.json({ success: true, message: 'Claim deleted successfully' })
  } catch (error: any) {
    console.error('Claim DELETE Error:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
