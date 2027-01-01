/**
 * Access rights: what a staff member may do, on top of the old role permissions.
 *
 * Every person keeps their role. A role brings its default rights (ROLES below),
 * and Admin or Manager can give one person extra rights without changing the role.
 * Extra rights are stored as that person's own permissions (User.permissions), named by `key`.
 *
 * `bundle` lists the old permission names a right also unlocks, so screens and server
 * actions that still check old names honour the right too.
 */
import prisma from './prisma'

export type RoleTag = 'MANAGER' | 'HR' | 'ACCOUNTANT' | 'SALES' | 'CLAIMS' | 'RTO' | 'CRM' | 'FIELD' | 'LOAN' | 'VIEWER' | 'OTHER'

export interface AccessRight {
  key: string
  group: string
  label: string
  hint: string
  /** Roles that have this right without it being given */
  roles: RoleTag[]
  /** Old permission names this right also unlocks */
  bundle: string[]
}

export const ACCESS: AccessRight[] = [
  { key: 'leads.see_all', group: 'Lists and policies', label: "See all staff's work", hint: "Lists, customers, quotations, visits and policies of every staff member, not only their own", roles: ['MANAGER', 'HR'], bundle: ['lead.view', 'leads.view'] },
  { key: 'leads.assign', group: 'Lists and policies', label: 'Allot and move lists', hint: 'Give customers to staff and move them between staff', roles: ['MANAGER'], bundle: ['lead.assign', 'leads.assign', 'lead.change_status'] },
  { key: 'leads.import', group: 'Lists and policies', label: 'Import lists', hint: 'Import Excel and Google Sheets, see imported spreadsheets', roles: [], bundle: ['lead.import', 'leads.import', 'data.view'] },
  { key: 'policy.approve', group: 'Lists and policies', label: 'Approve policies', hint: "Check, approve and revert other staff's policy forms (never their own)", roles: ['MANAGER'], bundle: [] },
  { key: 'policy.check', group: 'Lists and policies', label: 'Policy Check', hint: "Fill the Policy Check Form for other staff's policies. Cannot approve or revert", roles: ['MANAGER'], bundle: [] },
  { key: 'policy.issue', group: 'Lists and policies', label: 'Issue policies', hint: 'Enter the policy number and upload the issued policy PDF', roles: ['MANAGER'], bundle: [] },
  { key: 'guide.edit', group: 'Rates', label: 'Edit Quotation Guide', hint: 'Change the Quotation Guide tables', roles: ['MANAGER'], bundle: [] },
  { key: 'rates.settings', group: 'Rates', label: 'Rate settings', hint: 'Companies, categories and Quotation Relationship', roles: [], bundle: ['rate.view', 'rate.configure_tables', 'rate.edit_rules', 'rate.manage_addons'] },
  { key: 'profit.view', group: 'Rates', label: 'See profit and margin', hint: 'Profit and margin % everywhere in the app', roles: [], bundle: [] },
  { key: 'crm.all', group: 'Work desks', label: 'CRM (all customers)', hint: "CRM pipeline and visits of every staff member", roles: ['CRM', 'MANAGER'], bundle: ['crm.view', 'crm.create', 'crm.edit', 'crm.manage_followups', 'visit.view', 'visit.create'] },
  { key: 'crm.revenue', group: 'Work desks', label: 'CRM revenue', hint: 'Revenue figures in CRM', roles: ['CRM', 'MANAGER'], bundle: ['crm.view', 'crm.view_revenue'] },
  { key: 'claims.all', group: 'Work desks', label: 'Claims', hint: 'See and work on all claims', roles: ['CLAIMS', 'MANAGER'], bundle: ['claims.view', 'claims.create', 'claims.edit', 'claims.update_status', 'claims.upload_documents', 'data.manage_documents'] },
  { key: 'rto.all', group: 'Work desks', label: 'RTO and Vahan', hint: 'See, change and delete RTO work', roles: ['RTO', 'MANAGER', 'HR'], bundle: ['rto.view', 'rto.create', 'rto.edit', 'rto.update_status', 'rto.track_payment'] },
  { key: 'dl.all', group: 'Work desks', label: 'Driving licence', hint: 'Change and delete driving licence work', roles: ['RTO', 'MANAGER', 'HR'], bundle: [] },
  { key: 'fitness.all', group: 'Work desks', label: 'Fitness', hint: 'See and work on all fitness work', roles: ['MANAGER'], bundle: ['fitness.view', 'fitness.create', 'fitness.edit', 'fitness.update_status'] },
  { key: 'loans.all', group: 'Work desks', label: 'Loans', hint: 'All vehicle loans, and change or delete any loan inquiry', roles: ['LOAN', 'MANAGER', 'HR'], bundle: ['loan.view', 'loan.create', 'loan.edit', 'loan.update_status', 'loan.track_conversion'] },
  { key: 'hisab.view', group: 'Accounts', label: 'Hisab: see', hint: 'Daily Hisab, summary and change log', roles: ['ACCOUNTANT', 'MANAGER'], bundle: [] },
  { key: 'hisab.categories', group: 'Accounts', label: 'Hisab categories', hint: 'Create, rename and remove Hisab categories', roles: ['MANAGER'], bundle: [] },
  { key: 'hisab.add', group: 'Accounts', label: 'Hisab: add only', hint: 'Add Hisab entries. Cannot see, change or delete any entry', roles: ['ACCOUNTANT', 'MANAGER'], bundle: [] },
  { key: 'hisab.edit', group: 'Accounts', label: 'Hisab: add and change', hint: 'Add entries. Changes and deletes wait for a Manager or Admin', roles: ['ACCOUNTANT', 'MANAGER'], bundle: [] },
  { key: 'cheques.all', group: 'Accounts', label: 'Cheques', hint: 'Cheque clearing: see, add, change and delete', roles: ['ACCOUNTANT', 'MANAGER'], bundle: [] },
  { key: 'credit.all', group: 'Accounts', label: 'Credit', hint: 'Credit books and every collection task', roles: ['ACCOUNTANT', 'MANAGER'], bundle: [] },
  { key: 'finance.view', group: 'Accounts', label: 'Finance and ledger', hint: 'Finance, transactions and money due', roles: ['ACCOUNTANT', 'MANAGER'], bundle: ['accounts.view', 'accounts.view_reports', 'accounts.export'] },
  { key: 'reports.view', group: 'Accounts', label: 'Reports', hint: 'Reports page', roles: ['ACCOUNTANT', 'MANAGER'], bundle: ['accounts.view_reports', 'report.view', 'dashboard.view_manager'] },
  { key: 'data.approve', group: 'Staff and HR', label: 'Data approvals', hint: 'Approve data corrections asked by staff', roles: ['MANAGER'], bundle: ['data.view', 'data.approve_changes'] },
  { key: 'staff.manage', group: 'Staff and HR', label: 'Staff details', hint: 'See and edit staff details and onboarding', roles: ['MANAGER', 'HR'], bundle: ['users.view', 'users.edit', 'users.create', 'user.view', 'user.create'] },
  { key: 'salaries.view', group: 'Staff and HR', label: 'Staff salaries', hint: "See every staff member's salary and payroll", roles: ['MANAGER', 'HR'], bundle: ['accounts.manage_salary'] },
  { key: 'hr.manage', group: 'Staff and HR', label: 'HR setup', hint: 'Salaries setup, holidays, shifts, branches, leave types', roles: ['HR'], bundle: ['hr.view', 'hr.create', 'hr.edit', 'hr.manage_attendance', 'hr.manage_leave'] },
  { key: 'forms.manage', group: 'Staff and HR', label: 'Forms builder', hint: 'Make forms and see all responses', roles: ['MANAGER'], bundle: [] },
]

