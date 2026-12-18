import { validateAuth } from '@/lib/auth-guard'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'
import { notify } from '@/lib/notify'
import { formatDateDMY } from '@/lib/date-format'
import { apiSuccess, apiError } from '@/lib/api-response'
import { logActivity } from '@/lib/activity-logger'
import { isTwoLevel } from '@/lib/hr-attendance'
import { lockedMessage } from '@/lib/hr-payroll'

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) {
    return apiError('Unauthorized', 'UNAUTHORIZED', 401, null, req)
  }

  // Permission: HR or Admin
  // Role names in DB are e.g. "Super Admin" / "HR Manager" — match loosely
  const roleUpper = (context.role || '').toUpperCase()
  const isAuthorized =
    context.permissions.includes('hr.manage_leave') ||
    roleUpper.includes('SUPER') ||
    roleUpper.includes('ADMIN') ||
    roleUpper.includes('HR')
  // Managers may approve/reject leave for their own team members
  let managerOfApplicant = false
  if (!isAuthorized && roleUpper === 'MANAGER') {
    const { id: leaveId } = await params
    const lr = await prisma.leaveRequest.findUnique({
      where: { id: leaveId },
      select: { user: { select: { managerId: true } } },
    })
    managerOfApplicant = lr?.user?.managerId === context.userId
  }
  if (!isAuthorized && !managerOfApplicant) {
    return apiError('Forbidden: Missing HR management permissions', 'FORBIDDEN', 403, null, req)
  }

  try {
    const { id } = await params
    const body = await req.json()
    
    const raw = String(body.status || 'Approved').toLowerCase()
    if (!['approved', 'rejected', 'pending'].includes(raw)) {
      return apiError('Invalid status', 'BAD_REQUEST', 400, null, req)
    }
    if (raw === 'approved') {
      const existing = await prisma.leaveRequest.findUnique({ where: { id }, select: { startDate: true } })
      const msg = existing ? await lockedMessage(existing.startDate.toISOString().slice(0, 10)) : null
      if (msg) return apiError(msg, 'LOCKED', 409, null, req)
    }
    let newStatus = raw.charAt(0).toUpperCase() + raw.slice(1)
    if (managerOfApplicant && raw === 'approved' && (await isTwoLevel())) {
      newStatus = 'L1 Approved' // HR gives the final (L2) approval
    }
    const isApproved = raw === 'approved'
    const isRejected = raw === 'rejected'
    
    const leave = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status: newStatus,
        approvedBy: (isApproved || isRejected) ? context.userId : null,
        approvedAt: (isApproved || isRejected) ? new Date() : null
      },
      include: {
        user: { select: { id: true, fullName: true } }
      }
    })
    
    const dateRange = `${formatDateDMY(leave.startDate)} - ${formatDateDMY(leave.endDate)}`

    // Audit Logging
    logActivity(
      context.userId,
      isApproved ? 'leave_approved' : 'leave_rejected',
      'leave_request',
      leave.id,
      {
        applicantId: leave.userId,
        applicantName: leave.user?.fullName,
        days: leave.days,
        dateRange,
        status: newStatus
      }
    )

    // Notify the employee about the decision
    if (leave.userId) {
      const statusTitle = isApproved ? '✅ Leave Application Approved' : '❌ Leave Application Rejected'
      const statusBody = isApproved
        ? `Your leave application (${dateRange}) for ${leave.days} day(s) has been approved by HR.`
        : `Your leave application (${dateRange}) was rejected by HR.`

      await notify({
        userId: leave.userId,
        title: statusTitle,
        body: statusBody,
        type: isApproved ? 'success' : 'error',
        entityType: 'leave_request',
        entityId: leave.id,
        data: { leaveId: leave.id, status: newStatus }
      }).catch(() => {})
    }

    return apiSuccess(leave)
  } catch (error: any) {
    console.error('Leaves PUT Error:', error)
    return apiError(error.message || 'Internal Server Error', 'INTERNAL_ERROR', 500, null, req)
  }
}
