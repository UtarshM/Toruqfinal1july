import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { canFillForm, canManageForms, deleteForm, getForm, saveForm } from '@/lib/custom-forms'
import { formFailure } from '@/lib/form-errors'
import { logActivity } from '@/lib/activity-logger'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: Ctx) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const form = await getForm((await params).id)
    if (!form || !(canManageForms(context) || canFillForm(form, context))) {
      return NextResponse.json({ error: 'This form is not open for you.' }, { status: 404 })
    }
    return NextResponse.json(form)
  } catch (e) {
    return formFailure('read', e)
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageForms(context)) return NextResponse.json({ error: 'Only Admin and Manager can change forms.' }, { status: 403 })
  try {
    const body = await req.json()
    const form = await saveForm((await params).id, body, context)
    logActivity(context.userId, 'update', 'custom_form', form.id, { title: form.title, status: form.status, fields: Object.keys(body) })
    return NextResponse.json(form)
  } catch (e) {
    return formFailure('update', e)
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageForms(context)) return NextResponse.json({ error: 'Only Admin and Manager can delete forms.' }, { status: 403 })
  try {
    const form = await deleteForm((await params).id)
    logActivity(context.userId, 'delete', 'custom_form', form.id, { title: form.title })
    return NextResponse.json({ success: true })
  } catch (e) {
    return formFailure('delete', e)
  }
}
