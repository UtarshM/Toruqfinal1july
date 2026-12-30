import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { supabaseAdmin } from '@/lib/supabase-admin'
import prisma from '@/lib/prisma'
import { refusePolicyForm } from '@/lib/policy-reviewers'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import sharp from 'sharp'

const isPdfFile = (b: Buffer) => b.subarray(0, 1024).includes('%PDF')

/**
 * Photo or screenshot → upright JPEG, at most 2000 px (sharp on an A4 page). pdf-lib decodes PNG
 * screenshots in plain JavaScript, which takes seconds each, and full-size photos make huge PDFs.
 */
async function toSmallJpeg(file: Buffer): Promise<Buffer> {
  try {
    return await sharp(file)
      .rotate()
      .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 78 })
      .toBuffer()
  } catch {
    return file
  }
}

export const maxDuration = 60

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const bodyDocuments = body?.documents
    const bodyFormData = body?.formData

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        assignee: {
          select: { id: true, fullName: true, email: true, personalMobile: true, managerId: true }
        }
      }
    })

    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    const refused = refusePolicyForm(context, lead, true)
    if (refused) return refused

    const cf = (lead.customFields && typeof lead.customFields === 'object') ? (lead.customFields as any) : {}
    const submission = cf.policySubmission || { status: 'Draft', formData: {}, documents: [] }

    const rawDocuments = (Array.isArray(bodyDocuments) && bodyDocuments.length > 0)
      ? bodyDocuments
      : (submission.documents || [])

    if (rawDocuments.length === 0) {
      return NextResponse.json({ error: 'Please upload at least one document before converting to single PDF' }, { status: 400 })
    }

    // Sort documents by category order so multi-uploads appear grouped together in the merged PDF
    const categoryOrder = [
      'RC_BOOK', 'QUOTATION', 'PREVIOUS_POLICY', 'PAN_CARD', 'AADHAAR_CARD', 'GST_CERTIFICATE',
      'CHEQUE_PHOTO', 'INSPECTION_REPORT', 'VEHICLE_PHOTO', 'CONFIRMATION_SS', 'NCB_CONFIRMATION_SS',
      'IMP_DATE_SS', 'OTHER_DOCUMENTS',
    ]
    // Documents that go to the insurance company (the rest are internal only)
    const COMPANY_CATEGORIES = ['RC_BOOK', 'QUOTATION', 'PREVIOUS_POLICY', 'PAN_CARD', 'AADHAAR_CARD', 'GST_CERTIFICATE', 'CHEQUE_PHOTO', 'INSPECTION_REPORT']

    const documents = [...rawDocuments].sort((a, b) => {
      const rank = (c: string) => { const i = categoryOrder.indexOf(c); return i === -1 ? 999 : i }
      return rank(a.category) - rank(b.category)
    })

    const getDocCategoryIndex = (doc: any, list: any[] = documents) => {
      const categoryDocs = list.filter(d => d.category === doc.category)
      const idx = categoryDocs.findIndex(d => d.id === doc.id)
      return {
        current: idx + 1,
        total: categoryDocs.length
      }
    }

    const formData = bodyFormData || submission.formData || {}

    // Download every file once, all at the same time; both PDFs use the same copies
    const storageHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co').host
    const siteUrl = new URL('https://torque-crm-two.vercel.app')
    const files = new Map<any, Buffer>()
    const skipped = new Set<string>()
    await Promise.all(documents.map(async (doc: any) => {
      try {
        if (doc.storagePath) {
          const { data } = await supabaseAdmin.storage.from('documents').download(doc.storagePath)
          if (data) files.set(doc, Buffer.from(await data.arrayBuffer()))
        }
        if (!files.has(doc) && doc.filePath) {
          const url = new URL(doc.filePath, siteUrl)
          // Files saved while the site was on its earlier address
          if (url.host === 'admin-panel-delta-steel.vercel.app') url.host = siteUrl.host
          if (url.host === storageHost || url.host === siteUrl.host) {
            const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
            if (res.ok) files.set(doc, Buffer.from(await res.arrayBuffer()))
          }
        }
        const file = files.get(doc)
        if (file && !isPdfFile(file)) files.set(doc, await toSmallJpeg(file))
      } catch (dlErr) {
        console.warn(`[compile-pdf] Could not download doc ${doc.fileName}:`, dlErr)
      }
    }))

    const buildBundle = async (docs: any[]) => {
    // 1. Create a new merged PDF document for uploaded document files
    const mergedPdf = await PDFDocument.create()
    const fontBold = await mergedPdf.embedFont(StandardFonts.HelveticaBold)

    // 2. Append all uploaded Document Pages (PDFs & Images)
    for (let dIdx = 0; dIdx < docs.length; dIdx++) {
      const doc = docs[dIdx]
      const fileBuffer = files.get(doc)
      if (!fileBuffer) {
        skipped.add(doc.fileName || doc.category)
        continue
      }

      // Go by what the file really is; phone file names are often wrong
      const isPdf = isPdfFile(fileBuffer)
      const catInfo = getDocCategoryIndex(doc, docs)

      if (isPdf) {
        try {
          const externalPdf = await PDFDocument.load(fileBuffer)
          const copiedPages = await mergedPdf.copyPages(externalPdf, externalPdf.getPageIndices())
          copiedPages.forEach((p, pageIdx) => {
            // Draw category header banner on top of PDF page
            p.drawRectangle({
              x: 0,
              y: p.getHeight() - 40,
              width: p.getWidth(),
              height: 40,
              color: rgb(0.08, 0.12, 0.2)
            })

            const headerText = `${(doc.categoryLabel || doc.category).toUpperCase()} (File ${catInfo.current} of ${catInfo.total} - Page ${pageIdx + 1} of ${copiedPages.length})`
            p.drawText(headerText, {
              x: 25,
              y: p.getHeight() - 25,
              size: 10,
              font: fontBold,
              color: rgb(1, 1, 1)
            })

            mergedPdf.addPage(p)
          })
        } catch (pdfErr) {
          skipped.add(doc.fileName || doc.category)
          console.error(`[compile-pdf] Error copying pages from PDF ${doc.fileName}:`, pdfErr)
        }
      } else {
        // Image embedding (PNG, JPEG, etc.)
        try {
          const isJpg = fileBuffer[0] === 0xff && fileBuffer[1] === 0xd8
          const embeddedImage = isJpg ? await mergedPdf.embedJpg(fileBuffer) : await mergedPdf.embedPng(fileBuffer)

          const imgPage = mergedPdf.addPage([595.28, 841.89]) // A4
          const pSize = imgPage.getSize()

          // Header Banner on Image Page
          imgPage.drawRectangle({
            x: 0,
            y: pSize.height - 40,
            width: pSize.width,
            height: 40,
            color: rgb(0.08, 0.12, 0.2)
          })

          const headerText = `${(doc.categoryLabel || doc.category).toUpperCase()} (File ${catInfo.current} of ${catInfo.total})`
          imgPage.drawText(headerText, {
            x: 25,
            y: pSize.height - 25,
            size: 10,
            font: fontBold,
            color: rgb(1, 1, 1)
          })

          // Calculate aspect-ratio fit
          const imgDims = embeddedImage.scale(1)
          const availWidth = pSize.width - 50
          const availHeight = pSize.height - 70

          const scale = Math.min(availWidth / imgDims.width, availHeight / imgDims.height, 1)
          const finalW = imgDims.width * scale
          const finalH = imgDims.height * scale

          const posX = (pSize.width - finalW) / 2
          const posY = (availHeight - finalH) / 2 + 20

          imgPage.drawImage(embeddedImage, {
            x: posX,
            y: posY,
            width: finalW,
            height: finalH
          })
        } catch (imgErr) {
          skipped.add(doc.fileName || doc.category)
          console.error(`[compile-pdf] Error embedding image ${doc.fileName}:`, imgErr)
        }
      }
    }

      return mergedPdf
    }

    const mergedPdf = await buildBundle(documents)
    if (mergedPdf.getPageCount() === 0) {
      return NextResponse.json({ error: `These files could not be read: ${[...skipped].join(', ')}. Please upload them again as a JPG photo or a PDF without a password.` }, { status: 422 })
    }
    const companyDocs = documents.filter((d: any) => COMPANY_CATEGORIES.includes(d.category))

    // 4. Save both PDFs to Supabase Storage at the same time
    const stamp = Date.now()
    const store = async (pdf: PDFDocument, path: string) => {
      const { error: storeError } = await supabaseAdmin.storage
        .from('documents')
        .upload(path, Buffer.from(await pdf.save()), { contentType: 'application/pdf', upsert: true })
      if (storeError) console.error('[compile-pdf] Failed to upload PDF:', path, storeError)
      return storeError
    }
    const compiledStoragePath = `lead-documents/${id}/policy_bundle_${id}_${stamp}.pdf`
    // Company PDF (documents for the insurance company only)
    let companyStoragePath: string | null = companyDocs.length > 0 ? `lead-documents/${id}/company_documents_${id}_${stamp}.pdf` : null
    const [uploadError, companyError] = await Promise.all([
      store(mergedPdf, compiledStoragePath),
      companyStoragePath ? buildBundle(companyDocs).then((pdf) => store(pdf, companyStoragePath!)) : null,
    ])
    if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 })
    if (companyError) companyStoragePath = null
    const companyPdfUrl = companyStoragePath
      ? supabaseAdmin.storage.from('documents').getPublicUrl(companyStoragePath).data.publicUrl
      : null

    const { data: { publicUrl: compiledPublicUrl } } = supabaseAdmin.storage
      .from('documents')
      .getPublicUrl(compiledStoragePath)

    // 5. Update lead state
    const updatedSubmission = {
      ...submission,
      documents: rawDocuments,
      compiledPdfUrl: compiledPublicUrl,
      compiledStoragePath,
      companyPdfUrl,
      companyStoragePath,
      compiledAt: new Date().toISOString(),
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

    return NextResponse.json({
      success: true,
      compiledPdfUrl: compiledPublicUrl,
      companyPdfUrl,
      skipped: [...skipped],
      submission: updatedSubmission
    })
  } catch (err: any) {
    console.error('[policy-submission compile-pdf] Error:', err)
    return NextResponse.json({ error: 'Failed to compile single PDF bundle', details: err?.message }, { status: 500 })
  }
}
