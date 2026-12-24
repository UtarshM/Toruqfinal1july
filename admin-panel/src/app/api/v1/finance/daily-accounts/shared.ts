// Shared helpers for the Hisab (daily accounts) API routes.
// Colocated non-route module: route.ts files may only export HTTP handlers.
import prisma from '@/lib/prisma'

let tableEnsured = false

/**
 * Creates the raw `daily_accounts` table if missing and upgrades older installs
 * (gadi-payment ledger) to the Hisab shape. Every statement is idempotent.
 *
 * Old rows: no entry_type -> treated as INCOME (they were payments received),
 * entry_date backfilled from created_at in IST, payment_mode 'Check' -> Other bucket.
 */
export async function ensureDailyAccountsTable() {
  if (tableEnsured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "daily_accounts" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "gadi_number" TEXT DEFAULT '',
      "note" TEXT DEFAULT '',
      "description" TEXT DEFAULT '',
      "amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "payment_mode" TEXT NOT NULL,
      "created_by" TEXT NOT NULL,
      "created_by_name" TEXT DEFAULT '',
      "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  const stmts = [
    `ALTER TABLE "daily_accounts" ALTER COLUMN "gadi_number" DROP NOT NULL`,
    `ALTER TABLE "daily_accounts" ALTER COLUMN "gadi_number" SET DEFAULT ''`,
    `ALTER TABLE "daily_accounts" ADD COLUMN IF NOT EXISTS "entry_type" TEXT NOT NULL DEFAULT 'INCOME'`,
    `ALTER TABLE "daily_accounts" ADD COLUMN IF NOT EXISTS "entry_date" DATE`,
    `ALTER TABLE "daily_accounts" ADD COLUMN IF NOT EXISTS "staff_name" TEXT DEFAULT ''`,
    `ALTER TABLE "daily_accounts" ADD COLUMN IF NOT EXISTS "staff_user_id" TEXT`,
    `UPDATE "daily_accounts"
       SET "entry_date" = ((("created_at" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'))::date
     WHERE "entry_date" IS NULL`,
    `ALTER TABLE "daily_accounts" ALTER COLUMN "entry_date" SET DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date)`,
    `CREATE INDEX IF NOT EXISTS "daily_accounts_created_at_idx" ON "daily_accounts"("created_at" DESC)`,
    `CREATE INDEX IF NOT EXISTS "daily_accounts_entry_date_idx" ON "daily_accounts"("entry_date")`,
    // Change log: every add / edit / delete with who did it and what changed
    `CREATE TABLE IF NOT EXISTS "daily_accounts_log" (
       "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       "entry_id" TEXT NOT NULL,
       "action" TEXT NOT NULL,
       "changed_by" TEXT NOT NULL,
       "changed_by_name" TEXT DEFAULT '',
       "entry_date" DATE,
       "before" JSONB,
       "after" JSONB,
       "changed_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
    `CREATE INDEX IF NOT EXISTS "daily_accounts_log_date_idx" ON "daily_accounts_log"("entry_date", "changed_at" DESC)`,
    `CREATE INDEX IF NOT EXISTS "daily_accounts_log_entry_idx" ON "daily_accounts_log"("entry_id")`,
    // Categories (made by Admin / Manager, picked from a drop-down when adding an entry)
    `ALTER TABLE "daily_accounts" ADD COLUMN IF NOT EXISTS "category" TEXT DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS "hisab_categories" (
       "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       "name" TEXT NOT NULL,
       "type" TEXT NOT NULL DEFAULT 'BOTH',
       "active" BOOLEAN NOT NULL DEFAULT true,
       "created_by" TEXT,
       "created_by_name" TEXT DEFAULT '',
       "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "hisab_categories_name_uq" ON "hisab_categories"(LOWER("name"))`,
  ]
  for (const sql of stmts) {
    await prisma.$executeRawUnsafe(sql).catch((e) => {
      console.warn('[DailyAccounts] schema upgrade step failed:', e?.message)
    })
  }
  tableEnsured = true
}

/** Hisab: Admin, Manager and Accountant, and staff given "Hisab: see" (lib/access.ts) */
export function canViewOrEditDailyAccounts(context: { role: string; email?: string | null; permissions?: string[] }) {
  if ((context.permissions || []).includes('hisab.view')) return true
  return canViewHisabByRole(context)
}

/** Changing and deleting entries needs "Hisab: add and change" */
export function canEditHisab(context: { role: string; email?: string | null; permissions?: string[] }) {
  if ((context.permissions || []).includes('hisab.edit')) return true
  return canViewHisabByRole(context)
}

/** Adding also works with "Hisab: add only", which never opens, changes or deletes entries */
export function canAddHisab(context: { role: string; email?: string | null; permissions?: string[] }) {
  return canEditHisab(context) || (context.permissions || []).includes('hisab.add')
}

function canViewHisabByRole(context: { role: string; email?: string | null }) {
  const roleUpper = (context.role || '').toUpperCase()
  const isSuperAdmin =
    roleUpper === 'SUPER ADMIN' ||
    roleUpper === 'SUPER_ADMIN' ||
    roleUpper.includes('SUPER') ||
    (context.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
  const isAdmin = roleUpper === 'ADMIN' || roleUpper.includes('ADMIN')
  const isManager = roleUpper === 'MANAGER' || (roleUpper.includes('MANAGER') && !roleUpper.includes('HR'))
  const isAccountant =
    roleUpper === 'ACCOUNTANT' || roleUpper.includes('ACCOUNT') || roleUpper.includes('FINANCE')
  return isSuperAdmin || isAdmin || isManager || isAccountant
}

/** Today's date in IST as YYYY-MM-DD. */
export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
}

/** Returns the date string if it is a real YYYY-MM-DD calendar date, else null. */
export function parseDateParam(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null
  return s
}

/**
 * Accepts YYYY-MM-DD or DD/MM/YYYY (also DD-MM-YYYY) from request bodies and
 * returns a validated ISO YYYY-MM-DD, else null. The UI shows DD/MM/YYYY.
 */
export function parseDateInput(v: unknown): string | null {
  const s = String(v ?? '').trim()
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (dmy) return parseDateParam(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`)
  return parseDateParam(s)
}

/** Sentinel for the `staff` list filter / byStaff group of entries with no staff. */
export const NO_STAFF_KEY = '__none__'

/** Normalises a payment mode to Cash / Online / Other (legacy 'Check' -> Other). */
export function normalizeMode(v: unknown): 'Cash' | 'Online' | 'Other' | null {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'cash') return 'Cash'
  if (s === 'online') return 'Online'
  if (s === 'other' || s === 'check' || s === 'cheque') return 'Other'
  return null
}

export function normalizeType(v: unknown): 'INCOME' | 'EXPENSE' | null {
  const s = String(v ?? '').trim().toUpperCase()
  if (s === 'INCOME') return 'INCOME'
  if (s === 'EXPENSE') return 'EXPENSE'
  return null
}

/** SQL expressions shared by list + summary. */
export const MODE_BUCKET_SQL = `CASE WHEN LOWER(payment_mode) = 'cash' THEN 'cash' WHEN LOWER(payment_mode) = 'online' THEN 'online' ELSE 'other' END`
export const KIND_SQL = `CASE WHEN UPPER(COALESCE(entry_type, 'INCOME')) = 'EXPENSE' THEN 'expense' ELSE 'income' END`


// ───────────── change log ─────────────
const LOG_FIELDS = ['entry_date', 'entry_type', 'amount', 'payment_mode', 'category', 'description', 'note', 'staff_name', 'staff_user_id', 'gadi_number']

/** Current values of one entry (for the change log). */
export async function snapshotEntry(id: string): Promise<Record<string, unknown> | null> {
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT to_char(entry_date, 'YYYY-MM-DD') AS entry_date, entry_type, amount::float AS amount, payment_mode,
            COALESCE(category, '') AS category, description, note, staff_name, staff_user_id, gadi_number
       FROM "daily_accounts" WHERE id = $1::uuid`,
    id
  )
  return rows[0] || null
}

/** Record an add / edit / delete. Never throws (logging must not block the action). */
export async function logHisabChange(
  entryId: string,
  action: 'create' | 'update' | 'delete',
  ctx: { userId: string; email?: string | null },
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
) {
  try {
    if (action === 'update' && before && after) {
      const changed = LOG_FIELDS.some((f) => String(before[f] ?? '') !== String(after[f] ?? ''))
      if (!changed) return
    }
    const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } }).catch(() => null)
    const day = String((after || before || {})['entry_date'] || '') || null
    await prisma.$executeRawUnsafe(
      `INSERT INTO "daily_accounts_log" (entry_id, action, changed_by, changed_by_name, entry_date, before, after)
       VALUES ($1, $2, $3, $4, $5::date, $6::jsonb, $7::jsonb)`,
      entryId,
      action,
      ctx.userId,
      u?.fullName || ctx.email || 'Staff',
      day,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null
    )
  } catch (e) {
    console.warn('[DailyAccounts] change log failed:', (e as Error)?.message)
  }
}
