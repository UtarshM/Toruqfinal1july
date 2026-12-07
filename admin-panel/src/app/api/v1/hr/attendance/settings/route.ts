import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'

export const dynamic = 'force-dynamic'

async function ensureSettingsTables() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_shift_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:30',
      end_time TEXT NOT NULL DEFAULT '18:00',
      is_open_shift BOOLEAN NOT NULL DEFAULT FALSE,
      grace_minutes INT NOT NULL DEFAULT 15,
      is_default BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_attendance_rules (
      id TEXT PRIMARY KEY DEFAULT 'default',
      full_day_minutes INT NOT NULL DEFAULT 420,
      half_day_minutes INT NOT NULL DEFAULT 240,
      overtime_after_minutes INT NOT NULL DEFAULT 510,
      week_off_days TEXT NOT NULL DEFAULT '0',
      attendance_mode TEXT NOT NULL DEFAULT 'consider_all_punch',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_employee_shifts (
      user_id UUID PRIMARY KEY,
      shift_id UUID NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  const existingShifts = await prisma.$queryRawUnsafe<any[]>(`SELECT id FROM hr_shift_templates LIMIT 1`)
  if (!existingShifts || existingShifts.length === 0) {
    await prisma.$executeRawUnsafe(`
      INSERT INTO hr_shift_templates (name, start_time, end_time, is_open_shift, grace_minutes, is_default)
      VALUES
        ('9:30 - 6:00', '09:30', '18:00', FALSE, 15, TRUE),
        ('10:00 to 6:00', '10:00', '18:00', FALSE, 15, FALSE),
        ('Open Shift', '00:00', '23:59', TRUE, 0, FALSE)
    `)
  }

  await prisma.$executeRawUnsafe(`
    INSERT INTO hr_attendance_rules (id, full_day_minutes, half_day_minutes, overtime_after_minutes, week_off_days, attendance_mode)
    VALUES ('default', 420, 240, 510, '0', 'consider_all_punch')
    ON CONFLICT (id) DO NOTHING
  `)
}

export async function GET(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await ensureSettingsTables()

    const [shifts, rulesRows, assignments, users] = await Promise.all([
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_shift_templates ORDER BY is_default DESC, created_at ASC`),
      prisma.$queryRawUnsafe<any[]>(`SELECT * FROM hr_attendance_rules WHERE id = 'default' LIMIT 1`),
      prisma.$queryRawUnsafe<any[]>(`SELECT user_id, shift_id FROM hr_employee_shifts`),
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
        orderBy: { fullName: 'asc' },
      }),
    ])

    const rules = rulesRows?.[0] || {
      full_day_minutes: 420,
      half_day_minutes: 240,
      overtime_after_minutes: 510,
      week_off_days: '0',
      attendance_mode: 'consider_all_punch',
    }

    const assignMap = new Map<string, string>()
    for (const a of assignments || []) {
      assignMap.set(String(a.user_id), String(a.shift_id))
    }
    const defaultShiftId = shifts.find((s) => s.is_default)?.id || shifts[0]?.id || null

    return NextResponse.json({
      success: true,
      rules: {
        fullDayMinutes: Number(rules.full_day_minutes ?? 420),
        halfDayMinutes: Number(rules.half_day_minutes ?? 240),
        overtimeAfterMinutes: Number(rules.overtime_after_minutes ?? 510),
        weekOffDays: String(rules.week_off_days ?? '0'),
        attendanceMode: String(rules.attendance_mode ?? 'consider_all_punch'),
      },
      shifts: shifts.map((s) => ({
        id: String(s.id),
        name: s.name,
        startTime: s.start_time,
        endTime: s.end_time,
        isOpenShift: Boolean(s.is_open_shift),
        graceMinutes: Number(s.grace_minutes ?? 15),
        isDefault: Boolean(s.is_default),
      })),
      employeeShifts: users.map((u) => ({
        userId: u.id,
        fullName: u.fullName || u.email,
        role: u.role?.name || 'Staff',
        shiftId: assignMap.get(u.id) || (defaultShiftId ? String(defaultShiftId) : ''),
      })),
    })
  } catch (err: any) {
    console.error('Attendance settings GET error:', err)
    return NextResponse.json({ error: 'Failed to load settings', details: err.message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const roleUpper = (auth.context.role || '').toUpperCase()
    const canManage =
      roleUpper.includes('SUPER') ||
      roleUpper.includes('ADMIN') ||
      roleUpper.includes('HR') ||
      roleUpper.includes('MANAGER')

    if (!canManage) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    await ensureSettingsTables()
    const body = await req.json()
    const action = body?.action

    if (action === 'update_rules') {
      const fullDayMinutes = Math.max(60, Math.min(720, Number(body.fullDayMinutes ?? 420)))
      const halfDayMinutes = Math.max(30, Math.min(fullDayMinutes - 30, Number(body.halfDayMinutes ?? 240)))
      const overtimeAfterMinutes = Math.max(fullDayMinutes, Math.min(960, Number(body.overtimeAfterMinutes ?? 510)))
      const weekOffDays = String(body.weekOffDays ?? '0')
      const attendanceMode = String(body.attendanceMode ?? 'consider_all_punch')

      await prisma.$executeRawUnsafe(
        `UPDATE hr_attendance_rules
         SET full_day_minutes = $1,
             half_day_minutes = $2,
             overtime_after_minutes = $3,
             week_off_days = $4,
             attendance_mode = $5,
             updated_at = NOW()
         WHERE id = 'default'`,
        fullDayMinutes,
        halfDayMinutes,
        overtimeAfterMinutes,
        weekOffDays,
        attendanceMode
      )
      return NextResponse.json({ success: true })
    }

    if (action === 'create_shift') {
      const name = String(body.name || '').trim()
      const startTime = String(body.startTime || '09:30').trim()
      const endTime = String(body.endTime || '18:00').trim()
      const isOpenShift = Boolean(body.isOpenShift)
      const graceMinutes = Math.max(0, Math.min(120, Number(body.graceMinutes ?? 15)))
      if (!name) return NextResponse.json({ error: 'Shift name required' }, { status: 400 })

      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_shift_templates (name, start_time, end_time, is_open_shift, grace_minutes, is_default)
         VALUES ($1, $2, $3, $4, $5, FALSE)`,
        name,
        startTime,
        endTime,
        isOpenShift,
        graceMinutes
      )
      return NextResponse.json({ success: true })
    }

    if (action === 'assign_shift') {
      const userId = String(body.userId || '').trim()
      const shiftId = String(body.shiftId || '').trim()
      if (!userId || !shiftId) return NextResponse.json({ error: 'userId and shiftId required' }, { status: 400 })

      await prisma.$executeRawUnsafe(
        `INSERT INTO hr_employee_shifts (user_id, shift_id, updated_at)
         VALUES ($1::uuid, $2::uuid, NOW())
         ON CONFLICT (user_id) DO UPDATE SET shift_id = $2::uuid, updated_at = NOW()`,
        userId,
        shiftId
      )
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err: any) {
    console.error('Attendance settings POST error:', err)
    return NextResponse.json({ error: 'Failed to update settings', details: err.message }, { status: 500 })
  }
}
