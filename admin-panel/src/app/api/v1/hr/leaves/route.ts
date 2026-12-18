import { intParam } from '@/lib/params'
import { validateAuth } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { notifyRole } from '@/lib/notify'
import { formatDateDMY } from '@/lib/date-format'
import { computeLeaveBalances, countLeaveDays, getHolidaySet, getLeaveTypes, getWeekOffDays, normalizeLeaveCode } from '@/lib/hr-features'

export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')
    const userId = searchParams.get('userId')

    // Check permission: Self or has hr.view / hr.manage_leave / users.view
    const isSelf = userId === context.userId
    const hasHRView = context.permissions.some(p => ['hr.view', 'hr.manage_leave', 'users.view'].includes(p)) ||
      context.role?.toUpperCase().includes('ADMIN') ||
      context.role?.toUpperCase().includes('HR') ||
      context.role?.toUpperCase() === 'MANAGER'

    if (!isSelf && !hasHRView) {
      return NextResponse.json({ error: 'Forbidden: Missing permission to view leaves' }, { status: 403 })
    }

    const limit = intParam(searchParams.get('limit'), 100, 1, 500)
    const offset = intParam(searchParams.get('offset'), 0, 0, 10000000)

    const where: any = {}
    if (status && status !== 'all') {
      where.status = { equals: status, mode: 'insensitive' }
    }
    if (userId) {
      where.userId = userId
    }
    // Managers (without HR permissions) only see their own team's leave requests
    const roleU = (context.role || '').toUpperCase()
    if (!isSelf && roleU === 'MANAGER' && !context.permissions.some(p => ['hr.view', 'hr.manage_leave'].includes(p))) {
      where.user = { managerId: context.userId }
    }

    const [leaves, total] = await Promise.all([
      prisma.leaveRequest.findMany({
        where,
        take: limit,
        skip: offset,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { id: true, fullName: true, email: true, role: { select: { name: true } } }
          },
          approver: {
            select: { id: true, fullName: true }
          }
        }
      }),
      prisma.leaveRequest.count({ where })
    ])

    return NextResponse.json({ items: leaves, total })
  } catch (error) {
    console.error('Leaves GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await req.json()
    const targetUserId = body.userId || context.userId

    // Check permission: Self or has hr.manage_leave
    const isSelf = targetUserId === context.userId
    const roleUpper = (context.role || '').toUpperCase()
    const hasHRManage = context.permissions.includes('hr.manage_leave') || roleUpper.includes('ADMIN') || roleUpper.includes('SUPER') || roleUpper.includes('HR')
    if (!isSelf && !hasHRManage) {
      return NextResponse.json({ error: 'Forbidden: Missing permission to request leaves for others' }, { status: 403 })
    }

    const startDate = new Date(body.startDate)
    const endDate = new Date(body.endDate)
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return NextResponse.json({ error: 'Valid start and end dates are required.' }, { status: 400 })
    }
    if (endDate < startDate) {
      return NextResponse.json({ error: 'End date cannot be before start date.' }, { status: 400 })
    }
    // Count working leave days (skip configured week-offs and holidays)
    const [weekOff, holidays, leaveTypes] = await Promise.all([
      getWeekOffDays(),
      getHolidaySet(startDate.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10)),
      getLeaveTypes(),
    ])
    const daysCalc = countLeaveDays(startDate, endDate, weekOff, holidays)
    if (daysCalc === 0) {
      return NextResponse.json({ error: 'The selected dates are all week-offs or holidays.' }, { status: 400 })
    }
    const leaveCode = normalizeLeaveCode(body.type, leaveTypes)
    const leaveType = leaveTypes.find((t) => t.code === leaveCode)
    if (!leaveType || !leaveType.is_active) {
      return NextResponse.json({ error: 'This leave type is not available.' }, { status: 400 })
    }
    // Paid leave must fit the remaining balance (Leave Without Pay is unlimited)
    if (leaveType.is_paid) {
      const year = startDate.getUTCFullYear()
      const bal = (await computeLeaveBalances([targetUserId], year)).get(targetUserId)?.find((b) => b.code === leaveCode)
      const available = bal ? bal.remaining - bal.pending : 0
      if (daysCalc > available) {
        return NextResponse.json(
          { error: `Not enough ${leaveType.name} balance: ${Math.max(0, available)} day(s) left, ${daysCalc} requested. Apply as Leave Without Pay or pick fewer days.` },
          { status: 400 }
        )
      }
    }

    // Block overlapping pending/approved leave for the same person
    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        userId: targetUserId,
        status: { in: ['Pending', 'pending', 'L1 Approved', 'l1_approved', 'Approved', 'approved'] },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      select: { id: true },
    })
    if (overlap) {
      return NextResponse.json({ error: 'You already have a leave request for these dates.' }, { status: 400 })
    }

    const leave = await prisma.leaveRequest.create({
      data: {
        userId: targetUserId,
        type: leaveCode,
        startDate,
        endDate,
        days: hasHRManage && body.days ? Number(body.days) : daysCalc,
        reason: body.reason || null,
        status: (hasHRManage && body.status) ? body.status : 'Pending'
      },
      include: {
        user: { select: { fullName: true, email: true } }
      }
    })

    // Notify Super Admin & HR Manager without blocking the API response
    const applicantName = leave.user?.fullName || 'An employee'
    const dateRangeStr = `${formatDateDMY(startDate)} - ${formatDateDMY(endDate)}`
    const notifPayload = {
      title: `🏖️ Leave Request: ${applicantName}`,
      body: `${applicantName} applied for ${leave.type} leave (${dateRangeStr}, ${leave.days} days). Reason: ${leave.reason || 'Not specified'}`,
      type: 'action' as const,
      entityType: 'leave_request',
      entityId: leave.id,
      data: { leaveId: leave.id, userId: targetUserId }
    }

    await Promise.race([
      Promise.allSettled([
        notifyRole('Super Admin', notifPayload),
        notifyRole('HR Manager', notifPayload),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ])

    return NextResponse.json(leave)
  } catch (error) {
    console.error('Leaves POST Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
