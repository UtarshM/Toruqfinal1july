import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import { datasetFields, isQuotationGuideDataset } from '@/lib/quotationGuideData'
import { currentRows } from '../_lib/store'

export const dynamic = 'force-dynamic'

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v)
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}

/** GET ?dataset=NAME → CSV with the dataset's headers + current rows */
export async function GET(req: NextRequest) {
  const { error } = await validateAuth(req)
  if (error) return error
  const dataset = new URL(req.url).searchParams.get('dataset')
  if (!isQuotationGuideDataset(dataset)) return NextResponse.json({ error: 'Unknown dataset' }, { status: 400 })

  try {
    const rows = await currentRows(dataset)
    const cols = datasetFields(dataset).map((f) => f.key)
    for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k)
    const lines = [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))]
    // BOM so Excel reads Gujarati text as UTF-8
    const csv = '\uFEFF' + lines.join('\r\n')
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="quotation-guide-${dataset}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('[quotation-guide] template failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Failed to build sheet' }, { status: 500 })
  }
}