export const ACCESS_KEYS = new Set(ACCESS.map((a) => a.key))
const BY_KEY = new Map(ACCESS.map((a) => [a.key, a]))

export function roleTag(role: string | null | undefined): RoleTag {
  const r = (role || '').toUpperCase()
  if (r.includes('HR')) return 'HR'
  if (r.includes('MANAGER')) return 'MANAGER'
  if (r.includes('ACCOUNT') || r.includes('FINANCE')) return 'ACCOUNTANT'
  if (r.includes('CLAIM')) return 'CLAIMS'
  if (r.includes('RTO')) return 'RTO'
  if (r.includes('CRM')) return 'CRM'
  if (r.includes('FIELD')) return 'FIELD'
  if (r.includes('LOAN')) return 'LOAN'
  if (r.includes('SALES')) return 'SALES'
  if (r.includes('VIEWER')) return 'VIEWER'
  return 'OTHER'
}

type Ctx = { role?: string | null; permissions?: string[]; email?: string | null; userId?: string }

/** Super Admin and Admin have every right. */
export function isTopAdmin(ctx: Ctx | null | undefined): boolean {
  if (!ctx) return false
  const r = (ctx.role || '').toUpperCase().trim()
  return r.includes('SUPER') || r === 'ADMIN' || (ctx.permissions || []).includes('*') ||
    (ctx.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
}

/** Rights a role has without anything given. */
export function roleRights(role: string | null | undefined): string[] {
  const tag = roleTag(role)
  return ACCESS.filter((a) => a.roles.includes(tag)).map((a) => a.key)
}

/**
 * Adds role rights, given rights and the old permissions they unlock to a permission list.
 * `extra` is the person's own permission names (given rights live there).
 */
export function withRights(role: string | null | undefined, permissions: string[], extra: string[]): string[] {
  const out = new Set(permissions)
  for (const k of roleRights(role)) out.add(k)
  for (const k of extra) {
    const a = BY_KEY.get(k)
    if (!a) continue
    out.add(k)
    for (const p of a.bundle) out.add(p)
  }
  return Array.from(out)
}

/** May this person do `key`? */
export function can(ctx: Ctx | null | undefined, key: string): boolean {
  if (!ctx) return false
  return isTopAdmin(ctx) || (ctx.permissions || []).includes(key)
}

export const isManagerRole = (role: string | null | undefined) => roleTag(role) === 'MANAGER'

/**
 * Does this person see everyone's records in a list (rather than only their own)?
 * Admin, Manager and staff with "See all staff's work" do; `deskKey` adds a desk right
 * (for example Claims staff see all claims).
 */
export function seesAll(ctx: Ctx | null | undefined, deskKey?: string): boolean {
  if (!ctx) return false
  return isTopAdmin(ctx) || isManagerRole(ctx.role) || can(ctx, 'leads.see_all') || (!!deskKey && can(ctx, deskKey))
}

/** Rights `giver` may give to or take from someone: Admin any, Manager only rights a Manager has. */
export function givableRights(giver: Ctx): Set<string> {
  if (isTopAdmin(giver)) return new Set(ACCESS_KEYS)
  if (isManagerRole(giver.role)) return new Set(ACCESS.filter((a) => can(giver, a.key)).map((a) => a.key))
  return new Set()
}

export function canGiveAccess(giver: Ctx): boolean {
  return isTopAdmin(giver) || isManagerRole(giver.role)
}

let ready = false
/** Creates the permission rows for every right and the access log table (idempotent). */
export async function ensureAccess() {
  if (ready) return
  await prisma.permission.createMany({
    data: ACCESS.map((a) => ({ name: a.key, description: a.label })),
    skipDuplicates: true,
  })
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "access_log" (
      "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "by_id" TEXT NOT NULL,
      "by_name" TEXT NOT NULL DEFAULT '',
      "user_id" TEXT NOT NULL,
      "user_name" TEXT NOT NULL DEFAULT '',
      "right_key" TEXT NOT NULL,
      "action" TEXT NOT NULL
    )
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "access_log_user_idx" ON "access_log"("user_id", "at")`)
  ready = true
}

export function accessLabel(key: string) {
  return BY_KEY.get(key)?.label || key
}
