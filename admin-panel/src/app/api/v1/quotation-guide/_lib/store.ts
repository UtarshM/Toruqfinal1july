import prisma from '@/lib/prisma'
import type { AuthContext } from '@/lib/auth-guard'
import {
  DEFAULT_QUOTATION_GUIDE,
  normalizeGuideRows,
  type QuotationGuideDataset,
} from '@/lib/quotationGuideData'

export const MAX_ROWS = 5000
export const MAX_BYTES = 2 * 1024 * 1024

let ensured = false
export async function ensureGuideTable() {
  if (ensured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_quotation_guide (
      dataset TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`)
  ensured = true
}

/** Super Admin, Admin and Manager can edit the guide; everyone else reads it. */
export function canEditGuide(ctx?: Pick<AuthContext, 'role' | 'permissions'> | null): boolean {
  if (!ctx) return false
  const r = (ctx.role || '').trim().toUpperCase()
  return (
    r === 'SUPER ADMIN' ||
    r === 'SUPER_ADMIN' ||
    r === 'ADMIN' ||
    (r.includes('MANAGER') && !r.includes('HR')) ||
    (ctx.permissions || []).includes('guide.edit') ||
    (ctx.permissions || []).includes('*')
  )
}

export async function loadSavedDatasets(): Promise<Map<string, { rows: unknown; updatedAt: string | null }>> {
  await ensureGuideTable()
  const rows: { dataset: string; data: unknown; updated_at: Date | null }[] = await prisma.$queryRawUnsafe(
    `SELECT dataset, data, updated_at FROM app_quotation_guide`
  )
  const out = new Map<string, { rows: unknown; updatedAt: string | null }>()
  for (const r of rows) {
    const data = typeof r.data === 'string' ? safeJson(r.data) : r.data
    out.set(r.dataset, { rows: data, updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null })
  }
  return out
}

/** Current rows of one dataset: saved rows, or the bundled defaults. */
export async function currentRows(name: QuotationGuideDataset): Promise<Record<string, unknown>[]> {
  const saved = (await loadSavedDatasets()).get(name)
  if (saved && Array.isArray(saved.rows)) return normalizeGuideRows(name, saved.rows)
  return DEFAULT_QUOTATION_GUIDE[name] as unknown as Record<string, unknown>[]
}

/** Validates + normalises rows. Returns an error message when the payload is not acceptable. */
export function validateRows(name: QuotationGuideDataset, rows: unknown): { rows?: Record<string, unknown>[]; error?: string } {
  if (!Array.isArray(rows)) return { error: 'rows must be an array' }
  if (rows.length > MAX_ROWS) return { error: `Too many rows (max ${MAX_ROWS})` }
  const bad = rows.findIndex((r) => !r || typeof r !== 'object' || Array.isArray(r))
  if (bad >= 0) return { error: `Row ${bad + 1} is not an object` }
  for (let i = 0; i < rows.length; i++) {
    for (const v of Object.values(rows[i] as Record<string, unknown>)) {
      if (v !== null && typeof v === 'object') return { error: `Row ${i + 1} has a nested value; only text, numbers and true/false are allowed` }
    }
  }
  const normalized = normalizeGuideRows(name, rows)
  if (JSON.stringify(normalized).length > MAX_BYTES) return { error: 'Data is too large (max 2 MB)' }
  return { rows: normalized }
}

export async function saveDataset(name: QuotationGuideDataset, rows: Record<string, unknown>[], by: string) {
  await ensureGuideTable()
  const res: { updated_at: Date }[] = await prisma.$queryRawUnsafe(
    `INSERT INTO app_quotation_guide (dataset, data, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
     ON CONFLICT (dataset) DO UPDATE SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     RETURNING updated_at`,
    name,
    JSON.stringify(rows),
    by
  )
  return res[0]?.updated_at ? new Date(res[0].updated_at).toISOString() : new Date().toISOString()
}

export async function resetDataset(name: QuotationGuideDataset) {
  await ensureGuideTable()
  await prisma.$executeRawUnsafe(`DELETE FROM app_quotation_guide WHERE dataset = $1`, name)
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
