import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { notifyLater } from '@/lib/notify'
import { CHECK_STATUSES } from '@/lib/policy-check'
import { canApprovePolicies, canCheckPolicies, isPolicyReviewer } from '@/lib/policy-reviewers'
import { latestChecks } from '@/lib/policy-check-store'
import { ensureHrFeatureTables } from '@/lib/hr-features'
import { updateMonthlyMasterSheet } from '../monthly-sheet/route'

function formatToDateMonthYear(dateVal: any): string {
  if (!dateVal) return ''
  const str = String(dateVal).trim()
  if (!str || str === 'N/A' || str === 'NA') return ''

  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0')
    const mm = dmyMatch[2].padStart(2, '0')
    const yyyy = dmyMatch[3]
    return `${dd}/${mm}/${yyyy}`
  }

  const ymdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (ymdMatch) {
    const yyyy = ymdMatch[1]
    const mm = ymdMatch[2].padStart(2, '0')
    const dd = ymdMatch[3].padStart(2, '0')
    return `${dd}/${mm}/${yyyy}`
  }

  const parsed = new Date(str)
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0')
    const mm = String(parsed.getMonth() + 1).padStart(2, '0')
    const yyyy = parsed.getFullYear()
    return `${dd}/${mm}/${yyyy}`
  }

  return str
}

function generateCopyableSummary(formData: any, lead: any): string {
  const d = formData || {}
  const regNo = d.regNo || lead?.vehicleNo || 'NA'
  const mob1 = d.mobileNo1 || lead?.clientPhone || 'NA'
  const mob2 = d.mobileNo2 || 'NA'
  const customerName = lead?.clientName || 'NA'
  const policyType = d.policyType || 'zero IMT 23 100%'
  const customerType = d.customerType || 'Existing'
  const rate = d.rate || 'NA'
  const rateSS = d.rateConfirmationSS || 'YES'
  const rsFromCust = d.rsFromCustomer || 'NA'
  const paymentMode = d.paymentMode || 'cash'
  const ncb = d.ncb || 'with ncb'
  const expDate = formatToDateMonthYear(d.expDate || lead?.expiryDate) || 'NA'
  const ncbConf = d.ncbConfirmation || 'Yes'
  const impDateSS = d.impDateMsgSS || 'Yes'
  const hpDetails = d.hpDetails || 'As per RC'
  const vehPhoto = d.vehiclePhoto || 'n.a.'
  const bodyMatch = d.bodyTypeMatched || 'n.a.'
  const gForm = d.googleFormSubmitted || 'YES'
  const noJackSS = d.noJackCoverConfirmationSS || 'N.A.'
  const idvBreakup = d.idvBreakup || 'NA'
  const desc = d.description || 'NA'
  const otherWorks = d.otherWorks || 'NA'
  const newName = d.newName || 'NA'
  const inspStatus = d.inspectionStatus || 'Not Applicable'
  const mparivahan = d.mparivahanRcStatus || 'NA'
  const dueDate = d.dueDate ? formatToDateMonthYear(d.dueDate) : ''
  const amtDueSS = d.amountDueDateMsgSS || (paymentMode.toLowerCase() === 'credit' ? 'Uploaded' : 'NA')

  const isWithoutNcb =
    ncbConf?.toLowerCase() === 'no' ||
    ncbConf?.toLowerCase() === 'without ncb' ||
    ncb?.toLowerCase() === 'without ncb' ||
    ncb?.toLowerCase() === 'no'

  if (isWithoutNcb) {
    return `POLICY SUBMISSION DETAILS
----------------------------------------
Registration No: ${regNo}
Customer Name: ${customerName}
Mobile No 1: ${mob1}
Mobile No 2: ${mob2}
Policy Type: ${policyType}
Vehicle Type: ${d.vehicleType || 'LMV - Private Car (CC)'}
Customer Type: ${customerType}
Customer Category: ${d.customerCategory || 'NA'}
Rate: ${rate}
Rate Confirmation SS: ${rateSS}
Rs From Customer: ${rsFromCust}
Payment Mode: ${paymentMode}
${paymentMode.toLowerCase() === 'credit' && dueDate ? `Due Date: ${dueDate}\n` : ''}NCB: ${ncb}
Expiry Date: ${expDate}
NCB Confirmation: ${ncbConf}`
  }

  return `POLICY SUBMISSION DETAILS
----------------------------------------
Registration No: ${regNo}
Customer Name: ${customerName}
Mobile No 1: ${mob1}
Mobile No 2: ${mob2}
Policy Type: ${policyType}
Vehicle Type: ${d.vehicleType || 'LMV - Private Car (CC)'}
Customer Type: ${customerType}
Customer Category: ${d.customerCategory || 'NA'}
Rate: ${rate}
Rate Confirmation SS: ${rateSS}
Rs From Customer: ${rsFromCust}
Payment Mode: ${paymentMode}
${paymentMode.toLowerCase() === 'credit' && dueDate ? `Due Date: ${dueDate}\n` : ''}NCB: ${ncb}
Expiry Date: ${expDate}
NCB Confirmation: ${ncbConf}
IMP Date Msg SS: ${impDateSS}
HP Details: ${hpDetails}
Vehicle Photo: ${vehPhoto}
Body Type Matched: ${bodyMatch}
Google Form Submitted: ${gForm}
No Jack Cover SS: ${noJackSS}
IDV Breakup: ${idvBreakup}
Inspection Status: ${inspStatus}
Mparivahan RC Status: ${mparivahan}
Amount Due Date Msg SS: ${amtDueSS}
New Name: ${newName}
Description: ${desc}
Other Works: ${otherWorks}`
}

