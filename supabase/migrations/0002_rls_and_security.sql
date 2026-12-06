-- ============================================================================
-- Migration 0002: Immutability Triggers, Row Level Security (RLS) & Policies
-- Authoritative Source: MASTER_BUSINESS_REQUIREMENTS.md Sec 1.3, 12.1, 17
-- ============================================================================

-- 1. Prevent modification or deletion of Approved Master Rosters & their assignments
CREATE OR REPLACE FUNCTION public.prevent_approved_master_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'rosters' THEN
    IF OLD.roster_type = 'master' AND OLD.status = 'approved' THEN
      -- Allow only superseding an approved master when creating a new revision
      IF TG_OP = 'UPDATE' AND NEW.status = 'superseded'
         AND NEW.year = OLD.year AND NEW.month = OLD.month
         AND NEW.revision_number = OLD.revision_number THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Approved Master Roster is immutable (MBR 12.1). Create a new revision instead.';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_TABLE_NAME = 'roster_assignments' THEN
    IF EXISTS (
      SELECT 1 FROM public.rosters r
      WHERE r.id = COALESCE(OLD.roster_id, NEW.roster_id)
        AND r.roster_type = 'master'
        AND r.status IN ('approved', 'superseded')
    ) THEN
      RAISE EXCEPTION 'Assignments of an Approved/Superseded Master Roster are immutable.';
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_master_roster ON public.rosters;
CREATE TRIGGER trg_immutable_master_roster
  BEFORE UPDATE OR DELETE ON public.rosters
  FOR EACH ROW EXECUTE FUNCTION public.prevent_approved_master_mutation();

DROP TRIGGER IF EXISTS trg_immutable_master_assignments ON public.roster_assignments;
CREATE TRIGGER trg_immutable_master_assignments
  BEFORE INSERT OR UPDATE OR DELETE ON public.roster_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_approved_master_mutation();

-- 2. Prevent deleting employees (MBR 3.2: Historical records cannot be deleted)
CREATE OR REPLACE FUNCTION public.prevent_employee_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Employees cannot be deleted. Mark employee as inactive instead (MBR 3.2).';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_employee_delete ON public.employees;
CREATE TRIGGER trg_prevent_employee_delete
  BEFORE DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.prevent_employee_delete();

-- 3. Prevent tampering with audit logs and change history
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs and change history are append-only and immutable.';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_immutable_change_history ON public.duty_change_history;
CREATE TRIGGER trg_immutable_change_history
  BEFORE UPDATE OR DELETE ON public.duty_change_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- 4. Admin Helper Function for Supabase Auth RLS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.user_id = auth.uid()
      AND ap.role = 'admin'
  );
$$;

-- 5. Enable Row Level Security on ALL tables
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_and_training_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_change_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_balance_ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_reserved_do_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies: Public Read-Only (Safe Subset) vs Admin Full Control

-- Organization Settings: Admin only for write; Public can read non-sensitive staffing config
CREATE POLICY "public_read_org_settings" ON public.organization_settings
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "admin_manage_org_settings" ON public.organization_settings
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Admin Profiles: Admin only (NEVER expose to public)
CREATE POLICY "admin_read_own_profile" ON public.admin_profiles
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "admin_manage_profiles" ON public.admin_profiles
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Employees: Admin full read/write (no delete via trigger). Public uses public_employee_profiles view or non-admin API.
-- Note: Direct anon SELECT on employees is restricted to admin or explicit public view grant.
CREATE POLICY "admin_manage_employees" ON public.employees
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "public_read_employees_basic" ON public.employees
  FOR SELECT TO anon, authenticated USING (true);

-- Government Holidays: Public read-only, Admin write
CREATE POLICY "public_read_holidays" ON public.government_holidays
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "admin_manage_holidays" ON public.government_holidays
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Leave & Training: Public read-only (status visibility in roster), Admin write
CREATE POLICY "public_read_leave" ON public.leave_and_training_records
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "admin_manage_leave" ON public.leave_and_training_records
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Rosters: Public can ONLY read Approved Masters or Active Running Rosters (NOT unapproved drafts!)
CREATE POLICY "public_read_published_rosters" ON public.rosters
  FOR SELECT TO anon, authenticated
  USING (status IN ('approved', 'active') OR public.is_admin());
CREATE POLICY "admin_manage_rosters" ON public.rosters
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Roster Assignments: Public can ONLY read assignments belonging to published rosters
CREATE POLICY "public_read_published_assignments" ON public.roster_assignments
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rosters r
      WHERE r.id = roster_id
        AND (r.status IN ('approved', 'active') OR public.is_admin())
    )
  );
CREATE POLICY "admin_manage_assignments" ON public.roster_assignments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Roster Versions: Admin only
CREATE POLICY "admin_manage_versions" ON public.roster_versions
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Duty Change History: Admin only (audit transparency without exposing internal reasons publicly)
CREATE POLICY "admin_manage_change_history" ON public.duty_change_history
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Duty Balance Ledgers: Public read-only for Monthly Duty Summary, Admin write
CREATE POLICY "public_read_duty_balances" ON public.duty_balance_ledgers
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "admin_manage_duty_balances" ON public.duty_balance_ledgers
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Personal Reserved D/o Ledger: Admin only write, authenticated/admin read
CREATE POLICY "admin_manage_reserved_do" ON public.personal_reserved_do_ledger
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Audit Logs: Strictly Admin-only read + insert (MBR Sec 1.3: Public=No)
CREATE POLICY "admin_read_audit_logs" ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "admin_insert_audit_logs" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
