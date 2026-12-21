import { NextRequest, NextResponse } from 'next/server'
import { AuthContext, validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { CLAIM_FILE_FIELDS, claimScope, isAdminOrManager } from '@/lib/claims'
import { FileError, isPrivateRef, refIsIn, signedViewUrl } from '@/lib/private-files'

export const dynamic = 'force-dynamic'

async function mayView(req: NextRequest, ref: string, ctx: AuthContext): Promise<boolean> {
  if (refIsIn(ref, 'claims')) {
    // Own upload that is not saved on a claim yet
    if (refIsIn(ref, `claims/${ctx.userId}`)) return true
    if ((await validateAuth(req, 'claims.view')).error) return false
    const claim = await prisma.claim.findFirst({
      where: {
        AND: [await claimScope(ctx), { OR: Object.keys(CLAIM_FILE_FIELDS).map((f) => ({ [f]: { contains: ref } })) }],
      },
      select: { id: true },
    })
    return !!claim
  }
  if (refIsIn(ref, 'forms')) return isAdminOrManager(ctx) || ref.split('/')[2] === ctx.userId
  return false
}

/** Checks access to one private file and returns a link that works for 30 minutes. */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const ref = new URL(req.url).searchParams.get('ref') || ''
    if (!isPrivateRef(ref)) throw new FileError('File not found.', 404)
    if (!(await mayView(req, ref, context))) throw new FileError('You do not have access to this file.', 403)
    return NextResponse.json({ url: await signedViewUrl(ref) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e: any) {
    if (e instanceof FileError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('File view error:', e)
    return NextResponse.json({ error: 'Could not open the file. Please try again.' }, { status: 500 })
  }
}
