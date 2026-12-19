import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { supabaseAdmin } from '@/lib/supabase-admin'
import prisma from '@/lib/prisma'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'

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

    const buildBundle = async (docs: any[]) => {
    // 1. Create a new merged PDF document for uploaded document files
    const mergedPdf = await PDFDocument.create()
    const fontBold = await mergedPdf.embedFont(StandardFonts.HelveticaBold)

    // 2. Append all uploaded Document Pages (PDFs & Images)
    for (let dIdx = 0; dIdx < docs.length; dIdx++) {
      const doc = docs[dIdx]
      let fileBuffer: Buffer | null = null

      try {
        if (doc.storagePath) {
          const { data: fileData, error: downloadError } = await supabaseAdmin.storage
            .from('documents')
            .download(doc.storagePath)

          if (!downloadError && fileData) {
            fileBuffer = Buffer.from(await fileData.arrayBuffer())
          }
        }

        if (!fileBuffer && doc.filePath) {
          const fileUrl = doc.filePath.startsWith('http') ? doc.filePath : `https://admin-panel-delta-steel.vercel.app${doc.filePath}`
          const fetchRes = await fetch(fileUrl)
          if (fetchRes.ok) {
            fileBuffer = Buffer.from(await fetchRes.arrayBuffer())
          }
        }
      } catch (dlErr) {
        console.warn(`[compile-pdf] Could not download doc ${doc.fileName}:`, dlErr)
      }

      if (!fileBuffer) {
        console.warn(`[compile-pdf] Document buffer empty for ${doc.fileName}`)
        continue
      }

      const isPdf = doc.fileName?.toLowerCase().endsWith('.pdf') || doc.fileType === 'application/pdf'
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
          console.error(`[compile-pdf] Error copying pages from PDF ${doc.fileName}:`, pdfErr)
        }
      } else {
        // Image embedding (PNG, JPEG, etc.)
        try {
          const isJpg = doc.fileName?.toLowerCase().endsWith('.jpg') || doc.fileName?.toLowerCase().endsWith('.jpeg')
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
          console.error(`[compile-pdf] Error embedding image ${doc.fileName}:`, imgErr)
        }
      }
    }

      return mergedPdf
    }

    const mergedPdf = await buildBundle(documents)
    const companyDocs = documents.filter((d: any) => COMPANY_CATEGORIES.includes(d.category))

    // 4. Save consolidated PDF to Supabase Storage
    const compiledFileName = `policy_bundle_${id}_${Date.now()}.pdf`
    const compiledStoragePath = `lead-documents/${id}/${compiledFileName}`
    const pdfBytes = await mergedPdf.save()

    // Company PDF (documents for the insurance company only)
    let companyPdfUrl: string | null = null
    let companyStoragePath: string | null = null
    if (companyDocs.length > 0) {
      const companyPdf = await buildBundle(companyDocs)
      companyStoragePath = `lead-documents/${id}/company_documents_${id}_${Date.now()}.pdf`
      const { error: cErr } = await supabaseAdmin.storage
        .from('documents')
        .upload(companyStoragePath, Buffer.from(await companyPdf.save()), { contentType: 'application/pdf', upsert: true })
      if (!cErr) {
        companyPdfUrl = supabaseAdmin.storage.from('documents').getPublicUrl(companyStoragePath).data.publicUrl
      } else {
        console.error('[compile-pdf] Failed to upload company PDF:', cErr)
      }
    }

    const { error: uploadError } = await supabaseAdmin.storage
      .from('documents')
      .upload(compiledStoragePath, Buffer.from(pdfBytes), {
        contentType: 'application/pdf',
        upsert: true
      })

    if (uploadError) {
      console.error('[compile-pdf] Failed to upload compiled PDF:', uploadError)
      return NextResponse.json({ error: uploadError.message }, { status: 500 })
    }

    const { data: { publicUrl: compiledPublicUrl } } = supabaseAdmin.storage
      .from('documents')
      .getPublicUrl(compiledStoragePath)

    // 5. Update lead state
    const updatedSubmission = {
      ...submission,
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
      submission: updatedSubmission
    })
  } catch (err: any) {
    console.error('[policy-submission compile-pdf] Error:', err)
    return NextResponse.json({ error: 'Failed to compile single PDF bundle', details: err?.message }, { status: 500 })
  }
}
