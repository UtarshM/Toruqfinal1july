import { NextRequest, NextResponse } from 'next/server'
import { validateAuth } from '@/lib/auth-guard'
import {
  DEFAULT_QUOTATION_GUIDE,
  QUOTATION_GUIDE_DATASETS,
  isQuotationGuideDataset,
  normalizeGuideRows,
} from '@/lib/quotationGuideData'
import { canEditGuide, loadSavedDatasets, resetDataset, saveDataset, validateRows } from './_lib/store'

export const dynamic = 'force-dynamic'

/** GET → { canEdit, datasets: { NAME: rows[] }, updatedAt: { NAME: iso } } (saved rows override bundled defaults) */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error) return error
  try {
    const saved = await loadSavedDatasets()
    const datasets: Record<string, unknown[]> = {}
    const updatedAt: Record<string, string> = {}
    for (const { name } of QUOTATION_GUIDE_DATASETS) {
      const s = saved.get(name)
      if (s && Array.isArray(s.rows)) {
        datasets[name] = normalizeGuideRows(name, s.rows)
        if (s.updatedAt) updatedAt[name] = s.updatedAt
      } else {
        datasets[name] = DEFAULT_QUOTATION_GUIDE[name] as unknown[]
      }
    }
    return NextResponse.json({ canEdit: canEditGuide(context), datasets, updatedAt })
  } catch (e) {
    console.error('[quotation-guide] GET failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Failed to load quotation guide' }, { status: 500 })
  }
}

/** PUT { dataset, rows } → replaces one dataset */
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error) return error
  if (!canEditGuide(context)) return NextResponse.json({ error: 'Only Super Admin or Manager can edit the quotation guide' }, { status: 403 })

  const raw = await req.text()
  if (raw.length > 4 * 1024 * 1024) return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
  let body: { dataset?: unknown; rows?: unknown } | null
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const dataset = body?.dataset
  if (!isQuotationGuideDataset(dataset)) return NextResponse.json({ error: 'Unknown dataset' }, { status: 400 })
  const v = validateRows(dataset, body?.rows)
  if (v.error || !v.rows) return NextResponse.json({ error: v.error }, { status: 400 })

  try {
    const updatedAt = await saveDataset(dataset, v.rows, context!.email || context!.userId)
    return NextResponse.json({ ok: true, dataset, rows: v.rows, updatedAt })
  } catch (e) {
    console.error('[quotation-guide] PUT failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Failed to save quotation guide' }, { status: 500 })
  }
}

/** DELETE ?dataset=NAME → resets the dataset to the bundled defaults */
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error) return error
  if (!canEditGuide(context)) return NextResponse.json({ error: 'Only Super Admin or Manager can edit the quotation guide' }, { status: 403 })
  const dataset = new URL(req.url).searchParams.get('dataset')
  if (!isQuotationGuideDataset(dataset)) return NextResponse.json({ error: 'Unknown dataset' }, { status: 400 })
  try {
    await resetDataset(dataset)
    return NextResponse.json({ ok: true, dataset, rows: DEFAULT_QUOTATION_GUIDE[dataset] })
  } catch (e) {
    console.error('[quotation-guide] DELETE failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Failed to reset dataset' }, { status: 500 })
  }
}
