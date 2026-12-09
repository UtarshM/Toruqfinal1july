-- HR phases 2-4 tables (reference). The app creates these automatically on first use
-- via ensureHrFeatureTables() in src/lib/hr-features.ts. Safe to run more than once.

CREATE TABLE IF NOT EXISTS hr_leave_types (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  annual_quota NUMERIC(5,1) NOT NULL DEFAULT 0,
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0
);

INSERT INTO hr_leave_types (code, name, annual_quota, is_paid, sort_order) VALUES
  ('CL', 'Casual Leave', 12, TRUE, 1),
  ('SL', 'Sick Leave', 6, TRUE, 2),
  ('PL', 'Paid / Earned Leave', 15, TRUE, 3),
  ('LWP', 'Leave Without Pay', 0, FALSE, 4)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS hr_leave_quotas (
  user_id TEXT NOT NULL,
  leave_code TEXT NOT NULL,
  year INT NOT NULL,
  quota NUMERIC(5,1) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, leave_code, year)
);

CREATE TABLE IF NOT EXISTS hr_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_name TEXT DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'advance',
  amount NUMERIC(12,2) NOT NULL,
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  months INT NOT NULL DEFAULT 1,
  emi_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  start_month TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  remarks TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS hr_advances_user_idx ON hr_advances(user_id, status);

CREATE TABLE IF NOT EXISTS hr_outdoor_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_name TEXT DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'outdoor_duty',
  request_date TEXT NOT NULL,
  from_time TEXT NOT NULL,
  to_time TEXT NOT NULL,
  place TEXT DEFAULT '',
  purpose TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  approved_by TEXT,
  remarks TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS hr_outdoor_user_date_idx ON hr_outdoor_requests(user_id, request_date);

