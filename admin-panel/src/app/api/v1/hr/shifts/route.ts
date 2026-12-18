import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { ensurePayrollTables } from '@/lib/hr-payroll'
import { isValidTime, roleOf } from '@/lib/hr-features'

export const dynamic = 'force-dynamic'

const shape = (s: any, counts: Map<string, number>) => ({
  id: String(s.id),
  name: s.name,
  startTime: s.start_time,
  endTime: s.end_time,
  isOpenShift: s.is_open_shift,
  graceMinutes: Number(s.grace_minutes),
  breakMinutes: Number(s.break_minutes || 0),
  workDays: String(s.work_days || '1,2,3,4,5,6').split(',').map(Number).filter((n) => !isNaN(n)),
  isDefault: s.is_default,
  assigned: counts.get(String(s.id)) || 0,
})

// GET /hr/shifts — shift templates with break / working days and assigned count
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensurePayrollTables()
    const [rows, counts] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_shift_templates ORDER BY is_default DESC, start_time, name`).catch(() => [] as any[]),
      prisma.$queryRawUnsafe<any[]>(`SELECT shift_id::text AS id, COUNT(*)::int AS n FROM hr_employee_shifts GROUP BY 1`).catch(() => [] as any[]),
    ])
    const c = new Map(counts.map((x) => [x.id, Number(x.n)]))
    return NextResponse.json({ items: rows.map((s) => shape(s, c)) })
  } catch (err) {
    console.error('[shifts GET]', err)
    return NextResponse.json({ error: 'Failed to load shifts' }, { status: 500 })
  }
}

// POST /hr/shifts — create / update { id?, name, startTime, endTime, isOpenShift, graceMinutes, breakMinutes, workDays: number[], isDefault }
export async function POST(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage shifts' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const b = await req.json()
    const name = String(b.name || '').trim()
    const startTime = String(b.startTime || '09:30')
    const endTime = String(b.endTime || '18:00')
    const grace = Math.max(0, Math.min(120, Number(b.graceMinutes ?? 15)))
    const brk = Math.max(0, Math.min(240, Number(b.breakMinutes ?? 0)))
    const days: number[] = Array.isArray(b.workDays) ? b.workDays.map(Number).filter((n: number) => n >= 0 && n <= 6) : [1, 2, 3, 4, 5, 6]
    if (!name) return NextResponse.json({ error: 'Shift name is required' }, { status: 400 })
    if (!isValidTime(startTime) || !isValidTime(endTime)) return NextResponse.json({ error: 'Times must be HH:MM' }, { status: 400 })
    if (!days.length) return NextResponse.json({ error: 'Pick at least one working day' }, { status: 400 })
    const workDays = Array.from(new Set(days)).sort().join(',')
    if (b.isDefault) await prisma.$executeRawUnsafe(`UPDATE hr_shift_templates SET is_default = FALSE`)
    if (b.id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id))) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
      await prisma.$executeRawUnsafe(
        `UPDATE hr_shift_templates SET name=$2, start_time=$3, end_time=$4, is_open_shift=$5, grace_minutes=$6, break_minutes=$7, work_days=$8,
           is_default = CASE WHEN $9 THEN TRUE ELSE is_default END WHERE id = $1::uuid`,
        String(b.id), name, startTime, endTime, !!b.isOpenShift, grace, brk, workDays, !!b.isDefault
      )
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_shift_templates (name, start_time, end_time, is_open_shift, grace_minutes, break_minutes, work_days, is_default)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        name, startTime, endTime, !!b.isOpenShift, grace, brk, workDays, !!b.isDefault
      )
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[shifts POST]', err)
    return NextResponse.json({ error: 'Failed to save shift' }, { status: 500 })
  }
}

// DELETE /hr/shifts?id=... — only if nobody is assigned to it
export async function DELETE(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!roleOf(context).hrAdmin) return NextResponse.json({ error: 'Only Super Admin / HR can manage shifts' }, { status: 403 })
  try {
    await ensurePayrollTables()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Valid id is required' }, { status: 400 })
    const used: any[] = await prisma.$queryRawUnsafe(
      `SELECT (SELECT COUNT(*) FROM hr_employee_shifts WHERE shift_id = $1::uuid) + (SELECT COUNT(*) FROM hr_shift_weekly WHERE shift_id = $1::uuid) + (SELECT COUNT(*) FROM hr_roster WHERE shift_id = $1::uuid AND roster_date >= to_char(NOW(), 'YYYY-MM-DD')) AS n`,
      id
    )
    if (Number(used[0]?.n) > 0) return NextResponse.json({ error: 'This shift is assigned to employees. Move them to another shift first.' }, { status: 409 })
    await prisma.$executeRawUnsafe(`DELETE FROM hr_shift_templates WHERE id = $1::uuid AND is_default = FALSE`, id)
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[shifts DELETE]', err)
    return NextResponse.json({ error: 'Failed to delete shift' }, { status: 500 })
  }
}
