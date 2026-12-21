import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { canManageForms, listForms, saveForm } from '@/lib/custom-forms'
import { formFailure } from '@/lib/form-errors'
import { logActivity } from '@/lib/activity-logger'

export const dynamic = 'force-dynamic'

/** Forms this user can work with. Admin/Manager also get the role names for "who can fill". */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const canManage = canManageForms(context)
    const [forms, roles] = await Promise.all([
      listForms(context),
      canManage ? prisma.role.findMany({ select: { name: true }, orderBy: { name: 'asc' } }) : [],
    ])
    return NextResponse.json({ canManage, forms, roles: roles.map((r) => r.name) })
  } catch (e) {
    return formFailure('list', e)
  }
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageForms(context)) return NextResponse.json({ error: 'Only Admin and Manager can create forms.' }, { status: 403 })
  try {
    const form = await saveForm(null, await req.json(), context)
    logActivity(context.userId, 'create', 'custom_form', form.id, { title: form.title })
    return NextResponse.json(form, { status: 201 })
  } catch (e) {
    return formFailure('create', e)
  }
}
