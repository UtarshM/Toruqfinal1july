import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { CLAIM_FILE_FIELDS, isAdminOrManager } from '@/lib/claims'
import { FileError, createUpload } from '@/lib/private-files'
import { canFillForm, getForm } from '@/lib/custom-forms'

export const dynamic = 'force-dynamic'

/**
 * One-time upload link. Body: { fileName, size } plus either
 *   { scope: 'claims', field } or { scope: 'forms', formId, questionId }.
 */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await req.json()
    const fileName = String(body.fileName || '')
    const size = Number(body.size)

    if (body.scope === 'claims') {
      const cfg = Object.hasOwn(CLAIM_FILE_FIELDS, body.field) ? CLAIM_FILE_FIELDS[body.field] : null
      if (!cfg) throw new FileError('Unknown claim question.')
      const allowed =
        isAdminOrManager(context) ||
        ['claims.create', 'claims.edit', 'claims.upload_documents'].some((p) => context.permissions.includes(p))
      if (!allowed) throw new FileError('You do not have access to claims.', 403)
      return NextResponse.json(
        await createUpload({ folder: `claims/${context.userId}`, fileName, size, kind: cfg.kind, maxMb: cfg.maxMb })
      )
    }

    if (body.scope === 'forms') {
      const form = await getForm(String(body.formId || ''))
      if (!form || !canFillForm(form, context)) throw new FileError('This form is not open for you.', 403)
      const q = form.questions.find((x) => x.id === body.questionId && x.type === 'file')
      if (!q) throw new FileError('This question does not take files.')
      return NextResponse.json(
        await createUpload({
          folder: `forms/${form.id}/${context.userId}`, fileName, size, kind: q.accept || 'any', maxMb: q.maxMb || 10,
        })
      )
    }

    throw new FileError('Unknown upload type.')
  } catch (e: any) {
    if (e instanceof FileError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('Upload link error:', e)
    return NextResponse.json({ error: 'Could not start the upload. Please try again.' }, { status: 500 })
  }
}
