import { NextRequest, NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { validateAuth } from '@/lib/auth-guard'
import { coerceGuideValue, datasetFields, isQuotationGuideDataset } from '@/lib/quotationGuideData'
import { MAX_ROWS, canEditGuide, saveDataset, validateRows } from '../_lib/store'

export const dynamic = 'force-dynamic'

const MAX_FILE_BYTES = 5 * 1024 * 1024

/**
 * POST multipart { file, dataset } — CSV or XLSX, first row = headers (dataset field names, case-insensitive).
 * ?preview=1 → { rows, columns, errors, warnings } without saving; otherwise saves when there are no errors.
 */
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error) return error
  if (!canEditGuide(context)) return NextResponse.json({ error: 'Only Super Admin or Manager can edit the quotation guide' }, { status: 403 })

  const preview = new URL(req.url).searchParams.get('preview') === '1'

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Expected multipart form data' }, { status: 400 })
  }
  const dataset = form.get('dataset')
  const file = form.get('file')
  if (!isQuotationGuideDataset(dataset)) return NextResponse.json({ error: 'Unknown dataset' }, { status: 400 })
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
  if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: 'File too large (max 5 MB)' }, { status: 400 })

  const name = (file.name || '').toLowerCase()
  const isCsv = name.endsWith('.csv') || file.type === 'text/csv'
  const isXlsx = name.endsWith('.xlsx') || name.endsWith('.xls')
  if (!isCsv && !isXlsx) return NextResponse.json({ error: 'Upload a .csv or .xlsx file' }, { status: 400 })

  let matrix: unknown[][]
  try {
    const buf = Buffer.from(await file.arrayBuffer())
    const wb = isCsv
      ? XLSX.read(buf.toString('utf8').replace(/^\uFEFF/, ''), { type: 'string', raw: true })
      : XLSX.read(buf, { type: 'buffer' })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    if (!sheet) return NextResponse.json({ error: 'The file has no sheets' }, { status: 400 })
    matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false }) as unknown[][]
  } catch (e) {
    return NextResponse.json({ error: `Could not read the file: ${e instanceof Error ? e.message : 'invalid format'}` }, { status: 400 })
  }

  const errors: string[] = []
  const warnings: string[] = []
  const fields = datasetFields(dataset)
  const byLower = new Map(fields.map((f) => [f.key.toLowerCase(), f]))

  const header = (matrix[0] || []).map((h) => String(h ?? '').trim())
  // column index → field (unknown headers are ignored)
  const colMap: ({ key: string; type: 'string' | 'number' | 'boolean' } | null)[] = header.map((h) => byLower.get(h.toLowerCase()) || null)
  const unknown = header.filter((h, i) => h && !colMap[i])
  if (unknown.length) warnings.push(`Ignored unknown columns: ${unknown.join(', ')}`)
  const present = new Set(colMap.filter(Boolean).map((f) => f!.key))
  if (present.size === 0) {
    errors.push(`No matching columns. Expected headers: ${fields.map((f) => f.key).join(', ')}`)
  } else {
    const missing = fields.filter((f) => !present.has(f.key)).map((f) => f.key)
    if (missing.length) warnings.push(`Missing columns (left blank): ${missing.join(', ')}`)
  }

  const rawRows: Record<string, unknown>[] = []
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i] || []
    if (line.every((c) => String(c ?? '').trim() === '')) continue
    const row: Record<string, unknown> = {}
    colMap.forEach((f, ci) => {
      if (!f) return
      let cell: unknown = line[ci] ?? ''
      // undo the formula-guard quote our template adds
      if (typeof cell === 'string' && /^'[=+\-@]/.test(cell)) cell = cell.slice(1)
      const v = coerceGuideValue(cell, f.type)
      if (v === undefined) {
        if (errors.length < 50) errors.push(`Row ${i + 1}, column "${f.key}": "${String(cell)}" is not a valid ${f.type}`)
        row[f.key] = f.type === 'number' ? 0 : false
      } else {
        row[f.key] = v
      }
    })
    rawRows.push(row)
  }
  if (rawRows.length === 0 && present.size > 0) errors.push('The sheet has no data rows')
  if (rawRows.length > MAX_ROWS) errors.push(`Too many rows (max ${MAX_ROWS})`)

  const v = validateRows(dataset, rawRows.slice(0, MAX_ROWS))
  if (v.error) errors.push(v.error)
  const rows = v.rows || []
  const columns = fields.map((f) => f.key)

  if (preview) return NextResponse.json({ dataset, rows, columns, errors, warnings })
  if (errors.length) return NextResponse.json({ error: errors[0], errors, warnings }, { status: 400 })

  try {
    const updatedAt = await saveDataset(dataset, rows, context!.email || context!.userId)
    return NextResponse.json({ ok: true, dataset, rows, columns, errors, warnings, updatedAt })
  } catch (e) {
    console.error('[quotation-guide] upload save failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Failed to save uploaded sheet' }, { status: 500 })
  }
}
