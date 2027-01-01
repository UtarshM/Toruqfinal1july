// Shared helpers for the Hisab (daily accounts) API routes.
// Colocated non-route module: route.ts files may only export HTTP handlers.
import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { notifyManyLater } from '@/lib/notify'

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
    // Edits and deletes that wait for a Manager / Admin. status: pending, approved, rejected, replaced
    `CREATE TABLE IF NOT EXISTS "hisab_change_requests" (
       "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       "entry_id" UUID NOT NULL,
       "action" TEXT NOT NULL,
       "before" JSONB NOT NULL,
       "after" JSONB,
       "status" TEXT NOT NULL DEFAULT 'pending',
       "requested_by" TEXT NOT NULL,
       "requested_by_name" TEXT NOT NULL DEFAULT '',
       "requested_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       "decided_by" TEXT,
       "decided_by_name" TEXT,
       "decided_at" TIMESTAMPTZ,
       "reason" TEXT
     )`,
    // One waiting request per entry; also makes the pending list fast
    `CREATE UNIQUE INDEX IF NOT EXISTS "hisab_change_requests_pending_uq" ON "hisab_change_requests"("entry_id") WHERE "status" = 'pending'`,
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

/** Only Admin and Manager change entries directly and approve what others ask for. Never given as a right. */
export function canApproveHisab(context: { role: string; email?: string | null }) {
  const r = hisabRole(context)
  return r.isSuperAdmin || r.isAdmin || r.isManager
}

function canViewHisabByRole(context: { role: string; email?: string | null }) {
  return canApproveHisab(context) || hisabRole(context).isAccountant
}

function hisabRole(context: { role: string; email?: string | null }) {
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
  return { isSuperAdmin, isAdmin, isManager, isAccountant }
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

export const sameEntry = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  LOG_FIELDS.every((f) => String(a[f] ?? '') === String(b[f] ?? ''))

export async function userName(ctx: { userId: string; email?: string | null }) {
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { fullName: true } }).catch(() => null)
  return u?.fullName || ctx.email || 'Staff'
}

/** Current values of one entry (for the change log). */
export async function snapshotEntry(id: string, db: Prisma.TransactionClient = prisma, lock = false): Promise<Record<string, unknown> | null> {
  const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT to_char(entry_date, 'YYYY-MM-DD') AS entry_date, entry_type, amount::float AS amount, payment_mode,
            COALESCE(category, '') AS category, description, note, staff_name, staff_user_id, gadi_number
       FROM "daily_accounts" WHERE id = $1::uuid${lock ? ' FOR UPDATE' : ''}`,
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
  after: Record<string, unknown> | null,
  /** e.g. ", approved by …" after the person's name */
  suffix = ''
) {
  try {
    if (action === 'update' && before && after && sameEntry(before, after)) return
    const day = String((after || before || {})['entry_date'] || '') || null
    await prisma.$executeRawUnsafe(
      `INSERT INTO "daily_accounts_log" (entry_id, action, changed_by, changed_by_name, entry_date, before, after)
       VALUES ($1, $2, $3, $4, $5::date, $6::jsonb, $7::jsonb)`,
      entryId,
      action,
      ctx.userId,
      (await userName(ctx)) + suffix,
      day,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null
    )
  } catch (e) {
    console.warn('[DailyAccounts] change log failed:', (e as Error)?.message)
  }
}


// ───────────── edits and deletes that need approval ─────────────
export const entryText = (e: Record<string, unknown>) =>
  `${e.entry_type === 'EXPENSE' ? 'Expense' : 'Income'} ₹${Number(e.amount || 0).toLocaleString('en-IN')} · ${e.payment_mode || ''}${e.category ? ` · ${e.category}` : ''}${e.description ? ` · ${e.description}` : ''}`

/** Saves the change as a request and tells the Managers and Admins. The entry itself is not touched. */
export async function requestHisabChange(
  ctx: { userId: string; email?: string | null },
  entryId: string,
  action: 'update' | 'delete',
  before: Record<string, unknown>,
  after: Record<string, unknown> | null
) {
  const name = await userName(ctx)
  await prisma.$transaction(async (tx) => {
    await snapshotEntry(entryId, tx, true) // two requests for one entry wait for each other
    await closePendingRequests(entryId, tx)
    await tx.$executeRawUnsafe(
      `INSERT INTO "hisab_change_requests" (entry_id, action, before, after, requested_by, requested_by_name)
       VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb, $5, $6)`,
      entryId, action, JSON.stringify(before), after ? JSON.stringify(after) : null, ctx.userId, name
    )
  })
  const people = await prisma.user.findMany({
    where: { isActive: true, role: { name: { in: ['Super Admin', 'Admin', 'Manager'], mode: 'insensitive' } } },
    select: { id: true },
  })
  notifyManyLater(people.map((p) => p.id), {
    title: action === 'delete' ? 'Hisab delete needs approval' : 'Hisab edit needs approval',
    body: `${name}: ${entryText(before)}`,
    type: 'action',
    entityType: 'hisab',
    entityId: entryId,
  })
}

/** A newer request, or a direct change by a Manager, makes the waiting one out of date. */
export async function closePendingRequests(entryId: string, db: Prisma.TransactionClient = prisma) {
  await db.$executeRawUnsafe(
    `UPDATE "hisab_change_requests" SET status = 'replaced', decided_at = NOW() WHERE entry_id = $1::uuid AND status = 'pending'`,
    entryId
  )
}

const LABELS: Record<string, string> = {
  entry_date: 'Date',
  entry_type: 'Type',
  amount: 'Amount',
  payment_mode: 'Mode',
  category: 'Category',
  description: 'Description',
  note: 'Note',
  staff_name: 'Staff',
  gadi_number: 'Vehicle',
}

export const ymdToDmy = (v: unknown) => {
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v ?? '')
}
const show = (field: string, v: unknown) => (field === 'entry_date' ? ymdToDmy(v) : v === null || v === undefined ? '' : String(v))

/** What differs between two versions of an entry, ready to show */
export const entryChanges = (before: Record<string, unknown>, after: Record<string, unknown>) =>
  Object.keys(LABELS)
    .filter((f) => String(before[f] ?? '') !== String(after[f] ?? ''))
    .map((f) => ({ field: f, label: LABELS[f], from: show(f, before[f]), to: show(f, after[f]) }))
