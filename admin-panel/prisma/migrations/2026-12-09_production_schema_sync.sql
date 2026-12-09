-- Production schema sync — fixes errors seen in Vercel runtime logs (2026-12-09)
-- Safe to run more than once (IF NOT EXISTS everywhere). Run in the PRODUCTION
-- Supabase SQL editor (project ugwklaxdyibldmgdadyc). Take a backup first.

BEGIN;

-- 1. policies.policyCount  → fixes Lead detail / policy form loading + leaderboard
ALTER TABLE public.policies
  ADD COLUMN IF NOT EXISTS "policyCount" DOUBLE PRECISION NOT NULL DEFAULT 1.0;

-- 2. sync_events → fixes mobile /api/v1/sync/pull
CREATE TABLE IF NOT EXISTS public.sync_events (
  "id"         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "sequence"   BIGSERIAL,
  "entityType" TEXT NOT NULL,
  "entityId"   TEXT NOT NULL,
  "action"     TEXT NOT NULL,
  "payload"    JSONB NOT NULL,
  "userId"     UUID,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "sync_events_sequence_idx"              ON public.sync_events ("sequence");
CREATE INDEX IF NOT EXISTS "sync_events_entityType_entityId_idx"   ON public.sync_events ("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "sync_events_createdAt_idx"             ON public.sync_events ("createdAt");

-- 3. otp_verifications → fixes staff OTP login
CREATE TABLE IF NOT EXISTS public.otp_verifications (
  "id"         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "email"      TEXT NOT NULL,
  "otp"        TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts"   INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "otp_verifications_email_idx" ON public.otp_verifications ("email");

-- 4. hr_swipes → fixes HR attendance report / payroll.
--    /hr/swipes creates the table with swipe_date + created_at, but
--    /hr/attendance/report reads swipe_time + date_ist. Add both columns and
--    backfill them from the existing data (old swipes keep their real time).
ALTER TABLE IF EXISTS public.hr_swipes ADD COLUMN IF NOT EXISTS swipe_time TIMESTAMPTZ;
ALTER TABLE IF EXISTS public.hr_swipes ADD COLUMN IF NOT EXISTS date_ist TEXT;
UPDATE public.hr_swipes SET swipe_time = created_at WHERE swipe_time IS NULL;
UPDATE public.hr_swipes SET date_ist = swipe_date WHERE date_ist IS NULL;
ALTER TABLE public.hr_swipes ALTER COLUMN swipe_time SET DEFAULT NOW();

-- 5. Rate Calculator: deactivate companies that no longer have any active
--    Quotation Relationship (cleans up companies deleted before the fix).
UPDATE public.company_details c
SET status = 2, "updatedAt" = NOW()
WHERE c.status = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.quotation_relationship_details r
    WHERE r."companyId" = c.id AND r.status = 1
  );

COMMIT;

-- Lock down the new tables (server uses Prisma/service role, so RLS with no
-- policies blocks only direct anon/authenticated client access).
ALTER TABLE public.sync_events       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;

-- Verify:
-- SELECT column_name FROM information_schema.columns WHERE table_name='policies' AND column_name='policyCount';
-- SELECT to_regclass('public.sync_events'), to_regclass('public.otp_verifications');
-- SELECT name, status FROM public.company_details ORDER BY status, name;
