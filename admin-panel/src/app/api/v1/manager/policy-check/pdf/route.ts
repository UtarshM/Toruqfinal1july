import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { canCheckPolicies } from '@/lib/policy-reviewers'
import { CHECK_PDF_FOLDER, CHECK_PDF_MAX_MB } from '@/lib/policy-check-store'
import { FileError, createUpload, refIsIn, signedViewUrl } from '@/lib/private-files'

export const dynamic = 'force-dynamic'

async function run(req: NextRequest, work: (userId: string) => Promise<object>) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    if (!canCheckPolicies(context)) throw new FileError('You do not have the right to check policies.', 403)
    return NextResponse.json(await work(context.userId), { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    if (e instanceof FileError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('[policy-check pdf]', e)
    return NextResponse.json({ error: 'Could not reach the file storage. Please try again.' }, { status: 500 })
  }
}

/** POST { fileName, size } — one-time link to upload the PDF of a policy that has no form in the app. */
export const POST = (req: NextRequest) => run(req, async (userId) => {
  const body = await req.json().catch(() => ({}))
  return createUpload({
    folder: `${CHECK_PDF_FOLDER}/${userId}`, fileName: String(body?.fileName || ''), size: Number(body?.size), kind: 'pdf', maxMb: CHECK_PDF_MAX_MB,
  })
})

/** GET ?ref= — a link that opens the PDF for 30 minutes. */
export const GET = (req: NextRequest) => run(req, async () => {
  const ref = new URL(req.url).searchParams.get('ref') || ''
  if (!refIsIn(ref, CHECK_PDF_FOLDER)) throw new FileError('File not found.', 404)
  return { url: await signedViewUrl(ref) }
})
