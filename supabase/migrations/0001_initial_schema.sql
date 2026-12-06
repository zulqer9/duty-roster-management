-- ============================================================================
-- Migration 0001: Duty Roster Management System - Core Relational Schema
-- Authoritative Source: MASTER_BUSINESS_REQUIREMENTS.md v2.0
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Organization Configuration (includes configurable unresolved rules from MBR Sec 25)
CREATE TABLE IF NOT EXISTS public.organization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_name TEXT NOT NULL DEFAULT 'Duty Roster Organization',
  default_morning_staffing INTEGER NOT NULL DEFAULT 8 CHECK (default_morning_staffing >= 0),
  default_evening_staffing INTEGER NOT NULL DEFAULT 3 CHECK (default_evening_staffing >= 0),
  default_night_staffing_baseline INTEGER NOT NULL DEFAULT 3 CHECK (default_night_staffing_baseline >= 1),
  night_staffing_min INTEGER NOT NULL DEFAULT 2 CHECK (night_staffing_min >= 1),
  night_staffing_max INTEGER NOT NULL DEFAULT 5 CHECK (night_staffing_max >= night_staffing_min),
  night_staffing_strategy TEXT NOT NULL DEFAULT 'balanced_integer'
    CHECK (night_staffing_strategy IN ('balanced_integer', 'prefer_baseline', 'prefer_higher_coverage')),
  night_block_length INTEGER NOT NULL DEFAULT 1 CHECK (night_block_length >= 1 AND night_block_length <= 7),
  general_duty_strategy TEXT NOT NULL DEFAULT 'shift_parity'
    CHECK (general_duty_strategy IN ('shift_parity', 'total_duty_parity')),
  excess_do_policy TEXT NOT NULL DEFAULT 'carry_forward_review'
    CHECK (excess_do_policy IN ('carry_forward_review', 'reset_monthly', 'manual_admin_only')),
  reserved_do_policy TEXT NOT NULL DEFAULT 'manual_ledger_only'
    CHECK (reserved_do_policy IN ('manual_ledger_only')),
  double_duty_policy TEXT NOT NULL DEFAULT 'require_admin_confirmation'
    CHECK (double_duty_policy IN ('require_admin_confirmation', 'forbid_double_duty')),
  master_deadline_day INTEGER NOT NULL DEFAULT 20 CHECK (master_deadline_day BETWEEN 1 AND 28),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

-- 2. Admin Profiles (maps Supabase auth.users to Admin role)
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  user_id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'System Admin',
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Employees (MBR Section 3: Historical records must never be deleted)
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  duty_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  night_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  initial_monthly_do_balance INTEGER NOT NULL DEFAULT 0,
  personal_reserved_do_balance INTEGER NOT NULL DEFAULT 0,
  night_sequence_order INTEGER NOT NULL DEFAULT 0,
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employees_active ON public.employees (is_active, night_sequence_order);

