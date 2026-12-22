import prisma from '@/lib/prisma'
import type { AuthContext } from '@/lib/auth-guard'
import { isAdminOrManager } from '@/lib/claims'
import { FileError, assertUploaded, refIsIn } from '@/lib/private-files'
import {
  Answers, FILE_ACCEPTS, QUESTION_TYPES, Question, hasOptions, questionsError, validateAnswers, visibleQuestions,
} from '@/lib/form-logic'

/**
 * Forms made in the form builder. Only Admin and Manager create them; staff in
 * the chosen roles fill them. Tables are created on first use, like the HR ones.
 */
let ensured: Promise<void> | null = null
export function ensureFormTables(): Promise<void> {
  // One attempt at a time; a failed attempt is retried by the next request.
  ensured ??= createTables().catch((e) => { ensured = null; throw e })
  return ensured
}

async function createTables() {
  const found: any[] = await prisma.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
       AND table_name IN ('custom_forms','custom_form_responses')`
  )
  if (found.length === 2) return
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(918273645)`),
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS custom_forms (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
        roles JSONB NOT NULL DEFAULT '[]',
        questions JSONB NOT NULL DEFAULT '[]',
        one_response BOOLEAN NOT NULL DEFAULT FALSE,
        created_by TEXT NOT NULL,
        created_by_name TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at TIMESTAMPTZ
      )`),
    // "questions" keeps the wording the person saw, so later edits do not change old answers.
    prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS custom_form_responses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        form_id UUID NOT NULL REFERENCES custom_forms(id),
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL DEFAULT '',
        user_role TEXT NOT NULL DEFAULT '',
        answers JSONB NOT NULL,
        questions JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`),
    prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS idx_custom_form_responses_form ON custom_form_responses (form_id, created_at DESC)`),
    prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS idx_custom_form_responses_user ON custom_form_responses (user_id, form_id)`),
    // The app reaches these tables only through this server, never with the public key.
    prisma.$executeRawUnsafe(`ALTER TABLE custom_forms ENABLE ROW LEVEL SECURITY`),
    prisma.$executeRawUnsafe(`ALTER TABLE custom_form_responses ENABLE ROW LEVEL SECURITY`),
  ])
}

export interface CustomForm {
  id: string
  title: string
  description: string
  status: 'draft' | 'published' | 'closed'
  /** Role names that may fill it; empty = all staff. */
  roles: string[]
  questions: Question[]
  oneResponse: boolean
  createdByName: string
  createdAt: string
  updatedAt: string
}

const toForm = (r: any): CustomForm => ({
  id: r.id, title: r.title, description: r.description, status: r.status, roles: r.roles, questions: r.questions,
  oneResponse: r.one_response, createdByName: r.created_by_name, createdAt: r.created_at, updatedAt: r.updated_at,
})

export const isUuid = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
export const canManageForms = (ctx: AuthContext) => isAdminOrManager(ctx) || ctx.permissions.includes('forms.manage')

export function canFillForm(form: CustomForm, ctx: AuthContext): boolean {
  if (form.status !== 'published') return false
  const role = (ctx.role || '').toUpperCase()
  return !form.roles.length || isAdminOrManager(ctx) || form.roles.some((r) => r.toUpperCase() === role)
}

export async function getForm(id: string): Promise<CustomForm | null> {
  if (!isUuid(id)) return null
  await ensureFormTables()
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM custom_forms WHERE id = $1::uuid AND deleted_at IS NULL`, id)
  return rows[0] ? toForm(rows[0]) : null
}

/** All forms for Admin/Manager; for staff the ones they can fill or already filled. */
export async function listForms(ctx: AuthContext) {
  await ensureFormTables()
  const manage = canManageForms(ctx)
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT f.*, COUNT(r.id)::int AS total, (COUNT(r.id) FILTER (WHERE r.user_id = $1))::int AS mine
       FROM custom_forms f LEFT JOIN custom_form_responses r ON r.form_id = f.id
      WHERE f.deleted_at IS NULL GROUP BY f.id ORDER BY f.updated_at DESC`, ctx.userId)
  return rows
    .map((r) => {
      const form = toForm(r)
      const { questions, ...rest } = form
      return {
        ...rest,
        questionCount: questions.filter((q) => q.type !== 'section').length,
        myResponses: r.mine as number,
        ...(manage ? { responseCount: r.total as number } : {}),
        canFill: canFillForm(form, ctx) && !(form.oneResponse && r.mine > 0),
      }
    })
    .filter((f) => manage || f.canFill || f.myResponses > 0)
}

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
const between = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

function cleanQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) throw new FileError('Questions are missing.')
  if (raw.length > 200) throw new FileError('A form can have at most 200 questions.')
  const ids = new Set<string>()
  return raw.map((q: any) => {
    if (!QUESTION_TYPES.some((t) => t.type === q?.type)) throw new FileError('Unknown question type.')
    const id = String(q.id || '')
    // Ids become object keys, so keep them to a safe shape.
    if (!/^q_[a-z0-9]{4,20}$/.test(id) || ids.has(id)) throw new FileError('A question has an invalid id. Please add it again.')
    ids.add(id)
    const out: Question = { id, type: q.type, title: text(q.title, 300) }
    if (text(q.help, 1000)) out.help = text(q.help, 1000)
    if (q.type !== 'section' && q.required) out.required = true
    if (hasOptions(q.type)) out.options = (Array.isArray(q.options) ? q.options : []).slice(0, 100).map((o: unknown) => text(o, 200))
    if (q.type === 'file') {
      out.accept = FILE_ACCEPTS.some((a) => a.value === q.accept) ? q.accept : 'any'
      out.maxFiles = between(q.maxFiles, 1, 20, 1)
      out.maxMb = between(q.maxMb, 1, 100, 10)
    }
    if (q.type === 'rating') out.maxRating = between(q.maxRating, 3, 10, 5)
    if (q.showIf?.questionId) {
      out.showIf = {
        questionId: String(q.showIf.questionId),
        op: ['is', 'is_not', 'answered'].includes(q.showIf.op) ? q.showIf.op : 'is',
        value: text(q.showIf.value, 200),
      }
    }
    return out
  })
}

