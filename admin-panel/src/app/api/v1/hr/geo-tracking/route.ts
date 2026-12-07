import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'

export const dynamic = 'force-dynamic'

function getISTDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().slice(0, 10)
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function ensureGeoTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS hr_geo_pings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      battery_pct INT DEFAULT NULL,
      note TEXT DEFAULT '',
      date_ist TEXT NOT NULL,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
}

export async function POST(req: NextRequest) {
  try {
    const auth = await validateAuth(req)
    if ('error' in auth || !auth.context) {
      return 'error' in auth ? auth.error : NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await ensureGeoTable()
    const body = await req.json()
    const lat = Number(body.lat)
    const lng = Number(body.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: 'Valid lat and lng required' }, { status: 400 })
    }

    const batteryPct = body.batteryPct != null ? Math.max(0, Math.min(100, Math.round(Number(body.batteryPct)))) : null
    const note = String(body.note || '').slice(0, 200)
    const dateIST = getISTDateString()

    await prisma.$executeRawUnsafe(
      `INSERT INTO hr_geo_pings (user_id, lat, lng, battery_pct, note, date_ist)
       VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
      auth.context.userId,
      lat,
      lng,
      batteryPct,
      note,
      dateIST
    )

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('Geo ping POST error:', err)
    return NextResponse.json({ error: 'Failed to save geo ping', details: err.message }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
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

    await ensureGeoTable()
    const { searchParams } = new URL(req.url)
    const dateIST = searchParams.get('date') || getISTDateString()
    const targetUserId = canManage ? searchParams.get('userId') || '' : auth.context.userId

    const [users, pings] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true, ...(!canManage ? { id: auth.context.userId } : {}) },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
        orderBy: { fullName: 'asc' },
      }),
      prisma.$queryRawUnsafe<any[]>(
        `SELECT id, user_id, lat, lng, battery_pct, note, recorded_at
         FROM hr_geo_pings
         WHERE date_ist = $1
         ${targetUserId ? 'AND user_id = $2::uuid' : ''}
         ORDER BY recorded_at ASC`,
        ...(targetUserId ? [dateIST, targetUserId] : [dateIST])
      ),
    ])

    const byUser = new Map<string, any[]>()
    for (const p of pings || []) {
      const uid = String(p.user_id)
      if (!byUser.has(uid)) byUser.set(uid, [])
      byUser.get(uid)!.push(p)
    }

    const tracks = users
      .map((u) => {
        const pts = byUser.get(u.id) || []
        let distanceKm = 0
        const stops: Array<{ timeLabel: string; durationMins: number; lat: number; lng: number }> = []
        let stopStart: any = null

        for (let i = 0; i < pts.length; i++) {
          if (i > 0) {
            const d = haversineKm(Number(pts[i - 1].lat), Number(pts[i - 1].lng), Number(pts[i].lat), Number(pts[i].lng))
            if (d >= 0.03) {
              // Moved > 30m
              distanceKm += d
              if (stopStart) {
                const dur = (new Date(pts[i - 1].recorded_at).getTime() - new Date(stopStart.recorded_at).getTime()) / 60000
                if (dur >= 5) {
                  stops.push({
                    timeLabel: new Date(stopStart.recorded_at).toLocaleTimeString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    }),
                    durationMins: Math.round(dur),
                    lat: Number(stopStart.lat),
                    lng: Number(stopStart.lng),
                  })
                }
                stopStart = null
              }
            } else if (!stopStart) {
              stopStart = pts[i - 1]
            }
          }
        }

        const firstPt = pts[0]
        const lastPt = pts[pts.length - 1]
        const travelMins =
          firstPt && lastPt
            ? Math.round((new Date(lastPt.recorded_at).getTime() - new Date(firstPt.recorded_at).getTime()) / 60000)
            : 0

        return {
          userId: u.id,
          fullName: u.fullName || u.email,
          role: u.role?.name || 'Staff',
          pingCount: pts.length,
          isLive: Boolean(lastPt && Date.now() - new Date(lastPt.recorded_at).getTime() < 30 * 60 * 1000),
          distanceKm: Number(distanceKm.toFixed(2)),
          travelMinutes: travelMins,
          batteryStart: firstPt?.battery_pct ?? null,
          batteryEnd: lastPt?.battery_pct ?? null,
          lastLocation: lastPt ? { lat: Number(lastPt.lat), lng: Number(lastPt.lng), time: lastPt.recorded_at } : null,
          stops,
          points: pts.map((p) => ({
            lat: Number(p.lat),
            lng: Number(p.lng),
            batteryPct: p.battery_pct,
            note: p.note || '',
            time: p.recorded_at,
          })),
        }
      })
      .filter((t) => t.pingCount > 0 || (targetUserId && t.userId === targetUserId))

    return NextResponse.json({
      success: true,
      date: dateIST,
      employees: users.map((u) => ({ id: u.id, fullName: u.fullName || u.email, role: u.role?.name || 'Staff' })),
      tracks,
    })
  } catch (err: any) {
    console.error('Geo tracking GET error:', err)
    return NextResponse.json({ error: 'Failed to load geo tracking', details: err.message }, { status: 500 })
  }
}
