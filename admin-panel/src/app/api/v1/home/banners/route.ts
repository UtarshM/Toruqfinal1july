import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'
import { canSeeRateMargins } from '@/lib/rate-privacy'

export const dynamic = 'force-dynamic'

/**
 * Home screen banners (up to 4 slides), edited by admins only.
 *  slot 1: General announcement   slot 2: Rate calculator update (auto-filled from latest rate changes)
 *  slot 3: Social media post (shareable image)   slot 4: Birthday post (today's birthdays, automatic)
 */
let ensured = false
async function ensureTable() {
  if (ensured) return
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS app_home_banners (
      slot INT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT '',
      cta_link TEXT NOT NULL DEFAULT '',
      share_text TEXT NOT NULL DEFAULT '',
      bg_color TEXT NOT NULL DEFAULT '#002FA7',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`)
  await prisma.$executeRawUnsafe(`
    INSERT INTO app_home_banners (slot, kind, title, subtitle, bg_color, is_active, cta_label, cta_link) VALUES
      (1, 'announcement', 'Welcome to Torque', 'Company announcements appear here', '#002FA7', TRUE, '', ''),
      (2, 'rates', 'Rate calculator updated', 'Latest commission rates', '#059669', TRUE, 'Open calculator', '/(protected)/rate-calculator'),
      (3, 'social', 'Share with your customers', 'Tap Share to post on WhatsApp', '#7C3AED', TRUE, 'Share', ''),
      (4, 'birthday', 'Happy Birthday!', 'Wishing you a wonderful year ahead', '#D97706', TRUE, '', '')
    ON CONFLICT (slot) DO NOTHING`)
  // Slot 4 is the Birthday slide (older installs seeded an empty, inactive custom slide)
  await prisma.$executeRawUnsafe(
    `UPDATE app_home_banners SET kind = 'birthday', title = 'Happy Birthday!', subtitle = 'Wishing you a wonderful year ahead', is_active = TRUE
      WHERE slot = 4 AND kind = 'custom' AND title = ''`
  )
  ensured = true
}

function isBannerAdmin(ctx: { role?: string | null; permissions?: string[]; email?: string | null }) {
  const r = (ctx.role || '').toUpperCase()
  return r === 'SUPER ADMIN' || r === 'SUPER_ADMIN' || r === 'ADMIN' || (ctx.permissions || []).includes('*')
}

/** Employees whose birthday is today (IST). */
async function todaysBirthdays() {
  try {
    const ist = new Date(Date.now() + 5.5 * 3600 * 1000)
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT u.id::text AS id, u."fullName" AS name, r.name AS role
         FROM users u LEFT JOIN roles r ON r.id = u."roleId"
        WHERE u."isActive" = TRUE AND u."deletedAt" IS NULL AND u."dateOfBirth" IS NOT NULL
          AND EXTRACT(MONTH FROM u."dateOfBirth") = $1 AND EXTRACT(DAY FROM u."dateOfBirth") = $2
        ORDER BY u."fullName"`,
      ist.getUTCMonth() + 1,
      ist.getUTCDate()
    )
    return rows.map((r) => ({ id: r.id, name: r.name || 'Team member', role: r.role || '' }))
  } catch {
    return []
  }
}

