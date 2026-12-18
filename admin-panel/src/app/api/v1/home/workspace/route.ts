import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'

export const dynamic = 'force-dynamic'

/** IST day boundaries as UTC instants. */
function istDayRange(offsetDays: number, spanDays: number) {
  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000)
  const startUtc = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + offsetDays) - 5.5 * 3600 * 1000
  return { from: new Date(startUtc), to: new Date(startUtc + spanDays * 86400000) }
}

const LIVE = { deletedAt: null, NOT: { status: 'Trashed' } } as const

/**
 * GET /home/workspace                      -> counts { myList, interacted, expiring }
 * GET /home/workspace?list=mine|interacted|expiring -> { items: [...] } (max 200)
 * Scoped to the logged-in user (leads assigned to me / I called). Admins see their own too.
 * "expiring" = policy expiry today or tomorrow (IST), from leads and renewal records.
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const list = new URL(req.url).searchParams.get('list')
    const me = context.userId
    const { from, to } = istDayRange(0, 2) // today + tomorrow
    const since = new Date(Date.now() - 30 * 86400000)

    const expiringLeadsWhere = { ...LIVE, assignedTo: me, expiryDate: { gte: from, lt: to } }
    const renewalWhere = { assignedTo: me, policyEndDate: { gte: from, lt: to }, renewalStatus: { in: ['Active', 'PendingRenewal'] } }

    if (!list) {
      const [myList, interactedRows, expLeads, expRenewals] = await Promise.all([
        prisma.lead.count({ where: { ...LIVE, assignedTo: me } }),
        prisma.call.findMany({ where: { userId: me, createdAt: { gte: since } }, distinct: ['leadId'], select: { leadId: true } }),
        prisma.lead.count({ where: expiringLeadsWhere }),
        prisma.renewalRecord.count({ where: renewalWhere }).catch(() => 0),
      ])
      return NextResponse.json({ myList, interacted: interactedRows.length, expiring: expLeads + expRenewals })
    }

    const leadSelect = { id: true, clientName: true, clientPhone: true, vehicleNo: true, status: true, expiryDate: true, updatedAt: true } as const
    if (list === 'mine') {
      const items = await prisma.lead.findMany({ where: { ...LIVE, assignedTo: me }, select: leadSelect, orderBy: { updatedAt: 'desc' }, take: 200 })
      return NextResponse.json({ items: items.map((l) => ({ ...l, source: 'lead' })) })
    }
    if (list === 'interacted') {
      const calls = await prisma.call.findMany({
        where: { userId: me, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        select: { leadId: true, createdAt: true, outcome: true },
        take: 1000,
      })
      const last = new Map<string, { at: Date; outcome: string }>()
      for (const c of calls) if (!last.has(c.leadId)) last.set(c.leadId, { at: c.createdAt, outcome: c.outcome })
      const ids = Array.from(last.keys()).slice(0, 200)
      const leads = await prisma.lead.findMany({ where: { id: { in: ids }, deletedAt: null }, select: leadSelect })
      const items = leads
        .map((l) => ({ ...l, source: 'lead', lastCallAt: last.get(l.id)?.at, lastOutcome: last.get(l.id)?.outcome }))
        .sort((a, b) => new Date(b.lastCallAt!).getTime() - new Date(a.lastCallAt!).getTime())
      return NextResponse.json({ items })
    }
    if (list === 'expiring') {
      const [leads, renewals] = await Promise.all([
        prisma.lead.findMany({ where: expiringLeadsWhere, select: leadSelect, orderBy: { expiryDate: 'asc' }, take: 200 }),
        prisma.renewalRecord
          .findMany({
            where: renewalWhere,
            select: { id: true, leadId: true, clientName: true, clientPhone: true, vehicleNo: true, policyNumber: true, provider: true, policyEndDate: true, renewalStatus: true },
            orderBy: { policyEndDate: 'asc' },
            take: 200,
          })
          .catch(() => [] as any[]),
      ])
      const items = [
        ...leads.map((l) => ({ ...l, source: 'lead' })),
        ...renewals.map((r: any) => ({
          id: r.leadId || r.id, renewalId: r.id, clientName: r.clientName, clientPhone: r.clientPhone, vehicleNo: r.vehicleNo,
          status: r.renewalStatus, expiryDate: r.policyEndDate, policyNumber: r.policyNumber, provider: r.provider, source: 'renewal',
        })),
      ].sort((a: any, b: any) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
      return NextResponse.json({ items })
    }
    return NextResponse.json({ error: 'list must be mine, interacted or expiring' }, { status: 400 })
  } catch (err) {
    console.error('[home workspace GET]', err)
    return NextResponse.json({ error: 'Failed to load workspace' }, { status: 500 })
  }
}