export async function GET(req: NextRequest) {
  // ?check=1 is the Policy Check tab: its own right is enough there, and opens nothing more on the other screens
  const forCheck = new URL(req.url).searchParams.get('check') === '1'
  const { context, error } = await validateAuth(req, forCheck ? undefined : 'leads.view')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (forCheck && !canCheckPolicies(context)) return NextResponse.json({ error: 'You do not have the right to check policies.' }, { status: 403 })

  try {
    const { searchParams } = new URL(req.url)
    const statusFilter = searchParams.get('status') || 'all'
    const search = (searchParams.get('search') || '').trim().toLowerCase()

    const roleUpper = (context.role || '').toUpperCase()
    const isHr = roleUpper.includes('HR')
    if (isHr) {
      return NextResponse.json({ error: 'Forbidden: HR role cannot access policy submissions' }, { status: 403 })
    }

    const where: any = {
      status: { not: 'Trashed' },
      deletedAt: null,
      customFields: {
        path: ['policySubmission'],
        not: 'null'
      }
    }

    // Managers and Admins see the forms of all staff; everyone else only their own
    if (!canApprovePolicies(context) && !forCheck) where.assignedTo = context.userId

    const leads = await prisma.lead.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        assignee: {
          select: { id: true, fullName: true, personalMobile: true }
        }
      }
    })

    const submissions: any[] = []

    leads.forEach(lead => {
      const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
      if (cf.policySubmission) {
        const sub = cf.policySubmission
        const rawStatus = sub.status || 'Draft'

        // Normalize status for filtering
        let normalizedStatus = rawStatus
        if (rawStatus === 'Approved') normalizedStatus = 'Documents_Approved'

        if (statusFilter !== 'all') {
          if (statusFilter === 'Pending_Review' && rawStatus !== 'Pending_Review') return
          if (statusFilter === 'Documents_Approved' && rawStatus !== 'Documents_Approved' && rawStatus !== 'Approved') return
          if (statusFilter === 'Policy_Issued' && rawStatus !== 'Policy_Issued') return
          if (statusFilter === 'Reverted' && rawStatus !== 'Reverted') return
        }

        if (search) {
          const matchClient = (lead.clientName || '').toLowerCase().includes(search)
          const matchPhone = (lead.clientPhone || '').toLowerCase().includes(search)
          const matchVehicle = (lead.vehicleNo || '').toLowerCase().includes(search)
          const matchAssignee = (lead.assignee?.fullName || '').toLowerCase().includes(search)
          if (!matchClient && !matchPhone && !matchVehicle && !matchAssignee) {
            return
          }
        }

        submissions.push({
          leadId: lead.id,
          clientName: lead.clientName,
          clientPhone: lead.clientPhone,
          vehicleNo: lead.vehicleNo,
          expiryDate: lead.expiryDate,
          leadStatus: lead.status,
          assignee: lead.assignee,
          submission: {
            ...sub,
            status: rawStatus === 'Approved' ? 'Documents_Approved' : rawStatus,
            copyableSummary: generateCopyableSummary(sub.formData, lead)
          },
          updatedAt: sub.updatedAt || lead.updatedAt
        })
      }
    })

    // Sort: Pending_Review first, then Documents_Approved, then newest
    submissions.sort((a, b) => {
      if (a.submission.status === 'Pending_Review' && b.submission.status !== 'Pending_Review') return -1
      if (b.submission.status === 'Pending_Review' && a.submission.status !== 'Pending_Review') return 1
      if (a.submission.status === 'Documents_Approved' && b.submission.status === 'Policy_Issued') return -1
      if (b.submission.status === 'Documents_Approved' && a.submission.status === 'Policy_Issued') return 1
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })

    // Policy Check Form: every submitted form waits for a check; a new policy PDF makes the policy "check pending" again
    const toCheck = submissions.filter(s => CHECK_STATUSES.includes(s.submission.status))
    const checks = await latestChecks(toCheck.map(s => s.leadId)).catch(e => { console.error('[policy checks]', e); return null })
    for (const s of toCheck) {
      const c = checks?.get(s.leadId)
      if (checks) s.policyCheck = c && c.policyPdfUrl === (s.submission.issuedPolicyPdfUrl || '') ? { result: c.result, problems: c.problems, by: c.by, at: c.at } : { result: 'PENDING' }
    }

    const stats = {
      total: submissions.length,
      pending: submissions.filter(s => s.submission.status === 'Pending_Review').length,
      docsApproved: submissions.filter(s => s.submission.status === 'Documents_Approved' || s.submission.status === 'Approved').length,
      policyIssued: submissions.filter(s => s.submission.status === 'Policy_Issued').length,
      reverted: submissions.filter(s => s.submission.status === 'Reverted').length
    }

    return NextResponse.json({ submissions, stats })
  } catch (err: any) {
    console.error('[manager submissions GET] Error:', err)
    return NextResponse.json({ error: 'Failed to fetch submissions', details: err?.message }, { status: 500 })
  }
}

