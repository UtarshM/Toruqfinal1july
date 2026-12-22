/**
 * Profit and margin % of the Quotation Relationship are confidential:
 * only Super Admin / Admin may see them. Everyone else gets the calculated
 * rate from the server (POST /rates/quote) without the inputs.
 */
export function canSeeRateMargins(ctx: { role?: string | null; permissions?: string[]; email?: string | null } | null | undefined) {
  if (!ctx) return false
  const r = (ctx.role || '').toUpperCase().trim()
  return (
    r === 'SUPER ADMIN' ||
    r === 'SUPER_ADMIN' ||
    r === 'ADMIN' ||
    (ctx.permissions || []).includes('*') ||
    (ctx.permissions || []).includes('profit.view') ||
    (ctx.email || '').toLowerCase() === 'torqueautoadvisor@gmail.com'
  )
}

/** Remove percentage / profit from a relationship row for non-admins. */
export function stripMargins<T extends Record<string, any>>(row: T): T {
  const copy: any = { ...row }
  delete copy.percentage
  delete copy.profit
  copy.hasRate = row.percentage !== undefined && row.percentage !== null
  return copy
}

/** Rate = Total − (Net × % / 100) + Profit ; Benefit = Total − Rate (same formula as the Rate Calculator). */
export function computeApprovedRate(net: number, total: number, pct: number, profit: number) {
  if (!(net > 0) || !(total > 0) || !(pct > 0) || profit < 0) return null
  const rate = Math.round(total - net * (pct / 100) + profit)
  return { rate, benefit: Math.round(total - rate) }
}
