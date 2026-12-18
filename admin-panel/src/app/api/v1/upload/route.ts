import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { supabaseAdmin } from '@/lib/supabase-admin'
import fs from 'fs'
import path from 'path'

export const dynamic = 'force-dynamic'

const ALLOWED_FOLDERS = new Set(['claims', 'policies', 'leads', 'documents', 'rto', 'fitness', 'loans', 'banners', 'misc'])
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv'])
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

export async function POST(req: NextRequest) {
  const { error } = await validateAuth(req)
  if (error) return error

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const requestedFolder = String(formData.get('folder') || 'claims')
    // Only known folders (prevents path traversal like "../../")
    const folder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : 'misc'

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'File is too large (max 15 MB).' }, { status: 413 })
    }
    const extLower = path.extname(file.name || '').toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(extLower)) {
      return NextResponse.json({ error: 'Only images, PDF, Word and Excel files are allowed.' }, { status: 415 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const originalName = file.name
    const ext = path.extname(originalName).toLowerCase() || ''
    const sanitizedBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_-]/g, '_')
    const fileName = `${Date.now()}_${sanitizedBase}${ext}`
    const storagePath = `${folder}/${fileName}`

    let publicUrl = ''

    // Attempt 1: Upload via Supabase Storage
    try {
      if (supabaseAdmin) {
        const { error: uploadError } = await supabaseAdmin.storage
          .from('documents')
          .upload(storagePath, buffer, {
            contentType: file.type || 'application/octet-stream',
            upsert: true
          })

        if (!uploadError) {
          const { data } = supabaseAdmin.storage.from('documents').getPublicUrl(storagePath)
          if (data?.publicUrl) {
            publicUrl = data.publicUrl
          }
        } else {
          console.warn('Supabase storage upload returned error, falling back to local:', uploadError.message)
        }
      }
    } catch (storageErr) {
      console.warn('Supabase storage exception, falling back to local:', storageErr)
    }

    // Attempt 2: Fallback to local public/uploads directory
    if (!publicUrl) {
      const localDir = path.join(process.cwd(), 'public', 'uploads', folder)
      if (!fs.existsSync(localDir)) {
        fs.mkdirSync(localDir, { recursive: true })
      }
      const localFilePath = path.join(localDir, fileName)
      fs.writeFileSync(localFilePath, buffer)
      publicUrl = `/uploads/${folder}/${fileName}`
    }

    return NextResponse.json({
      success: true,
      url: publicUrl,
      fileName: originalName,
      fileSize: file.size,
      mimeType: file.type
    })
  } catch (err: any) {
    console.error('File upload error:', err)
    return NextResponse.json({ error: err.message || 'File upload failed' }, { status: 500 })
  }
}