// Payment modes where money is still due: need Due Date + Amount and manager approval
const CREDIT_MODES = ['credit', 'staff_salary', 'policy_api_ne_payment_levu', 'link_ready_rakhvi']

function parseDmy(v: any): Date | null {
  const m = String(v || '').trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])))
  const d = new Date(String(v || ''))
  return isNaN(d.getTime()) ? null : d
}

export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!canApprovePolicies(context)) {
    return NextResponse.json({ error: 'Forbidden: You do not have the right to approve policy forms.' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const {
      leadId, action, revertReason, notes, visibleToSalesPerson,
      policyNumber, provider, policyType, issuedPolicyPdfUrl,
      totalPremium, paidAmount, pendingAmount, paymentMode, startDate, endDate
    } = body

    if (!leadId) {
      return NextResponse.json({ error: 'leadId is required' }, { status: 400 })
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { assignee: true }
    })

    if (!lead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    }

    // Staff with the approval right only approve and revert, and never their own form
    if (!isPolicyReviewer(context.role)) {
      const issuing = ['UPLOAD_POLICY', 'UPLOAD_ISSUED_POLICY', 'ISSUE_POLICY', 'ATTACH_POLICY_PDF'].includes(action) && context.permissions.includes('policy.issue')
      if (!['APPROVE', 'APPROVE_DOCS', 'REVERT'].includes(action) && !issuing) {
        return NextResponse.json({ error: 'You can approve and revert forms. Only a Manager or Admin can issue the policy.' }, { status: 403 })
      }
      if (lead.assignedTo === context.userId) {
        return NextResponse.json({ error: 'This is your own form. A Manager or Admin must check it.' }, { status: 403 })
      }
    }

    const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
    const submission = cf.policySubmission || {}
    const managerName = context.name || context.fullName || 'Manager'

    // ==========================================
    // ACTION 1: APPROVE_DOCS (Documents Only)
    // ==========================================
    if (action === 'APPROVE' || action === 'APPROVE_DOCS') {
      // 'Approved' without a date is what older phone apps write just before calling this
      const waiting = submission.status === 'Pending_Review' || (submission.status === 'Approved' && !submission.documentsApprovedAt)
      if (!waiting) {
        return NextResponse.json({ error: 'This form is not waiting for approval. Please refresh the list.' }, { status: 409 })
      }
      const fd = submission.formData || {}
      const mode = String(fd.paymentMode || '')
      const fullyPaid = Number(fd.rsFromCustomer) > 0 && Number(fd.receivedAmount) >= Number(fd.rsFromCustomer)
      if (CREDIT_MODES.includes(mode) && !fullyPaid) {
        const amt = Number(fd.creditAmount)
        const due = parseDmy(fd.creditDueDate)
        if (!Number.isFinite(amt) || amt <= 0 || !due) {
          return NextResponse.json({ error: 'Credit payment needs a Due Date and Amount before approval.' }, { status: 400 })
        }
        // Staff's Salary: create the employee's upaad (advance) once, deducted in the due-date month
        if (mode === 'staff_salary' && !submission.upaadId) {
          const staffId = String(fd.staffSalaryUserId || lead.assignedTo || '')
          if (!staffId) return NextResponse.json({ error: "Staff's Salary needs the employee." }, { status: 400 })
          await ensureHrFeatureTables()
          const staff = await prisma.user.findUnique({ where: { id: staffId }, select: { fullName: true, email: true } })
          const ym = due.toISOString().slice(0, 7)
          const ins: any[] = await prisma.$queryRawUnsafe(
            `INSERT INTO hr_advances (user_id, user_name, kind, amount, reason, status, months, emi_amount, start_month, approved_by, approved_at, remarks)
             VALUES ($1, $2, 'advance', $3, $4, 'approved', 1, $3, $5, $6, NOW(), $7) RETURNING id::text`,
            staffId,
            staff?.fullName || staff?.email || 'Employee',
            amt,
            `Policy premium (Staff's Salary) – ${lead.clientName || ''} ${lead.vehicleNo || ''}`.trim(),
            ym,
            context.userId,
            `Auto from policy submission; approved by ${managerName}`
          )
          submission.upaadId = ins[0]?.id
          notifyLater({
            userId: staffId,
            title: '💸 Upaad added to your salary',
            body: `₹${amt} for ${lead.clientName || 'policy'} will be deducted from your ${ym} salary.`,
            type: 'info',
            entityType: 'hr_advance',
            entityId: ins[0]?.id,
          })
        }
      }
      const isVisibleToSales = visibleToSalesPerson !== undefined ? (visibleToSalesPerson === true) : true
      const historyEntry = {
        action: 'DOCUMENTS_APPROVED',
        by: managerName,
        userId: context.userId,
        timestamp: new Date().toISOString(),
        notes: notes || 'Form and documents approved by manager. Ready for insurance company issuance.'
      }

      const updatedSubmission = {
        ...submission,
        status: 'Documents_Approved',
        visibleToSalesPerson: isVisibleToSales,
        documentsApprovedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedBy: context.userId,
        reviewedByName: managerName,
        revertReason: null,
        history: [...(submission.history || []), historyEntry],
        updatedAt: new Date().toISOString()
      }

      await prisma.lead.update({
        where: { id: leadId },
        data: {
          status: 'In Progress',
          customFields: {
            ...cf,
            policySubmission: updatedSubmission
          }
        }
      })

      // Notify Sales Person
      if (lead.assignedTo) {
        notifyLater({
          userId: lead.assignedTo,
          title: `✅ Documents Approved: ${lead.clientName}`,
          body: `Manager ${managerName} approved the document bundle for ${lead.vehicleNo || lead.clientName}. It is now sent for external policy issuance.`,
          type: 'policy_approved',
          entityType: 'lead',
          entityId: leadId,
          data: { leadId, clientName: lead.clientName, vehicleNo: lead.vehicleNo, managerName }
        })
      }

      return NextResponse.json({
        success: true,
        message: 'Documents approved successfully. Ready for policy PDF upload once issued by insurer.'
      })
    }

    // ==========================================
    // ACTION 2: UPLOAD_ISSUED_POLICY
    // ==========================================
    if (action === 'UPLOAD_POLICY' || action === 'UPLOAD_ISSUED_POLICY' || action === 'ISSUE_POLICY') {
      const fdMode = String(submission.formData?.paymentMode || '')
      if (CREDIT_MODES.includes(fdMode) && !submission.documentsApprovedAt && submission.status !== 'Documents_Approved' && submission.status !== 'Policy_Issued') {
        return NextResponse.json({ error: 'This policy has a credit payment. A manager must approve it before the policy is issued.' }, { status: 409 })
      }
      // Mobile "Issue Policy" sends policy details without a PDF (uploaded later)
      if (action !== 'ISSUE_POLICY' && !issuedPolicyPdfUrl && !body.policyFileUrl) {
        return NextResponse.json({ error: 'Issued Policy PDF file URL is required' }, { status: 400 })
      }

      // Issuing again without a file keeps the PDF that is already there
      const finalPdfUrl = issuedPolicyPdfUrl || body.policyFileUrl || submission.issuedPolicyPdfUrl || null
      const finalPolicyNo = policyNumber || body.policyData?.policyNumber || submission.formData?.policyNumber || `POL-${(lead.vehicleNo || 'NA').replace(/[^a-zA-Z0-9]/g, '')}-${Date.now().toString().slice(-4)}`
      const finalProvider = provider || body.policyData?.provider || submission.formData?.provider || 'Torque Insurance'
      const finalType = policyType || body.policyData?.type || submission.formData?.policyType || 'Motor'
      const rawTotalPrem = parseFloat(totalPremium || body.policyData?.premiumAmount || submission.formData?.rsFromCustomer || submission.formData?.rate || '0') || 0
      const rawPaid = parseFloat(paidAmount !== undefined ? paidAmount : (submission.formData?.paidAmount || rawTotalPrem)) || 0
      const rawPending = Math.max(0, rawTotalPrem - rawPaid)
      const finalPaymentMode = paymentMode || submission.formData?.paymentMode || 'Cash'

      const policyStartDate = startDate ? new Date(startDate) : new Date()
      let policyEndDate = new Date(policyStartDate.getTime() + 365 * 24 * 3600 * 1000)
      if (endDate) {
        const parsed = new Date(endDate)
        if (!isNaN(parsed.getTime())) policyEndDate = parsed
      }

      const rawPolicyCount = body.policyCount !== undefined 
        ? parseFloat(body.policyCount) 
        : (body.policy_count !== undefined 
            ? parseFloat(body.policy_count) 
            : (submission.formData?.policyCount !== undefined ? parseFloat(submission.formData.policyCount) : 1.0))
      const finalPolicyCount = isNaN(rawPolicyCount) ? 1.0 : rawPolicyCount

      // 1. Create or Update Official Policy Record
      const existingPolicy = await prisma.policy.findFirst({
        where: { leadId }
      })

      let policyRecord = null
      if (existingPolicy) {
        policyRecord = await prisma.policy.update({
          where: { id: existingPolicy.id },
          data: {
            policyNumber: finalPolicyNo,
            provider: finalProvider,
            type: finalType,
            premiumAmount: rawTotalPrem,
            policyCount: finalPolicyCount,
            status: 'Active',
            startDate: policyStartDate,
            endDate: policyEndDate
          }
        })
      } else {
        policyRecord = await prisma.policy.create({
          data: {
            leadId,
            policyNumber: finalPolicyNo,
            provider: finalProvider,
            type: finalType,
            premiumAmount: rawTotalPrem,
            policyCount: finalPolicyCount,
            status: 'Active',
            startDate: policyStartDate,
            endDate: policyEndDate
          }
        })
      }

      // 2. Record Initial Payment in Transaction Ledger
      if (policyRecord && rawPaid > 0) {
        const existingTxn = await prisma.transaction.findFirst({
          where: { policyId: policyRecord.id, type: 'income' }
        })
        if (!existingTxn) {
          await prisma.transaction.create({
            data: {
              userId: context.userId,
              policyId: policyRecord.id,
              leadId,
              type: 'income',
              category: 'Policy Premium',
              amount: rawPaid,
              status: 'completed',
              paymentMethod: finalPaymentMode,
              referenceNumber: body.referenceNumber || null,
              description: `Initial premium for policy ${finalPolicyNo}`,
              date: new Date()
            }
          })
        }
      }

      // 2.4 Mark previous active/pending renewal records for this lead as Renewed
      try {
        await prisma.renewalRecord.updateMany({
          where: {
            leadId,
            renewalStatus: { in: ['Active', 'PendingRenewal'] },
            // a re-upload of the SAME policy must not mark its own record as renewed
            OR: [{ policyId: null }, { policyId: { not: policyRecord?.id } }],
          },
          data: {
            renewalStatus: 'Renewed',
            renewedAt: new Date()
          }
        })
      } catch (err) {
        console.warn('[submissions] Failed to mark previous renewal records as Renewed:', err)
      }

      // 2.5 Auto-create RenewalRecord for renewal lifecycle
      if (policyRecord) {
        try {
          const renewalData = {
              leadId,
              policyId: policyRecord.id,
              vehicleNo: lead.vehicleNo || null,
              clientName: lead.clientName || 'Unknown',
              clientPhone: lead.clientPhone || null,
              clientEmail: lead.clientEmail || null,
              policyNumber: finalPolicyNo,
              provider: finalProvider,
              policyType: finalType,
              premiumAmount: rawTotalPrem,
              policyCount: finalPolicyCount,
              policyStartDate: policyStartDate,
              policyEndDate: policyEndDate,
              renewalStatus: 'Active',
              createdBySalesId: lead.assignedTo || context.userId,
              documents: finalPdfUrl ? [finalPdfUrl] : []
          }
          const existingRenewal = await prisma.renewalRecord.findFirst({
            where: { policyId: policyRecord.id },
            select: { id: true },
          })
          if (existingRenewal) {
            await prisma.renewalRecord.update({ where: { id: existingRenewal.id }, data: renewalData })
          } else {
            await prisma.renewalRecord.create({ data: renewalData })
          }
        } catch (renewalErr) {
          console.warn('[submissions] Failed to create renewal record:', renewalErr)
        }
      }
      // 3. Update Lead CustomFields to Policy_Issued
      const historyEntry = {
        action: 'POLICY_ISSUED_UPLOADED',
        by: managerName,
        userId: context.userId,
        timestamp: new Date().toISOString(),
        notes: `Issued policy PDF uploaded by Manager. Policy #${finalPolicyNo} is now live.`
      }

      const updatedSubmission = {
        ...submission,
        status: 'Policy_Issued',
        policyId: policyRecord.id,
        policyNumber: finalPolicyNo,
        issuedPolicyPdfUrl: finalPdfUrl,
        ...(typeof visibleToSalesPerson === 'boolean' && { visibleToSalesPerson }),
        issuedAt: new Date().toISOString(),
        formData: {
          ...(submission.formData || {}),
          policyNumber: finalPolicyNo,
          provider: finalProvider,
          policyType: finalType,
          totalPremium: rawTotalPrem,
          paidAmount: rawPaid,
          pendingAmount: rawPending,
          paymentMode: finalPaymentMode,
          expDate: policyEndDate.toISOString().split('T')[0]
        },
        history: [...(submission.history || []), historyEntry],
        updatedAt: new Date().toISOString()
      }

      await prisma.lead.update({
        where: { id: leadId },
        data: {
          status: 'Won',
          expiryDate: policyEndDate,
          customFields: {
            ...cf,
            policySubmission: updatedSubmission
          }
        }
      })

      // 4. Automatically scrape/update Monthly Master Sheet for this month
      const currentMonthStr = new Date().toISOString().slice(0, 7)
      try {
        await updateMonthlyMasterSheet(currentMonthStr)
      } catch (sheetErr) {
        console.error('[manager submissions] Failed to update monthly master sheet:', sheetErr)
      }



      // 5. Notify Sales Person & Admin
      if (lead.assignedTo) {
        notifyLater({
          userId: lead.assignedTo,
          title: `🎉 Policy Issued: ${lead.clientName}`,
          body: `Official policy ${finalPolicyNo} (${finalProvider}) has been uploaded and is active. 1-year renewal tracking enabled.`,
          type: 'policy_issued',
          entityType: 'lead',
          entityId: leadId
        })
      }

      return NextResponse.json({
        success: true,
        message: `Policy ${finalPolicyNo} uploaded and issued successfully. Scraped to monthly master sheet.`,
        policy: policyRecord
      })
    }

    // ==========================================
    // ACTION 2b: ATTACH_POLICY_PDF (policy was issued without its PDF; dates and amounts stay)
    // ==========================================
    if (action === 'ATTACH_POLICY_PDF') {
      if (!issuedPolicyPdfUrl || typeof issuedPolicyPdfUrl !== 'string') {
        return NextResponse.json({ error: 'Issued Policy PDF file URL is required' }, { status: 400 })
      }
      if (submission.status !== 'Policy_Issued') {
        return NextResponse.json({ error: 'This policy has not been issued yet.' }, { status: 409 })
      }
      const now = new Date().toISOString()
      await prisma.lead.update({
        where: { id: leadId },
        data: {
          customFields: {
            ...cf,
            policySubmission: {
              ...submission,
              issuedPolicyPdfUrl,
              history: [...(submission.history || []), { action: 'POLICY_PDF_ADDED', by: managerName, userId: context.userId, timestamp: now }],
              updatedAt: now,
            },
          },
        },
      })
      if (submission.policyId) {
        await prisma.renewalRecord.updateMany({ where: { policyId: submission.policyId }, data: { documents: [issuedPolicyPdfUrl] } })
      }
      return NextResponse.json({ success: true, message: 'Policy PDF added.' })
    }

    // ==========================================
    // ACTION 3: REVERT
    // ==========================================
    if (action === 'REVERT') {
      // Older phone apps send the reason as `notes`
      const reason = String(revertReason || notes || '').trim()
      if (!reason) {
        return NextResponse.json({ error: 'Revert reason is required' }, { status: 400 })
      }
      if (!submission.status || submission.status === 'Draft') {
        return NextResponse.json({ error: 'This form has not been submitted yet.' }, { status: 409 })
      }

      const historyEntry = {
        action: 'REVERTED',
        by: managerName,
        userId: context.userId,
        timestamp: new Date().toISOString(),
        notes: reason
      }

      const updatedSubmission = {
        ...submission,
        status: 'Reverted',
        revertReason: reason,
        documentsApprovedAt: null,
        revertedAt: new Date().toISOString(),
        reviewedAt: new Date().toISOString(),
        reviewedBy: context.userId,
        reviewedByName: managerName,
        history: [...(submission.history || []), historyEntry],
        updatedAt: new Date().toISOString()
      }

      await prisma.lead.update({
        where: { id: leadId },
        data: {
          customFields: {
            ...cf,
            policySubmission: updatedSubmission
          }
        }
      })

      if (lead.assignedTo) {
        notifyLater({
          userId: lead.assignedTo,
          title: `⚠️ Document Revert: ${lead.clientName} (${lead.vehicleNo || 'Vehicle'})`,
          body: `Manager ${managerName} sent this form back: "${reason}". Please correct it and submit again.`,
          type: 'policy_reverted',
          entityType: 'lead',
          entityId: leadId
        })
      }

      return NextResponse.json({
        success: true,
        message: 'Submission reverted to sales executive.'
      })
    }

    // ==========================================
    // ACTION 4: TOGGLE_VISIBILITY
    // ==========================================
    if (action === 'TOGGLE_VISIBILITY') {
      const isVisible = visibleToSalesPerson === true
      const updatedSubmission = {
        ...submission,
        visibleToSalesPerson: isVisible,
        updatedAt: new Date().toISOString()
      }

      await prisma.lead.update({
        where: { id: leadId },
        data: {
          customFields: {
            ...cf,
            policySubmission: updatedSubmission
          }
        }
      })

      return NextResponse.json({ success: true, visibleToSalesPerson: isVisible })
    }

    return NextResponse.json({ error: 'Invalid action provided' }, { status: 400 })
  } catch (err: any) {
    console.error('[manager submissions action] Error:', err)
    return NextResponse.json({ error: 'Internal Server Error', details: err?.message }, { status: 500 })
  }
}
