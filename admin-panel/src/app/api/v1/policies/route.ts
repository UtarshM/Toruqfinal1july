import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { isPolicyReviewer } from '@/lib/policy-reviewers'

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req, 'policy.view')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')
    
    const fromParam = searchParams.get('startDate') || searchParams.get('from')
    const toParam = searchParams.get('endDate') || searchParams.get('to')
    
    const roleUpper = (context.role || '').toUpperCase()
    const isAdmin = roleUpper.includes('ADMIN') || roleUpper.includes('SUPER')
    const isManager = roleUpper.includes('MANAGER')
    const isExecutive = !isAdmin && !isManager

    const where: any = {}
    if (status && status !== 'all') where.status = status

    if (fromParam || toParam) {
      where.createdAt = {}
      if (fromParam) {
        const d = new Date(fromParam)
        d.setHours(0, 0, 0, 0)
        if (!isNaN(d.getTime())) where.createdAt.gte = d
      }
      if (toParam) {
        const d = new Date(toParam)
        d.setHours(23, 59, 59, 999)
        if (!isNaN(d.getTime())) where.createdAt.lte = d
      }
    }

    // Role-based scope filtering
    if (isExecutive) {
      // Sales executive only sees their own assigned leads' policies
      where.lead = {
        assignedTo: context.userId
      }
    } else if (!isPolicyReviewer(context.role)) {
      // Managers and Admins see every policy, like the approvals list; HR Manager only the own team's
      const team = await prisma.user.findMany({
        where: { managerId: context.userId },
        select: { id: true }
      })
      const teamMemberIds = [context.userId, ...team.map(t => t.id)]
      where.lead = {
        assignedTo: { in: teamMemberIds }
      }
    }

    const policies = await prisma.policy.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        lead: {
          select: {
            id: true,
            clientName: true,
            clientPhone: true,
            vehicleNo: true,
            assignedTo: true,
            customFields: true,
            assignee: {
              select: { id: true, fullName: true, email: true }
            }
          }
        }
      }
    })

    // If Sales Executive, filter out policies where manager disabled visibility (visibleToSalesPerson === false)
    const filteredPolicies = policies.filter(p => {
      if (!isExecutive) return true
      const cf = (p.lead?.customFields && typeof p.lead.customFields === 'object') ? (p.lead.customFields as any) : {}
      const sub = cf.policySubmission
      if (sub && sub.visibleToSalesPerson === false) {
        return false
      }
      return true
    })

    // Format response to include convenience fields
    const formatted = filteredPolicies.map(p => {
      const cf = (p.lead?.customFields && typeof p.lead.customFields === 'object') ? (p.lead.customFields as any) : {}
      const sub = cf.policySubmission || {}
      return {
        ...p,
        salesPersonName: p.lead?.assignee?.fullName || 'Direct',
        clientPhone: p.lead?.clientPhone,
        visibleToSalesPerson: sub.visibleToSalesPerson !== false,
        issuedPolicyPdfUrl: sub.issuedPolicyPdfUrl || null,
        companyPdfUrl: sub.companyPdfUrl || null,
        compiledPdfUrl: sub.compiledPdfUrl || null,
        documentsCount: sub.documents?.length || 0,
        submissionStatus: sub.status || 'Approved'
      }
    })

    return NextResponse.json(formatted)
  } catch (error) {
    console.error('Policies GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req, 'policy.create')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const roleUpper = (context.role || '').toUpperCase()
  const isManagerOrAdmin = roleUpper.includes('MANAGER') || roleUpper.includes('ADMIN') || roleUpper.includes('SUPER')

  if (!isManagerOrAdmin) {
    return NextResponse.json({ error: 'Forbidden: Only Managers and Admins can create or issue policies.' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const rawPolicyCount = body.policy_count !== undefined ? parseFloat(body.policy_count) : (body.policyCount !== undefined ? parseFloat(body.policyCount) : 1.0)
    const policyCount = isNaN(rawPolicyCount) ? 1.0 : rawPolicyCount

    const policy = await prisma.policy.create({
      data: {
        leadId: body.lead_id,
        policyNumber: body.policy_number,
        provider: body.provider,
        type: body.type,
        premiumAmount: body.premium_amount,
        policyCount: policyCount,
        status: body.status || 'Active',
        startDate: new Date(body.start_date),
        endDate: new Date(body.end_date)
      }
    })

    // Auto-create RenewalRecord for the renewal lifecycle
    try {
      const lead = body.lead_id ? await prisma.lead.findUnique({
        where: { id: body.lead_id },
        select: { clientName: true, clientPhone: true, clientEmail: true, vehicleNo: true, assignedTo: true }
      }) : null

      await prisma.renewalRecord.create({
        data: {
          leadId: body.lead_id || null,
          policyId: policy.id,
          vehicleNo: lead?.vehicleNo || null,
          clientName: lead?.clientName || body.client_name || 'Unknown',
          clientPhone: lead?.clientPhone || body.client_phone || null,
          clientEmail: lead?.clientEmail || null,
          policyNumber: body.policy_number || null,
          provider: body.provider || null,
          policyType: body.type || null,
          premiumAmount: body.premium_amount || null,
          policyCount: policyCount,
          policyStartDate: new Date(body.start_date),
          policyEndDate: new Date(body.end_date),
          renewalStatus: 'Active',
          createdBySalesId: lead?.assignedTo || context.userId,
          documents: body.issuedPolicyPdfUrl ? [body.issuedPolicyPdfUrl] : []
        }
      })

      // Update vehicleType in lead customFields if provided
      if (body.lead_id && (body.vehicle_type || body.vehicleType)) {
        try {
          const leadData = await prisma.lead.findUnique({
            where: { id: body.lead_id },
            select: { customFields: true }
          })
          const cf = (leadData?.customFields && typeof leadData.customFields === 'object') ? (leadData.customFields as any) : {}
          await prisma.lead.update({
            where: { id: body.lead_id },
            data: {
              customFields: {
                ...cf,
                vehicleType: body.vehicle_type || body.vehicleType,
                policySubmission: {
                  ...(cf.policySubmission || {}),
                  formData: {
                    ...((cf.policySubmission && cf.policySubmission.formData) || {}),
                    vehicleType: body.vehicle_type || body.vehicleType
                  }
                }
              }
            }
          })
        } catch (leadUpdateErr) {
          console.warn('[policy POST] Failed to update lead vehicleType:', leadUpdateErr)
        }
      }
    } catch (renewalErr) {
      console.warn('[policy POST] Failed to create renewal record:', renewalErr)
    }

    return NextResponse.json(policy)
  } catch (error) {
    console.error('Policy POST Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req, 'policy.edit')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const roleUpper = (context.role || '').toUpperCase()
  const isAdmin = roleUpper.includes('ADMIN') || roleUpper.includes('SUPER')
  const isManager = roleUpper.includes('MANAGER')

  if (!isAdmin && !isManager) {
    return NextResponse.json({ error: 'Forbidden: Only Managers and Admins can delete policies.' }, { status: 403 })
  }

  try {
    let ids: string[] = []

    try {
      const body = await req.json()
      if (Array.isArray(body.ids)) {
        ids = body.ids
      } else if (body.id) {
        ids = [body.id]
      }
    } catch {
      const { searchParams } = new URL(req.url)
      const idParam = searchParams.get('id')
      const idsParam = searchParams.get('ids')
      if (idsParam) {
        ids = idsParam.split(',').map(s => s.trim()).filter(Boolean)
      } else if (idParam) {
        ids = [idParam.trim()]
      }
    }

    if (!ids || ids.length === 0) {
      return NextResponse.json({ error: 'No policy IDs provided to delete' }, { status: 400 })
    }

    let deleteWhere: any = { id: { in: ids } }
    if (isManager && !isAdmin) {
      const team = await prisma.user.findMany({
        where: { managerId: context.userId },
        select: { id: true }
      })
      const teamMemberIds = [context.userId, ...team.map(t => t.id)]
      deleteWhere = {
        id: { in: ids },
        lead: {
          assignedTo: { in: teamMemberIds }
        }
      }
    }

    const policiesToDelete = await prisma.policy.findMany({
      where: deleteWhere,
      select: { id: true, policyNumber: true }
    })

    const targetIds = policiesToDelete.map(p => p.id)
    if (targetIds.length === 0) {
      return NextResponse.json({ error: 'No authorized policies found to delete' }, { status: 404 })
    }

    // Clean up associated transactions and claims
    await prisma.transaction.updateMany({
      where: { policyId: { in: targetIds } },
      data: { policyId: null }
    })

    await prisma.claim.deleteMany({
      where: { policyId: { in: targetIds } }
    })

    const deleteResult = await prisma.policy.deleteMany({
      where: { id: { in: targetIds } }
    })

    return NextResponse.json({
      success: true,
      message: `Successfully deleted ${deleteResult.count} policy record(s)`,
      count: deleteResult.count
    })
  } catch (error: any) {
    console.error('Policy DELETE Error:', error)
    return NextResponse.json({ error: 'Internal Server Error', details: error?.message }, { status: 500 })
  }
}
