import prisma from '@/lib/prisma'
import { supabaseAdmin } from '@/lib/supabase-admin'

/**
 * Batch A: attendance control.
 *  - hr_branches               office locations with a geofence radius
 *  - hr_attendance_permissions per-employee: mobile punch, geofence, photo, auto punch-out
 *  - hr_attendance_corrections missed-punch / attendance correction requests
 *  - hr_approval_settings      one row: two-level (L1 manager -> L2 HR) approvals on/off
 * Tables are created on first use (same pattern as the other hr_* tables).
 */
let ensured = false
export async function ensureAttendanceTables() {
  if (ensured) return
  const existing: any[] = await prisma.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
       AND table_name IN ('hr_branches','hr_attendance_permissions','hr_attendance_corrections','hr_approval_settings')`
  )
  if (existing.length < 4) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_branches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        lat DOUBLE PRECISION NOT NULL,
        lng DOUBLE PRECISION NOT NULL,
        radius_m INT NOT NULL DEFAULT 150,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_attendance_permissions (
        user_id TEXT PRIMARY KEY,
        mobile_punch BOOLEAN NOT NULL DEFAULT TRUE,
        geofence BOOLEAN NOT NULL DEFAULT FALSE,
        photo_required BOOLEAN NOT NULL DEFAULT FALSE,
        auto_punch_out BOOLEAN NOT NULL DEFAULT FALSE,
        branch_id UUID,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_attendance_corrections (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        user_name TEXT DEFAULT '',
        request_date TEXT NOT NULL,
        swipe_type TEXT NOT NULL,
        swipe_time TEXT NOT NULL,
        reason TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        l1_by TEXT, l1_at TIMESTAMPTZ,
        approved_by TEXT, approved_at TIMESTAMPTZ,
        remarks TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS hr_approval_settings (
        id TEXT PRIMARY KEY DEFAULT 'default',
        two_level BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`)
    await prisma.$executeRawUnsafe(`INSERT INTO hr_approval_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING`)
  }
  // L1 columns on request tables created in phase 2–4 (outdoor, advances)
  for (const t of ['hr_outdoor_requests', 'hr_advances']) {
    await prisma.$executeRawUnsafe(`ALTER TABLE IF EXISTS ${t} ADD COLUMN IF NOT EXISTS l1_by TEXT`).catch(() => {})
    await prisma.$executeRawUnsafe(`ALTER TABLE IF EXISTS ${t} ADD COLUMN IF NOT EXISTS l1_at TIMESTAMPTZ`).catch(() => {})
  }
  ensured = true
}

export interface AttendancePermission {
  mobile_punch: boolean
  geofence: boolean
  photo_required: boolean
  auto_punch_out: boolean
  branch_id: string | null
  branch?: { id: string; name: string; lat: number; lng: number; radius_m: number } | null
}

const DEFAULT_PERMISSION: AttendancePermission = {
  mobile_punch: true,
  geofence: false,
  photo_required: false,
  auto_punch_out: false,
  branch_id: null,
  branch: null,
}

export async function getAttendancePermission(userId: string): Promise<AttendancePermission> {
  await ensureAttendanceTables()
  const rows: any[] = await prisma.$queryRawUnsafe(
    `SELECT p.*, b.id::text AS b_id, b.name AS b_name, b.lat AS b_lat, b.lng AS b_lng, b.radius_m AS b_radius
       FROM hr_attendance_permissions p LEFT JOIN hr_branches b ON b.id = p.branch_id
      WHERE p.user_id = $1`,
    userId
  )
  const r = rows[0]
  if (!r) return DEFAULT_PERMISSION
  return {
    mobile_punch: r.mobile_punch,
    geofence: r.geofence,
    photo_required: r.photo_required,
    auto_punch_out: r.auto_punch_out,
    branch_id: r.branch_id ? String(r.branch_id) : null,
    branch: r.b_id ? { id: r.b_id, name: r.b_name, lat: Number(r.b_lat), lng: Number(r.b_lng), radius_m: Number(r.b_radius) } : null,
  }
}

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

// ───────────── punch photos (private storage bucket, signed URLs) ─────────────
const PHOTO_BUCKET = 'hr-punch-photos'
let bucketReady = false
async function ensurePhotoBucket() {
  if (bucketReady) return
  const { data } = await supabaseAdmin.storage.getBucket(PHOTO_BUCKET)
  if (!data) {
    await supabaseAdmin.storage.createBucket(PHOTO_BUCKET, { public: false, fileSizeLimit: 2 * 1024 * 1024 }).catch(() => {})
  }
  bucketReady = true
}

/** Store a base64 JPEG punch photo; returns the storage path. */
export async function savePunchPhoto(userId: string, base64: string): Promise<string> {
  const clean = base64.replace(/^data:image\/\w+;base64,/, '')
  const buf = Buffer.from(clean, 'base64')
  if (buf.length < 1000) throw new Error('Photo is empty')
  if (buf.length > 2 * 1024 * 1024) throw new Error('Photo is too large')
  await ensurePhotoBucket()
  const path = `${userId}/${Date.now()}.jpg`
  const { error } = await supabaseAdmin.storage.from(PHOTO_BUCKET).upload(path, buf, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(`Photo upload failed: ${error.message}`)
  return path
}

export async function signedPhotoUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const { data } = await supabaseAdmin.storage.from(PHOTO_BUCKET).createSignedUrl(path, 60 * 30)
  return data?.signedUrl || null
}

// ───────────── two-level approvals ─────────────
export async function isTwoLevel(): Promise<boolean> {
  await ensureAttendanceTables()
  const rows: any[] = await prisma.$queryRawUnsafe(`SELECT two_level FROM hr_approval_settings WHERE id = 'default'`)
  return rows[0]?.two_level !== false
}

/**
 * Decide the next status for an approval action.
 *  - HR / Super Admin approve -> 'approved' (final), from 'pending' or 'l1_approved'
 *  - Manager (L1) approve     -> 'l1_approved' when two-level is on, else 'approved'
 * Returns null if this approver may not act on the current status.
 */
export function nextApprovalStatus(
  current: string,
  approver: { hrAdmin: boolean; manager: boolean },
  twoLevel: boolean
): { status: string; level: 'L1' | 'L2' } | null {
  const cur = current.toLowerCase()
  if (approver.hrAdmin && (cur === 'pending' || cur === 'l1_approved' || cur === 'l1 approved')) {
    return { status: 'approved', level: 'L2' }
  }
  if (approver.manager && cur === 'pending') {
    return twoLevel ? { status: 'l1_approved', level: 'L1' } : { status: 'approved', level: 'L1' }
  }
  return null
}
