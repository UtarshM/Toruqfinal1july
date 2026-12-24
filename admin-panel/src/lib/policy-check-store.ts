import prisma from './prisma'
import type { CheckForm } from './policy-check'

/** Every save is a new row, so older checks stay as history. The newest row counts. */
export type CheckResult = 'CHECKED' | 'PROBLEM'
export interface CheckSummary { result: CheckResult; problems: number; by: string; at: string; policyPdfUrl: string }

let ensured: Promise<void> | null = null
export function ensurePolicyChecks(): Promise<void> {
  ensured ??= createTable().catch((e) => { ensured = null; throw e })
  return ensured
}

async function createTable() {
  const found = await prisma.$queryRawUnsafe<any[]>(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'policy_checks'`)
  if (found.length) return
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(918273646)`),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS policy_checks (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        lead_id TEXT NOT NULL,
        policy_pdf_url TEXT NOT NULL,
        result TEXT NOT NULL CHECK (result IN ('CHECKED','PROBLEM')),
        problems INTEGER NOT NULL DEFAULT 0,
        form JSONB NOT NULL,
        saved_by TEXT NOT NULL,
        saved_by_name TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`),
    prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_policy_checks_lead ON policy_checks (lead_id, id DESC)`),
    // Reached only through this server, never with the public key
    prisma.$executeRawUnsafe(`ALTER TABLE policy_checks ENABLE ROW LEVEL SECURITY`),
  ])
}

const COLS = `result, problems, saved_by_name AS "by", created_at AS "at", policy_pdf_url AS "policyPdfUrl"`

/** Newest check of each lead. */
export async function latestChecks(leadIds: string[]): Promise<Map<string, CheckSummary>> {
  if (!leadIds.length) return new Map()
  await ensurePolicyChecks()
  const rows = await prisma.$queryRawUnsafe<(CheckSummary & { leadId: string })[]>(
    `SELECT DISTINCT ON (lead_id) lead_id AS "leadId", ${COLS} FROM policy_checks
      WHERE lead_id = ANY($1::text[]) ORDER BY lead_id, id DESC`, leadIds)
  return new Map(rows.map(({ leadId, ...r }) => [leadId, r]))
}

export async function checksOf(leadId: string): Promise<(CheckSummary & { form: CheckForm })[]> {
  await ensurePolicyChecks()
  return prisma.$queryRawUnsafe(
    `SELECT ${COLS}, form FROM policy_checks WHERE lead_id = $1 ORDER BY id DESC LIMIT 20`, leadId)
}

export async function saveCheck(c: { leadId: string; policyPdfUrl: string; result: CheckResult; problems: number; form: CheckForm; userId: string; userName: string }) {
  await ensurePolicyChecks()
  await prisma.$executeRawUnsafe(
    `INSERT INTO policy_checks (lead_id, policy_pdf_url, result, problems, form, saved_by, saved_by_name)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
    c.leadId, c.policyPdfUrl, c.result, c.problems, JSON.stringify(c.form), c.userId, c.userName)
}
