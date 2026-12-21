import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import prisma from '@/lib/prisma'
import { refusePolicyForm } from '@/lib/policy-reviewers'

function formatToDateMonthYear(dateVal: any): string {
  if (!dateVal) return ''
  const str = String(dateVal).trim()
  if (!str || str === 'N/A' || str === 'NA') return ''

  // Pure DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0')
    const mm = dmyMatch[2].padStart(2, '0')
    const yyyy = dmyMatch[3]
    return `${dd}/${mm}/${yyyy}`
  }

  // Pure YYYY-MM-DD
  const pureYmdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/)
  if (pureYmdMatch) {
    const yyyy = pureYmdMatch[1]
    const mm = pureYmdMatch[2].padStart(2, '0')
    const dd = pureYmdMatch[3].padStart(2, '0')
    return `${dd}/${mm}/${yyyy}`
  }

  // Parse as Date with IST (Asia/Kolkata) timezone
  const d = new Date(dateVal)
  if (!isNaN(d.getTime())) {
    let ms = d.getTime()
    const utcHours = d.getUTCHours()
    const utcMinutes = d.getUTCMinutes()
    if (utcHours === 18 && utcMinutes >= 28 && utcMinutes <= 30) {
      ms += (30 - utcMinutes) * 60 * 1000 + 1000
    }
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(ms))
  }

  return str
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req, 'leads.view')
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id } = await params
    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        assignee: {
          select: { id: true, fullName: true, email: true, personalMobile: true, managerId: true }
        }
      }
    })

    if (!lead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    }
    const refused = refusePolicyForm(context, lead, true)
    if (refused) return refused

    const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
    const submission = cf.policySubmission || null

    // Get manager info if assignee has a managerId
    let managerInfo = null
    if (lead.assignee?.managerId) {
      managerInfo = await prisma.user.findUnique({
        where: { id: lead.assignee.managerId },
        select: { id: true, fullName: true, email: true, personalMobile: true }
      })
    }

    return NextResponse.json({
      lead: {
        id: lead.id,
        clientName: lead.clientName,
        clientPhone: lead.clientPhone,
        vehicleNo: lead.vehicleNo,
        expiryDate: lead.expiryDate,
        status: lead.status,
        assignee: lead.assignee,
        manager: managerInfo
      },
      submission: submission || {
        status: 'Draft',
        formData: {
          policyType: 'Nil Dep with 100% IMT 23',
          vehicleClass: 'Private Vehicle',
          vehicleSub: 'LMV',
          vehicleType: 'Private Vehicle → LMV',
          customerType: 'Existing',
          customerCategory: 'OPC-Our Premium Customer',
          regNo: lead.vehicleNo || '',
          rate: '',
          rateConfirmationSS: 'YES',
          rsFromCustomer: '',
          description: '',
          otherWorks: '',
          paymentMode: 'cash',
          ncb: 'with ncb',
          expDate: lead.expiryDate ? formatToDateMonthYear(lead.expiryDate) : '',
          mobileNo1: lead.clientPhone || '',
          mobileNo2: cf.phone2 || cf.mobile2 || '',
          ncbConfirmation: 'Yes',
          impDateMsgSS: 'Yes',
          hpDetails: 'As per RC',
          vehiclePhoto: 'n.a.',
          bodyTypeMatched: 'n.a.',
          googleFormSubmitted: 'YES',
          noJackCoverConfirmationSS: 'N.A.',
          idvBreakup: '',
          newName: '',
          dueDate: '',
          inspectionStatus: 'Not Applicable',
          mparivahanRcStatus: '',
          amountDueDateMsgSS: '',
          creditPaymentMsg: ''
        },
        documents: [],
        compiledPdfUrl: null,
        revertReason: null,
        submittedAt: null,
        reviewedAt: null,
        history: []
      }
    })
  } catch (err: any) {
    console.error('[policy-submission GET] Error:', err)
    return NextResponse.json({ error: 'Failed to fetch policy submission', details: err?.message }, { status: 500 })
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id } = await params
    const body = await req.json()
    const { formData, document, documents } = body

    const lead = await prisma.lead.findUnique({ where: { id } })
    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    const refused = refusePolicyForm(context, lead)
    if (refused) return refused

    const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
    const existingSubmission = cf.policySubmission || {
      status: 'Draft',
      formData: {},
      documents: [],
      compiledPdfUrl: null,
      history: []
    }

    let updatedDocs = existingSubmission.documents || []

    if (document && document.category) {
      const docEntry = {
        id: document.id || `doc_${Date.now()}`,
        category: document.category,
        categoryLabel: document.categoryLabel || document.category,
        fileName: document.fileName || 'document.jpg',
        savedFileName: document.savedFileName || document.fileName || 'document.jpg',
        filePath: document.filePath,
        storagePath: document.storagePath || null,
        fileSize: document.fileSize || 0,
        fileType: document.fileType || 'image/jpeg',
        uploadedAt: new Date().toISOString(),
        uploadedBy: context.userId
      }
      const otherDocs = updatedDocs.filter((d: any) => d.category !== document.category)
      const categoryDocs = updatedDocs.filter((d: any) => d.category === document.category && d.id !== docEntry.id)
      if (categoryDocs.length >= 15) {
        return NextResponse.json({ error: `Cannot upload more than 15 files for ${document.categoryLabel || document.category}` }, { status: 400 })
      }
      updatedDocs = [...otherDocs, ...categoryDocs, docEntry]
    } else if (Array.isArray(documents)) {
      updatedDocs = documents
    }

    const updatedSubmission = {
      ...existingSubmission,
      formData: formData ? {
        ...(existingSubmission.formData || {}),
        ...formData
      } : (existingSubmission.formData || {}),
      documents: updatedDocs,
      compiledPdfUrl: document ? null : existingSubmission.compiledPdfUrl,
      updatedAt: new Date().toISOString()
    }

    await prisma.lead.update({
      where: { id },
      data: {
        customFields: {
          ...cf,
          policySubmission: updatedSubmission
        }
      }
    })

    return NextResponse.json({ success: true, submission: updatedSubmission })
  } catch (err: any) {
    console.error('[policy-submission POST] Error:', err)
    return NextResponse.json({ error: 'Failed to save policy submission', details: err?.message }, { status: 500 })
  }
}