/** Latest rate changes, used to fill the "Rate calculator update" slide automatically. */
async function rateSummary() {
  try {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT c.name AS company, k.name AS category, r.percentage::float AS percentage, r."updatedAt" AS updated_at
         FROM quotation_relationship_details r
         JOIN company_details c ON c.id = r."companyId"
         JOIN category_details k ON k.id = r."categoryId"
        WHERE r.status = 1 AND c.status = 1
        ORDER BY r."updatedAt" DESC LIMIT 4`
    )
    if (!rows.length) return null
    return {
      updatedAt: rows[0].updated_at,
      changes: rows.map((r) => ({ company: r.company, category: r.category, percentage: r.percentage })),
    }
  } catch {
    return null
  }
}

const shape = (r: any) => ({
  slot: Number(r.slot),
  kind: r.kind,
  title: r.title,
  subtitle: r.subtitle,
  body: r.body,
  imageUrl: r.image_url,
  ctaLabel: r.cta_label,
  ctaLink: r.cta_link,
  shareText: r.share_text,
  bgColor: r.bg_color,
  isActive: r.is_active,
  updatedAt: r.updated_at,
})

// GET /home/banners          -> active slides (everyone). ?all=1 (admins) also returns inactive ones for editing.
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await ensureTable()
    const all = new URL(req.url).searchParams.get('all') === '1' && isBannerAdmin(context)
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT * FROM app_home_banners ${all ? '' : 'WHERE is_active = TRUE'} ORDER BY slot`
    )
    const [rates, birthdays] = await Promise.all([rateSummary(), todaysBirthdays()])
    const items = rows.map((r) => {
      const b: any = shape(r)
      if (b.kind === 'rates' && rates) {
        // Margin % is confidential: only Super Admin / Admin see the percentages
        const showPct = canSeeRateMargins(context)
        b.rates = showPct
          ? rates
          : { ...rates, changes: rates.changes.map((c: any) => ({ company: c.company, category: c.category })) }
        // Automatic text, shown by the app when the admin left the body empty (body itself is never overwritten)
        b.autoBody = rates.changes
          .map((c: any) => (showPct ? `${c.company} · ${c.category}: ${c.percentage}%` : `${c.company} · ${c.category} updated`))
          .join('\n')
        b.updatedAt = rates.updatedAt > r.updated_at ? rates.updatedAt : r.updated_at
      }
      if (b.kind === 'birthday') {
        b.birthdays = birthdays
        // Automatic wish text when the admin left the body empty
        b.autoBody = birthdays.length
          ? `🎂 Happy birthday ${birthdays.map((x) => x.name).join(', ')}!`
          : 'No birthdays today'
      }
      return b
    })
    return NextResponse.json({ canEdit: isBannerAdmin(context), items })
  } catch (err) {
    console.error('[home banners GET]', err)
    return NextResponse.json({ error: 'Failed to load banners' }, { status: 500 })
  }
}

// PUT /home/banners — { slot (1-4), title, subtitle, body, imageUrl, ctaLabel, ctaLink, shareText, bgColor, isActive } (admins only)
export async function PUT(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isBannerAdmin(context)) return NextResponse.json({ error: 'Only admins can edit home banners' }, { status: 403 })
  try {
    await ensureTable()
    const b = await req.json()
    const slot = Number(b.slot)
    if (![1, 2, 3, 4].includes(slot)) return NextResponse.json({ error: 'slot must be 1–4' }, { status: 400 })
    const str = (v: any, max: number) => String(v ?? '').trim().slice(0, max)
    const imageUrl = str(b.imageUrl, 1000)
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) return NextResponse.json({ error: 'Image URL must start with https://' }, { status: 400 })
    const ctaLink = str(b.ctaLink, 300)
    if (ctaLink && !/^(\/|https:\/\/)/.test(ctaLink)) return NextResponse.json({ error: 'Button link must be an app path (/...) or https:// URL' }, { status: 400 })
    const bg = /^#[0-9a-f]{6}$/i.test(String(b.bgColor || '')) ? String(b.bgColor) : '#002FA7'
    await prisma.$executeRawUnsafe(
      `UPDATE app_home_banners SET title=$2, subtitle=$3, body=$4, image_url=$5, cta_label=$6, cta_link=$7, share_text=$8,
         bg_color=$9, is_active=$10, updated_by=$11, updated_at=NOW() WHERE slot=$1`,
      slot, str(b.title, 120), str(b.subtitle, 200), str(b.body, 1000), imageUrl, str(b.ctaLabel, 40), ctaLink,
      str(b.shareText, 1000), bg, b.isActive !== false, context.userId
    )
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[home banners PUT]', err)
    return NextResponse.json({ error: 'Failed to save banner' }, { status: 500 })
  }
}
