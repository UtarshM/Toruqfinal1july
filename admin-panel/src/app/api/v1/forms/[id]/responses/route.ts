import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { canManageForms, getForm, listResponses, submitResponse } from '@/lib/custom-forms'
import { formFailure } from '@/lib/form-errors'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

/** Admin/Manager get every response (or their own with ?mine=1); staff only ever get their own. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const form = await getForm((await params).id)
    if (!form) return NextResponse.json({ error: 'Form not found.' }, { status: 404 })
    const all = canManageForms(context) && new URL(req.url).searchParams.get('mine') !== '1'
    const responses = await listResponses(form.id, all ? null : context.userId)
    if (!all && !responses.length) return NextResponse.json({ title: form.title, questions: [], responses })
    return NextResponse.json({ title: form.title, questions: all ? form.questions : responses[0].questions, responses })
  } catch (e) {
    return formFailure('responses', e)
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const form = await getForm((await params).id)
    if (!form) return NextResponse.json({ error: 'Form not found.' }, { status: 404 })
    const body = await req.json()
    return NextResponse.json(await submitResponse(form, body.answers, context), { status: 201 })
  } catch (e) {
    return formFailure('submit', e)
  }
}