-- 4. Government Holidays (MBR Section 4.2 & 4.3)
CREATE TABLE IF NOT EXISTS public.government_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Leave & Training Records (MBR Section 6)
CREATE TABLE IF NOT EXISTS public.leave_and_training_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  record_type TEXT NOT NULL CHECK (record_type IN ('short_leave', 'long_leave', 'annual_leave', 'training', 'other_restriction')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  affects_night_eligibility BOOLEAN NOT NULL DEFAULT TRUE,
  affects_general_eligibility BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_leave_employee_dates ON public.leave_and_training_records (employee_id, start_date, end_date);

-- 6. Rosters (Master Draft/Approved/Superseded & Running Operational) (MBR Section 10 & 12)
CREATE TABLE IF NOT EXISTS public.rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year INTEGER NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  roster_type TEXT NOT NULL CHECK (roster_type IN ('master', 'running')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'superseded', 'active')),
  revision_number INTEGER NOT NULL DEFAULT 1 CHECK (revision_number >= 1),
  parent_master_id UUID REFERENCES public.rosters(id) ON DELETE RESTRICT,
  morning_staffing INTEGER NOT NULL CHECK (morning_staffing >= 0),
  evening_staffing INTEGER NOT NULL CHECK (evening_staffing >= 0),
  night_staffing_selected INTEGER NOT NULL CHECK (night_staffing_selected >= 1),
  night_formula_n NUMERIC(10, 4),
  eligible_night_count INTEGER NOT NULL DEFAULT 0,
  validation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_roster_period_type_rev UNIQUE (year, month, roster_type, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_rosters_lookup ON public.rosters (year, month, roster_type, status);

-- 7. Roster Assignments (MBR Section 5, 7, 8, 9, 10, 11)
-- Shift Codes: M=স (Morning), E=বি (Evening), N=রা (Night), NO=N/o, DO=D/o, OFF=Off, LEAVE=Leave, TRAINING=Training
CREATE TABLE IF NOT EXISTS public.roster_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  duty_date DATE NOT NULL,
  shift_code TEXT NOT NULL CHECK (shift_code IN ('M', 'E', 'N', 'NO', 'DO', 'OFF', 'LEAVE', 'TRAINING')),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  is_double_duty BOOLEAN NOT NULL DEFAULT FALSE,
  secondary_shift_code TEXT CHECK (secondary_shift_code IS NULL OR secondary_shift_code IN ('M', 'E')),
  source TEXT NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'shuffle', 'manual', 'exchange', 'forward_shift')),
  night_sequence_position INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_roster_emp_date UNIQUE (roster_id, employee_id, duty_date)
);

CREATE INDEX IF NOT EXISTS idx_assignments_roster_date ON public.roster_assignments (roster_id, duty_date);
CREATE INDEX IF NOT EXISTS idx_assignments_emp_date ON public.roster_assignments (employee_id, duty_date);

-- 8. Running Roster Version Snapshots (MBR Section 12.2)
CREATE TABLE IF NOT EXISTS public.roster_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  snapshot_json JSONB NOT NULL,
  change_summary TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_roster_version UNIQUE (roster_id, version_number)
);

-- 9. Duty Change & Replacement History (MBR Section 12.3, 12.4, 13)
CREATE TABLE IF NOT EXISTS public.duty_change_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  duty_date DATE NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('manual_edit', 'exchange', 'replacement', 'short_leave_forward_shift', 'shuffle', 'double_duty')),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  replacement_employee_id UUID REFERENCES public.employees(id) ON DELETE RESTRICT,
  original_shift TEXT NOT NULL,
  updated_shift TEXT NOT NULL,
  is_same_day_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_change_history_roster ON public.duty_change_history (roster_id, changed_at DESC);

-- 10. Monthly Duty Balance Ledger (MBR Section 7.4, 8.1, 8.4)
-- Strictly separate from Personal Reserved D/o Ledger!
CREATE TABLE IF NOT EXISTS public.duty_balance_ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  fridays_count INTEGER NOT NULL DEFAULT 0,
  holidays_count INTEGER NOT NULL DEFAULT 0,
  monthly_do_entitlement INTEGER NOT NULL DEFAULT 0,
  actual_monthly_do INTEGER NOT NULL DEFAULT 0,
  monthly_do_carry_forward INTEGER NOT NULL DEFAULT 0,
  night_duty_standard INTEGER NOT NULL DEFAULT 0,
  night_duty_actual INTEGER NOT NULL DEFAULT 0,
  next_month_night_adjustment INTEGER NOT NULL DEFAULT 0,
  morning_duty_count INTEGER NOT NULL DEFAULT 0,
  evening_duty_count INTEGER NOT NULL DEFAULT 0,
  general_duty_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_balance_emp_month UNIQUE (employee_id, year, month)
);

-- 11. Personal Reserved D/o Ledger (MBR Section 8.2: Completely separate ledger)
CREATE TABLE IF NOT EXISTS public.personal_reserved_do_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('initial', 'manual_credit', 'manual_debit', 'adjustment')),
  reason TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Immutable Audit Log (MBR Section 17.3)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);

-- 13. Public-safe Employee View (never exposes admin_notes)
CREATE OR REPLACE VIEW public.public_employee_profiles AS
SELECT
  id,
  employee_code,
  name,
  designation,
  department,
  is_active,
  duty_eligible,
  night_eligible,
  night_sequence_order
FROM public.employees;
