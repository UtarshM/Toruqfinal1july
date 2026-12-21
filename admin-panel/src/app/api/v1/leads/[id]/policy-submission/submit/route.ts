import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { notifyManyLater } from '@/lib/notify'
import { getPolicyReviewers, refusePolicyForm } from '@/lib/policy-reviewers'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const bodyCompiledPdfUrl = body?.compiledPdfUrl

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        assignee: {
          select: { id: true, fullName: true, email: true, personalMobile: true, managerId: true }
        }
      }
    })

    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    const refused = refusePolicyForm(context, lead)
    if (refused) return refused

    const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
    const saved = cf.policySubmission || { status: 'Draft', formData: {}, documents: [] }
    // The app sends what is on screen together with the submit, so nothing needs a separate save
    const submission = {
      ...saved,
      formData: { ...(saved.formData || {}), ...(body?.formData && typeof body.formData === 'object' ? body.formData : {}) },
      documents: Array.isArray(body?.documents) && body.documents.length ? body.documents : saved.documents || [],
    }

    const compiledPdfUrl = bodyCompiledPdfUrl || submission.compiledPdfUrl

    if (!compiledPdfUrl) {
      return NextResponse.json({ error: 'Please convert documents into Single PDF before submitting to Manager' }, { status: 400 })
    }

    const salesPersonName = lead.assignee?.fullName || context.name || 'Sales Executive'
    const salesPersonId = lead.assignee?.id || context.userId
    const reviewers = await getPolicyReviewers()
    const managers = reviewers.filter((r) => r.isManager)
    // The staff member's own manager, else the office's only manager
    const manager = managers.find((m) => m.id === lead.assignee?.managerId) || (managers.length === 1 ? managers[0] : null)
    const managerId = manager?.id || null
    const managerName = manager?.fullName || 'Manager'

    const historyEntry = {
      action: 'SUBMITTED',
      by: context.name || 'Sales Person',
      userId: context.userId,
      timestamp: new Date().toISOString(),
      notes: `Submitted policy document bundle to manager (${managerName}) for review`
    }

    const updatedSubmission = {
      ...submission,
      compiledPdfUrl,
      status: 'Pending_Review',
      salesPersonId,
      salesPersonName,
      managerId,
      managerName,
      submittedAt: new Date().toISOString(),
      // A new submission needs a new approval
      documentsApprovedAt: null,
      revertReason: null,
      history: [...(submission.history || []), historyEntry],
      updatedAt: new Date().toISOString()
    }

    await prisma.lead.update({
      where: { id },
      data: {
        customFields: {
          ...cf,
          policySubmission: updatedSubmission
        }
      }
    })

    // Tell every Manager and Admin (in the app and on their phone)
    notifyManyLater(
      reviewers.map((r) => r.id).filter((uid) => uid !== context.userId),
      {
        title: `📋 New Policy Submission: ${lead.clientName}`,
        body: `${salesPersonName} submitted the policy form for ${lead.vehicleNo || 'vehicle'}. Please check it and approve or revert.`,
        type: 'policy_submission',
        entityType: 'lead',
        entityId: id,
        data: {
          leadId: id,
          clientName: lead.clientName,
          vehicleNo: lead.vehicleNo,
          salesPersonName,
          compiledPdfUrl
        }
      }
    )

    return NextResponse.json({
      success: true,
      message: 'Policy document bundle successfully submitted to Manager',
      submission: updatedSubmission
    })
  } catch (err: any) {
    console.error('[policy-submission submit] Error:', err)
    return NextResponse.json({ error: 'Failed to submit to Manager', details: err?.message }, { status: 500 })
  }
}
