import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { canCheckPolicies, isPolicyReviewer } from '@/lib/policy-reviewers'
import { CHECK_CATEGORIES, CHECK_QUESTIONS, CHECK_STATUSES, PREMIUM_LIMIT, SIGN_H, SIGN_W, askedQuestions, blankCheckForm, isProblem, readCheckForm } from '@/lib/policy-check'
import { checksOf, saveCheck } from '@/lib/policy-check-store'

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status })

/** The submitted policy form this person may check: Admin, Manager, and staff with the approval or Policy Check right (never their own form). */
async function open(req: NextRequest, leadIdFrom: () => Promise<unknown>) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return { refused: error || refuse('Unauthorized', 401) }
  if (!canCheckPolicies(context)) return { refused: refuse('You do not have the right to check policies.', 403) }
  const leadId = String((await leadIdFrom()) || '')
  if (!leadId) return { refused: refuse('leadId is required', 400) }
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, deletedAt: null, status: { not: 'Trashed' } },
    select: { id: true, clientName: true, vehicleNo: true, assignedTo: true, customFields: true },
  })
  const sub = (lead?.customFields as any)?.policySubmission
  if (!lead || !sub) return { refused: refuse('Policy form not found', 404) }
  if (!isPolicyReviewer(context.role) && lead.assignedTo === context.userId) {
    return { refused: refuse('This is your own form. Someone else must check it.', 403) }
  }
  if (!CHECK_STATUSES.includes(sub.status)) {
    return { refused: refuse('This form is not submitted. It can be checked after staff submit it.', 409) }
  }
  // Empty until the policy PDF is uploaded; the upload makes the form "check pending" again
  return { context, lead, sub, pdfUrl: String(sub.issuedPolicyPdfUrl || '') }
}

const failed = (e: unknown) => {
  console.error('[policy-check]', e)
  return refuse('Could not open or save the check form. Please try again.', 500)
}

/** GET ?leadId= — questions, the last saved form (or a new one filled from the policy form), papers and history. */
export async function GET(req: NextRequest) {
  try {
    const o = await open(req, async () => new URL(req.url).searchParams.get('leadId'))
    if (o.refused) return o.refused
    const { context, lead, sub, pdfUrl } = o
    const checks = await checksOf(lead.id)
    const last = checks[0]
    const blank = blankCheckForm(sub.formData || {}, lead.vehicleNo || '', context.name || '')
    const pdfChanged = !!last && last.policyPdfUrl !== pdfUrl
    return NextResponse.json({
      clientName: lead.clientName,
      categories: CHECK_CATEGORIES,
      questions: CHECK_QUESTIONS,
      premiumLimit: PREMIUM_LIMIT,
      signBox: { width: SIGN_W, height: SIGN_H },
      // Checking again keeps the answers, but the person signs and dates it afresh
      form: last ? { ...last.form, checkerName: blank.checkerName, checkDate: blank.checkDate, signature: [] } : blank,
      last: last ? { form: last.form, result: last.result } : null,
      pdfChanged,
      noPolicyPdf: !pdfUrl,
      papers: [
        ...(pdfUrl ? [{ label: 'Policy PDF', url: pdfUrl }] : []),
        ...(Array.isArray(sub.documents) ? sub.documents : []).filter((d: any) => d?.filePath)
          .map((d: any) => ({ label: d.categoryLabel || d.category || 'Document', url: d.filePath })),
      ],
      history: checks.map(({ result, problems, by, at }) => ({ result, problems, by, at })),
    })
  } catch (e) {
    return failed(e)
  }
}

/** POST { leadId, form } — saves a check. Any problem answer marks the policy "Problem found". */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const o = await open(req, async () => body?.leadId)
    if (o.refused) return o.refused
    const { context, lead, pdfUrl } = o
    const { form, error } = readCheckForm(body?.form)
    if (error) return refuse(error, 400)
    const problems = askedQuestions(form).filter((q) => isProblem(q, form)).length
    const result = problems ? 'PROBLEM' : 'CHECKED'
    await saveCheck({
      leadId: lead.id, policyPdfUrl: pdfUrl, result, problems, form,
      userId: context.userId, userName: context.name || '',
    })
    return NextResponse.json({ success: true, result, problems })
  } catch (e) {
    return failed(e)
  }
}