/** Creates (id = null) or updates a form. A form must be complete before it is published. */
export async function saveForm(id: string | null, body: any, ctx: AuthContext): Promise<CustomForm> {
  await ensureFormTables()
  const current = id ? await getForm(id) : null
  if (id && !current) throw new FileError('Form not found.', 404)
  const has = (k: string) => body[k] !== undefined

  const title = has('title') ? text(body.title, 200) : current?.title || ''
  if (!title) throw new FileError('Give the form a title.')
  const description = has('description') ? text(body.description, 2000) : current?.description || ''
  const status = has('status') ? String(body.status) : current?.status || 'draft'
  if (!['draft', 'published', 'closed'].includes(status)) throw new FileError('Unknown form status.')
  const roles = has('roles')
    ? [...new Set((Array.isArray(body.roles) ? body.roles : []).map((r: unknown) => text(r, 100)).filter(Boolean))].slice(0, 50)
    : current?.roles || []
  const questions = has('questions') ? cleanQuestions(body.questions) : current?.questions || []
  if (status === 'published') {
    const problem = questionsError(questions)
    if (problem) throw new FileError(problem)
  }
  const oneResponse = has('oneResponse') ? !!body.oneResponse : current?.oneResponse || false

  const values = [title, description, status, JSON.stringify(roles), JSON.stringify(questions), oneResponse]
  const rows: any[] = id
    ? await prisma.$queryRawUnsafe(
        `UPDATE custom_forms SET title = $1, description = $2, status = $3, roles = $4::jsonb, questions = $5::jsonb,
                one_response = $6, updated_at = NOW()
          WHERE id = $7::uuid AND deleted_at IS NULL RETURNING *`, ...values, id)
    : await prisma.$queryRawUnsafe(
        `INSERT INTO custom_forms (title, description, status, roles, questions, one_response, created_by, created_by_name)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8) RETURNING *`, ...values, ctx.userId, ctx.name || ctx.email)
  if (!rows[0]) throw new FileError('Form not found.', 404)
  return toForm(rows[0])
}

/** Hides the form; its responses stay in the database. */
export async function deleteForm(id: string) {
  const form = await getForm(id)
  if (!form) throw new FileError('Form not found.', 404)
  await prisma.$executeRawUnsafe(`UPDATE custom_forms SET deleted_at = NOW(), status = 'closed' WHERE id = $1::uuid`, id)
  return form
}

const toResponse = (r: any) => ({
  id: r.id as string, userId: r.user_id as string, userName: r.user_name as string, userRole: r.user_role as string,
  answers: r.answers as Answers, questions: r.questions as Pick<Question, 'id' | 'type' | 'title'>[], createdAt: r.created_at,
})

/** Newest first. `onlyUser` limits it to that person's own responses. */
export async function listResponses(formId: string, onlyUser: string | null) {
  // shortcut: loads up to 5000 responses at once; add paging if a form ever gets more
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM custom_form_responses WHERE form_id = $1::uuid AND ($2::text IS NULL OR user_id = $2)
      ORDER BY created_at DESC LIMIT 5000`, formId, onlyUser)
  return rows.map(toResponse)
}

export async function submitResponse(form: CustomForm, raw: any, ctx: AuthContext) {
  if (!canFillForm(form, ctx)) throw new FileError('This form is not open for you.', 403)
  const given: Answers = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const errors = validateAnswers(form.questions, given)
  const firstBad = form.questions.find((q) => errors[q.id])
  if (firstBad) throw new FileError(`${firstBad.title}: ${errors[firstBad.id]}`)

  // Keep only answers to questions that were on screen
  const shown = visibleQuestions(form.questions, given).filter((q) => q.type !== 'section')
  const answers: Answers = {}
  for (const q of shown) {
    const v = given[q.id]
    if (v === undefined || !v.length) continue
    answers[q.id] = Array.isArray(v) ? [...new Set(v)] : v.trim()
  }
  await Promise.all(
    shown.filter((q) => q.type === 'file').flatMap((q) =>
      ((answers[q.id] as string[]) || []).map(async (ref) => {
        if (!refIsIn(ref, `forms/${form.id}/${ctx.userId}`)) throw new FileError(`${q.title}: please upload the file again.`)
        await assertUploaded(ref, q.maxMb || 10)
      })
    )
  )

  const snapshot = form.questions.filter((q) => q.type !== 'section').map(({ id, type, title }) => ({ id, type, title }))
  return prisma.$transaction(async (tx) => {
    if (form.oneResponse) {
      // Stops a double tap from saving twice
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, `${form.id}:${ctx.userId}`)
      const done: any[] = await tx.$queryRawUnsafe(
        `SELECT 1 FROM custom_form_responses WHERE form_id = $1::uuid AND user_id = $2 LIMIT 1`, form.id, ctx.userId)
      if (done.length) throw new FileError('You have already filled this form.', 409)
    }
    const rows: any[] = await tx.$queryRawUnsafe(
      `INSERT INTO custom_form_responses (form_id, user_id, user_name, user_role, answers, questions)
       VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6::jsonb) RETURNING *`,
      form.id, ctx.userId, ctx.name || ctx.email, ctx.role, JSON.stringify(answers), JSON.stringify(snapshot))
    return toResponse(rows[0])
  })
}
