/** Parse an integer query param safely: NaN / out-of-range values fall back or clamp. */
export function intParam(raw: string | null, fallback: number, min: number, max: number): number {
  const n = parseInt(raw ?? '', 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, min), max)
}
