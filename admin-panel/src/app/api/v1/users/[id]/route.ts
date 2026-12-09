import { validateAuth, invalidateAuthCache } from '@/lib/auth-guard'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getFriendlyDocName } from '@/lib/document-utils'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id } = await params;
    const userRole = context.role?.toUpperCase()
    const isAllowedRole = userRole === 'SUPER ADMIN' || userRole === 'ADMIN' || userRole === 'HR MANAGER' || userRole === 'MANAGER'

    if (context.userId !== id && !context.permissions.includes('users.view') && !isAllowedRole) {
      return NextResponse.json({ error: 'Forbidden: Missing users.view permission' }, { status: 403 })
    }
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        role: { include: { permissions: true } },
        manager: { select: { id: true, fullName: true, email: true } },
        permissions: true,
        documents: true,
        _count: {
          select: {
            assignedLeads: true,
            createdQuotes: true,
            claims: true,
            renewalAssignments: true
          }
        }
      }
    })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const userDocs = await prisma.document.findMany({
      where: {
        entityType: 'User',
        entityId: id
      },
      orderBy: { createdAt: 'asc' }
    })

    const enrichedDocs = userDocs.map(doc => {
      const rawPath = doc.filePath || ''
      const friendlyName = getFriendlyDocName(doc.fileName)
      return {
        ...doc,
        name: friendlyName,
        fileName: doc.fileName,
        filePath: rawPath,
        fileUrl: rawPath,
        url: rawPath,
        downloadUrl: `/api/v1/users/${id}/documents/${doc.id}?download=true`,
        viewUrl: `/api/v1/users/${id}/documents/${doc.id}`
      }
    })
    
    // Clone to ensure modifications are serialized
    const userObj = { ...user, documents: enrichedDocs }

    return NextResponse.json(userObj)
  } catch (error) {
    console.error('User GET Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id: rawId } = await params;
    const id = rawId === 'me' ? context.userId : rawId;
    const body = await req.json()
    const { roleId, managerId, isActive, extraPermissionIds } = body

    const isSelf = context.userId === id;
    const isEditingSensitiveFields = roleId !== undefined || managerId !== undefined || isActive !== undefined || extraPermissionIds !== undefined;
    const userRole = context.role?.toUpperCase()
    const isAllowedRole = userRole === 'SUPER ADMIN' || userRole === 'ADMIN' || userRole === 'HR MANAGER' || userRole === 'MANAGER'

    const isSuperAdmin = userRole === 'SUPER ADMIN' || userRole === 'SUPER_ADMIN' || context.permissions.includes('*')
    // Only Super Admin may change roles / extra permissions, or another user's email/password
    if (!isSuperAdmin && (roleId !== undefined || extraPermissionIds !== undefined)) {
      return NextResponse.json({ error: 'Forbidden: Only Super Admin can change roles or permissions' }, { status: 403 })
    }
    if (!isSuperAdmin && !isSelf && (body.email !== undefined || body.password !== undefined)) {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can change another user's email or password" }, { status: 403 })
    }
    if (!isSuperAdmin && !isSelf) {
      const target = await prisma.user.findUnique({ where: { id }, select: { role: { select: { name: true } } } })
      if ((target?.role?.name || '').toUpperCase().includes('SUPER')) {
        return NextResponse.json({ error: 'Forbidden: Cannot modify a Super Admin account' }, { status: 403 })
      }
    }

    if (isSelf && isEditingSensitiveFields && !context.permissions.includes('users.edit') && !isAllowedRole) {
      return NextResponse.json({ error: 'Forbidden: Cannot modify own role or administrative fields' }, { status: 403 })
    }
    if (!isSelf && !context.permissions.includes('users.edit') && !isAllowedRole) {
      return NextResponse.json({ error: 'Forbidden: Missing users.edit permission' }, { status: 403 })
    }

    const rawFullName = body.fullName !== undefined ? body.fullName : body.name;
    const resolvedFullName = rawFullName !== undefined ? (typeof rawFullName === 'string' ? rawFullName.trim() : rawFullName) : undefined;

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(resolvedFullName !== undefined && { fullName: resolvedFullName }),
        ...(body.email !== undefined && { email: body.email }),
        ...(body.personalMobile !== undefined && { personalMobile: body.personalMobile }),
        ...(body.homeMobile !== undefined && { homeMobile: body.homeMobile }),
        ...(body.highestQualification !== undefined && { highestQualification: body.highestQualification }),
        ...(body.dateOfBirth !== undefined && { dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null }),
        ...(body.joiningDate !== undefined && { joiningDate: body.joiningDate ? new Date(body.joiningDate) : null }),
        ...(roleId !== undefined && { roleId: roleId || null }),
        ...(managerId !== undefined && { managerId: managerId || null }),
        ...(isActive !== undefined && { isActive }),
        ...(isActive === true && { onboardingUpdated: false }),
        ...(body.onboardingRemark !== undefined && { onboardingRemark: body.onboardingRemark, onboardingUpdated: false }),
        ...(body.restore === true && { deletedAt: null, isActive: true }),
        ...(extraPermissionIds !== undefined && {
          permissions: {
            set: extraPermissionIds.map((id: string) => ({ id }))
          }
        })
      },
      include: {
        role: { select: { id: true, name: true } },
        manager: { select: { id: true, fullName: true, email: true } },
        permissions: { select: { id: true, name: true } }
      }
    })

    // Invalidate auth cache specifically for this user so they get fresh claims without wiping others
    invalidateAuthCache(id);

    // Sync updated user metadata, role, password, and active status to Supabase Auth in background (non-blocking)
    try {
      const authUpdates: any = {}
      if (body.email) authUpdates.email = body.email
      if (body.password) authUpdates.password = body.password
      const metadataUpdates: any = {}
      if (user.role?.name) metadataUpdates.role = user.role.name
      if (user.fullName) metadataUpdates.full_name = user.fullName
      if (Object.keys(metadataUpdates).length > 0) {
        authUpdates.user_metadata = metadataUpdates
      }
      if (user.isActive === false) {
        authUpdates.ban_duration = '876000h'
      } else if (user.isActive === true) {
        authUpdates.ban_duration = 'none'
      }
      if (Object.keys(authUpdates).length > 0) {
        void (async () => {
          try {
            await supabaseAdmin.auth.admin.updateUserById(id, authUpdates).catch(async () => {
              if (context.userId && context.userId !== id) {
                await supabaseAdmin.auth.admin.updateUserById(context.userId, authUpdates).catch(() => {})
              }
            })
          } catch (e) {
            console.warn('[users PATCH] Background auth sync note:', e)
          }
        })()
      }
    } catch (authErr) {
      console.warn('[users PATCH] Failed to schedule sync user with Supabase Auth:', authErr)
    }

    // Notify employee of revision or approval
    if (body.onboardingRemark !== undefined) {
      try {
        if (body.onboardingRemark) {
          await prisma.notification.create({
            data: {
              userId: id,
              title: '⚠️ Profile / KYC Revision Required',
              body: `Admin requested changes: ${body.onboardingRemark}`,
              type: 'warning',
              entityType: 'User',
              entityId: id
            }
          })
        } else {
          await prisma.notification.create({
            data: {
              userId: id,
              title: '✅ KYC / Profile Approved',
              body: 'Your profile and KYC documents have been verified and approved.',
              type: 'success',
              entityType: 'User',
              entityId: id
            }
          })
        }
      } catch (notifErr) {
        console.warn('Failed to send user notification on remark change:', notifErr)
      }
    }

    return NextResponse.json(user)
  } catch (error) {
    console.error('User PATCH Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let { error, context } = await validateAuth(req, 'users.delete')
  if (error) {
    const altAuth = await validateAuth(req)
    if (!altAuth.error && altAuth.context) {
      const userRole = altAuth.context.role?.toUpperCase()
      if (userRole === 'SUPER ADMIN' || userRole === 'ADMIN' || userRole === 'HR MANAGER' || userRole === 'MANAGER') {
        error = undefined
        context = altAuth.context
      }
    }
  }
  if (error) return error

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url)
    const permanent = searchParams.get('permanent') === 'true'

    if (permanent) {
      // 0. Users with work history can't be hard-deleted (calls, payments, audit log
      //    reference them). Check first so nothing is deleted before the failure.
      const [calls, txns, logs] = await Promise.all([
        prisma.call.count({ where: { userId: id } }),
        prisma.transaction.count({ where: { userId: id } }),
        prisma.activityLog.count({ where: { userId: id } }),
      ])
      if (calls + txns + logs > 0) {
        return NextResponse.json(
          {
            error: `This user has work history (${calls} calls, ${txns} transactions, ${logs} activity entries) and cannot be permanently deleted. Deactivate the user instead.`,
            code: 'HAS_HISTORY',
          },
          { status: 409 }
        )
      }

      // 1. Clean up referencing records in other tables to avoid foreign key violations
      await prisma.document.deleteMany({
        where: {
          OR: [
            { entityId: id, entityType: 'User' },
            { uploadedBy: id }
          ]
        }
      })
      await prisma.notification.deleteMany({ where: { userId: id } })
      await prisma.attendance.deleteMany({ where: { userId: id } })
      await prisma.salary.deleteMany({ where: { userId: id } })
      // Delete this user's own leaves; keep other employees' leaves they approved
      await prisma.leaveRequest.updateMany({ where: { approvedBy: id }, data: { approvedBy: null } })
      await prisma.leaveRequest.deleteMany({ where: { userId: id } })

      // 2. Delete from Prisma DB first
      await prisma.user.delete({ where: { id } })

      // 3. Then delete from Supabase Auth
      try {
        await supabaseAdmin.auth.admin.deleteUser(id)
      } catch (authErr) {
        console.warn('Failed to delete user from Supabase Auth:', authErr)
      }
    } else {
      // Soft delete: Just set deletedAt
      await prisma.user.update({
        where: { id },
        data: { deletedAt: new Date(), isActive: false }
      })
    }

    return NextResponse.json({ success: true, permanent })
  } catch (error) {
    console.error('User DELETE Error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
