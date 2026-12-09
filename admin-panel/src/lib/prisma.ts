import { PrismaClient } from '@prisma/client'

// ─────────────────────────────────────────────────────────────────────────────
// Prisma Singleton for Vercel Serverless Functions
// ─────────────────────────────────────────────────────────────────────────────
// In production (Vercel), each serverless invocation runs in an isolated
// module context. We attach the client to `globalThis` so that warm
// Lambda containers reuse the same connection instead of opening a new one
// on every request (which exhausts the PgBouncer pool).
// ─────────────────────────────────────────────────────────────────────────────

declare global {
  // eslint-disable-next-line no-var
  var _prisma: PrismaClient | undefined
}

// `connection_limit=1` in DATABASE_URL makes every query in a request run one
// after another (Promise.all becomes sequential). Allow a small pool per instance;
// PgBouncer (port 6543) still caps total connections on the Supabase side.
function databaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL
  if (!raw) return raw
  try {
    const u = new URL(raw)
    const limit = Number(u.searchParams.get('connection_limit') || '0')
    if (limit < 5) u.searchParams.set('connection_limit', process.env.PRISMA_CONNECTION_LIMIT || '5')
    return u.toString()
  } catch {
    return raw
  }
}

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    datasourceUrl: databaseUrl(),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

// ✅ Always cache on globalThis – both in dev and production
const prisma = globalThis._prisma ?? createPrismaClient()

if (!globalThis._prisma) {
  globalThis._prisma = prisma
}

export default prisma
