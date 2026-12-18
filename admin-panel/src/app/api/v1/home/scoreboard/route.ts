import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { validateAuth } from '@/lib/auth-guard'

export const dynamic = 'force-dynamic'

type Team = 'sales' | 'operation' | 'renewal' | 'other'

/** Team from the role name: Sales…, Operations / Backoffice / Claims…, Renewal… */
function teamOf(roleName: string | null | undefined): Team {
  const r = (roleName || '').toLowerCase()
  if (r.includes('renew')) return 'renewal'
  if (r.includes('sales') || r.includes('telecall') || r.includes('agent')) return 'sales'
  if (r.includes('operat') || r.includes('backoffice') || r.includes('back office') || r.includes('claim') || r.includes('ops')) return 'operation'
  return 'other'
}

function periodRange(period: string): { from: Date | null; to: Date | null; label: string } {
  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000)
  const y = nowIst.getUTCFullYear()
  const m = nowIst.getUTCMonth()
  const d = nowIst.getUTCDate()
  const istMidnight = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd) - 5.5 * 3600 * 1000)
  if (period === 'today') return { from: istMidnight(y, m, d), to: null, label: 'Today' }
  if (period === 'all') return { from: null, to: null, label: 'All time' }
  if (period === 'last_month') return { from: istMidnight(y, m - 1, 1), to: istMidnight(y, m, 1), label: 'Last month' }
  return { from: istMidnight(y, m, 1), to: null, label: 'This month' }
}

/**
 * GET /home/scoreboard?period=month|today|last_month|all
 * Policy counts (sum of policyCount) credited to the employee assigned to the policy's lead.
 * { period, me:{count,premium,rank}, teams:{sales,operation,renewal}:{count,premium,members:[{userId,name,role,count,premium}]},
 *   torque:{count,premium}, isAdmin, policies? (admins: latest policies with who did them) }
 */
export async function GET(req: NextRequest) {
  const { context, error } = await validateAuth(req)
  if (error || !context) return error || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const sp = new URL(req.url).searchParams
    const period = sp.get('period') || 'month'
    const { from, to, label } = periodRange(period)
    const roleU = (context.role || '').toUpperCase()
    const isAdmin = roleU.includes('SUPER') || roleU === 'ADMIN' || roleU === 'MANAGER' || roleU.includes('HR') || context.permissions.includes('*')

    const params: any[] = []
    const conds: string[] = []
    if (from) { params.push(from); conds.push(`p."createdAt" >= $${params.length}`) }
    if (to) { params.push(to); conds.push(`p."createdAt" < $${params.length}`) }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : ''

    const [sums, users] = await Promise.all([
      prisma.$queryRawUnsafe<{ uid: string | null; total: number; premium: number }[]>(
        `SELECT l."assignedTo"::text AS uid, SUM(COALESCE(p."policyCount", 1))::float AS total,
                SUM(COALESCE(p."premiumAmount", 0))::float AS premium
           FROM policies p LEFT JOIN leads l ON l.id = p."leadId" ${where} GROUP BY 1`,
        ...params
      ),
      prisma.user.findMany({
        where: { isActive: true, deletedAt: null },
        select: { id: true, fullName: true, email: true, role: { select: { name: true } } },
      }),
    ])

    const byUser = new Map(sums.map((s) => [s.uid || '', s]))
    const round = (n: number) => Math.round(n * 10) / 10
    const teams: Record<Exclude<Team, 'other'>, { count: number; premium: number; members: any[] }> = {
      sales: { count: 0, premium: 0, members: [] },
      operation: { count: 0, premium: 0, members: [] },
      renewal: { count: 0, premium: 0, members: [] },
    }
    for (const u of users) {
      const t = teamOf(u.role?.name)
      const s = byUser.get(u.id)
      const count = round(s?.total || 0)
      const premium = Math.round(s?.premium || 0)
      if (t !== 'other') {
        teams[t].count += count
        teams[t].premium += premium
        teams[t].members.push({ userId: u.id, name: u.fullName || u.email, role: u.role?.name || '', count, premium })
      }
    }
    for (const t of Object.values(teams)) {
      t.count = round(t.count)
      t.members.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      t.members.forEach((m, i) => (m.rank = i + 1))
    }
    const torqueCount = round(sums.reduce((a, s) => a + (s.total || 0), 0))
    const torquePremium = Math.round(sums.reduce((a, s) => a + (s.premium || 0), 0))
    const mine = byUser.get(context.userId)
    const myTeam = teamOf(users.find((u) => u.id === context.userId)?.role?.name)
    const myRank = myTeam !== 'other' ? teams[myTeam].members.find((m) => m.userId === context.userId)?.rank ?? null : null

    let policies: any[] | undefined
    if (isAdmin) {
      const rows: any[] = await prisma.$queryRawUnsafe(
        `SELECT p.id::text, p."policyNumber", p.provider, p.type, p."premiumAmount"::float AS premium,
                COALESCE(p."policyCount", 1)::float AS count, p."createdAt",
                l."clientName", l."vehicleNo", l."assignedTo"::text AS uid
           FROM policies p LEFT JOIN leads l ON l.id = p."leadId" ${where}
          ORDER BY p."createdAt" DESC LIMIT 200`,
        ...params
      )
      const uMap = new Map(users.map((u) => [u.id, u]))
      policies = rows.map((r) => {
        const u = r.uid ? uMap.get(r.uid) : undefined
        return {
          id: r.id,
          policyNumber: r.policyNumber,
          provider: r.provider,
          type: r.type,
          premium: Math.round(r.premium || 0),
          count: r.count,
          createdAt: r.createdAt,
          clientName: r.clientName,
          vehicleNo: r.vehicleNo,
          by: u ? u.fullName || u.email : 'Unassigned',
          team: teamOf(u?.role?.name),
        }
      })
    }

    return NextResponse.json({
      period,
      periodLabel: label,
      isAdmin,
      me: { count: round(mine?.total || 0), premium: Math.round(mine?.premium || 0), team: myTeam, rank: myRank },
      teams,
      torque: { count: torqueCount, premium: torquePremium },
      policies,
    })
  } catch (err) {
    console.error('[home scoreboard GET]', err)
    return NextResponse.json({ error: 'Failed to load scoreboard' }, { status: 500 })
  }
}
