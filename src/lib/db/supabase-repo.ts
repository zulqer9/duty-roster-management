import { ChangeHistoryItem } from '@/domain/comparison';
import {
  DutyBalanceLedger,
  Employee,
  GovernmentHoliday,
  LeaveAndTrainingRecord,
  OrganizationSettings,
  PublicEmployeeProfile,
  Roster,
  RosterAssignment,
} from '@/domain/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  AuditLogItem,
  BackupBundle,
  PersonalReservedDoEntry,
  RosterRepository,
  RosterVersionItem,
} from './repository';

export class SupabaseRosterRepository implements RosterRepository {
  async healthCheck(): Promise<{ ok: boolean; driver: 'supabase' | 'pglite' }> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from('organization_settings')
      .select('id')
      .limit(1);
    if (error) throw error;
    return { ok: true, driver: 'supabase' };
  }

  async getSettings(): Promise<OrganizationSettings> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('organization_settings')
      .select('*')
      .limit(1)
      .single();
    if (error) throw error;
    return data as OrganizationSettings;
  }

  async updateSettings(
    patch: Partial<OrganizationSettings>,
    actorEmail: string
  ): Promise<OrganizationSettings> {
    const supabase = await createSupabaseServerClient();
    const current = await this.getSettings();
    const { data, error } = await supabase
      .from('organization_settings')
      .update({ ...patch, updated_by: actorEmail, updated_at: new Date().toISOString() })
      .eq('id', current.id)
      .select('*')
      .single();
    if (error) throw error;

    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'UPDATE_ORG_SETTINGS',
      entity_type: 'organization_settings',
      entity_id: current.id,
      previous_value: current,
      new_value: data,
      reason: 'Admin updated organization settings',
    });
    return data as OrganizationSettings;
  }

  async listPublicEmployees(): Promise<PublicEmployeeProfile[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('public_employee_profiles')
      .select(
        'id, employee_code, name, designation, department, is_active, duty_eligible, night_eligible, night_sequence_order'
      )
      .order('night_sequence_order', { ascending: true })
      .order('employee_code', { ascending: true });
    if (error) throw error;
    return (data ?? []) as PublicEmployeeProfile[];
  }

  async listAdminEmployees(): Promise<Employee[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .order('night_sequence_order', { ascending: true })
      .order('employee_code', { ascending: true });
    if (error) throw error;
    return (data ?? []) as Employee[];
  }

  async createEmployee(emp: Omit<Employee, 'id'>, actorEmail: string): Promise<Employee> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('employees')
      .insert(emp)
      .select('*')
      .single();
    if (error) throw error;
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_EMPLOYEE',
      entity_type: 'employees',
      entity_id: data.id,
      previous_value: null,
      new_value: data,
      reason: 'Created employee record',
    });
    return data as Employee;
  }

  async updateEmployee(
    id: string,
    patch: Partial<Employee>,
    actorEmail: string
  ): Promise<Employee> {
    const supabase = await createSupabaseServerClient();
    const { data: prev } = await supabase.from('employees').select('*').eq('id', id).single();
    const { data, error } = await supabase
      .from('employees')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;

    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'UPDATE_EMPLOYEE',
      entity_type: 'employees',
      entity_id: id,
      previous_value: prev,
      new_value: data,
      reason: 'Updated employee record',
    });
    return data as Employee;
  }

  async listHolidays(): Promise<GovernmentHoliday[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('government_holidays')
      .select('*')
      .order('holiday_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as GovernmentHoliday[];
  }

  async createHoliday(
    h: Omit<GovernmentHoliday, 'id'>,
    actorEmail: string
  ): Promise<GovernmentHoliday> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('government_holidays')
      .insert(h)
      .select('*')
      .single();
    if (error) throw error;
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_HOLIDAY',
      entity_type: 'government_holidays',
      entity_id: data.id,
      previous_value: null,
      new_value: data,
      reason: `Added holiday ${h.title}`,
    });
    return data as GovernmentHoliday;
  }

  async deleteHoliday(id: string, actorEmail: string): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { data: prev } = await supabase
      .from('government_holidays')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const { error } = await supabase.from('government_holidays').delete().eq('id', id);
    if (error) throw error;
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'DELETE_HOLIDAY',
      entity_type: 'government_holidays',
      entity_id: id,
      previous_value: prev,
      new_value: null,
      reason: 'Removed government holiday',
    });
  }

  async listLeaveRecords(): Promise<LeaveAndTrainingRecord[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('leave_and_training_records')
      .select('*')
      .order('start_date', { ascending: false });
    if (error) throw error;
    return (data ?? []) as LeaveAndTrainingRecord[];
  }

  async createLeaveRecord(
    rec: Omit<LeaveAndTrainingRecord, 'id'>,
    actorEmail: string
  ): Promise<LeaveAndTrainingRecord> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('leave_and_training_records')
      .insert({ ...rec, created_by: actorEmail })
      .select('*')
      .single();
    if (error) throw error;
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_LEAVE_TRAINING',
      entity_type: 'leave_and_training_records',
      entity_id: data.id,
      previous_value: null,
      new_value: data,
      reason: rec.reason || rec.record_type,
    });
    return data as LeaveAndTrainingRecord;
  }

  async deleteLeaveRecord(id: string, actorEmail: string): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { data: prev } = await supabase
      .from('leave_and_training_records')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    const { error } = await supabase
      .from('leave_and_training_records')
      .delete()
      .eq('id', id);
    if (error) throw error;
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'DELETE_LEAVE_TRAINING',
      entity_type: 'leave_and_training_records',
      entity_id: id,
      previous_value: prev,
      new_value: null,
      reason: 'Deleted leave/training record',
    });
  }

  async listRosters(year?: number, month?: number, includeDrafts = false): Promise<Roster[]> {
    const supabase = await createSupabaseServerClient();
    let q = supabase
      .from('rosters')
      .select('*')
      .order('year', { ascending: false })
      .order('month', { ascending: false })
      .order('roster_type', { ascending: true })
      .order('revision_number', { ascending: false });

    if (year !== undefined) q = q.eq('year', year);
    if (month !== undefined) q = q.eq('month', month);
    if (!includeDrafts) q = q.in('status', ['approved', 'active']);

    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as Roster[];
  }

  async getRosterById(id: string, includeDrafts = false): Promise<Roster | null> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('rosters')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (!includeDrafts && data.status !== 'approved' && data.status !== 'active') {
      return null;
    }
    return data as Roster;
  }

  async getAssignments(rosterId: string): Promise<RosterAssignment[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('roster_assignments')
      .select('*')
      .eq('roster_id', rosterId)
      .order('duty_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as RosterAssignment[];
  }

  async saveDraftRoster(params: {
    roster: Omit<Roster, 'id' | 'approved_at' | 'approved_by'>;
    assignments: RosterAssignment[];
    balances: DutyBalanceLedger[];
    actorEmail: string;
  }): Promise<Roster> {
    const supabase = await createSupabaseServerClient();
    const { roster, assignments, balances, actorEmail } = params;

    const { data: existingDraft } = await supabase
      .from('rosters')
      .select('*')
      .eq('year', roster.year)
      .eq('month', roster.month)
      .eq('roster_type', 'master')
      .eq('status', 'draft')
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    let savedRoster: Roster;
    if (existingDraft) {
      const { data: upd, error: updErr } = await supabase
        .from('rosters')
        .update({
          morning_staffing: roster.morning_staffing,
          evening_staffing: roster.evening_staffing,
          night_staffing_selected: roster.night_staffing_selected,
          night_formula_n: roster.night_formula_n,
          eligible_night_count: roster.eligible_night_count,
          validation_summary: roster.validation_summary,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingDraft.id)
        .select('*')
        .single();
      if (updErr) throw updErr;
      savedRoster = upd as Roster;

      const { error: delErr } = await supabase
        .from('roster_assignments')
        .delete()
        .eq('roster_id', savedRoster.id);
      if (delErr) throw delErr;
    } else {
      const { data: maxRow } = await supabase
        .from('rosters')
        .select('revision_number')
        .eq('year', roster.year)
        .eq('month', roster.month)
        .eq('roster_type', 'master')
        .order('revision_number', { ascending: false })
        .limit(1)
        .maybeSingle();
      const nextRev = (maxRow?.revision_number ?? 0) + 1;

      const { data: ins, error: insErr } = await supabase
        .from('rosters')
        .insert({
          year: roster.year,
          month: roster.month,
          roster_type: 'master',
          status: 'draft',
          revision_number: nextRev,
          parent_master_id: roster.parent_master_id,
          morning_staffing: roster.morning_staffing,
          evening_staffing: roster.evening_staffing,
          night_staffing_selected: roster.night_staffing_selected,
          night_formula_n: roster.night_formula_n,
          eligible_night_count: roster.eligible_night_count,
          validation_summary: roster.validation_summary,
          created_by: actorEmail,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;
      savedRoster = ins as Roster;
    }

    const rows = assignments.map((a) => ({
      roster_id: savedRoster.id,
      employee_id: a.employee_id,
      duty_date: a.duty_date,
      shift_code: a.shift_code,
      is_locked: a.is_locked,
      is_double_duty: a.is_double_duty,
      secondary_shift_code: a.secondary_shift_code,
      source: a.source,
      night_sequence_position: a.night_sequence_position,
    }));

    if (rows.length > 0) {
      const { error: aErr } = await supabase.from('roster_assignments').insert(rows);
      if (aErr) throw aErr;
    }

    if (balances.length > 0) {
      const { error: bErr } = await supabase
        .from('duty_balance_ledgers')
        .upsert(balances, { onConflict: 'employee_id,year,month' });
      if (bErr) throw bErr;
    }

    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'GENERATE_DRAFT_ROSTER',
      entity_type: 'rosters',
      entity_id: savedRoster.id,
      previous_value: null,
      new_value: { year: roster.year, month: roster.month, revision: savedRoster.revision_number },
      reason: `Generated draft roster for ${roster.year}-${roster.month}`,
    });

    return savedRoster;
  }

  async replaceAssignments(
    rosterId: string,
    assignments: RosterAssignment[],
    balances: DutyBalanceLedger[],
    actorEmail: string,
    actionSummary: string
  ): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const roster = await this.getRosterById(rosterId, true);
    if (!roster) throw new Error('Roster not found.');
    if (roster.roster_type === 'master' && roster.status !== 'draft') {
      throw new Error('Approved Master Roster is immutable.');
    }

    const { error: delErr } = await supabase
      .from('roster_assignments')
      .delete()
      .eq('roster_id', rosterId);
    if (delErr) throw delErr;

    const rows = assignments.map((a) => ({
      roster_id: rosterId,
      employee_id: a.employee_id,
      duty_date: a.duty_date,
      shift_code: a.shift_code,
      is_locked: a.is_locked,
      is_double_duty: a.is_double_duty,
      secondary_shift_code: a.secondary_shift_code,
      source: a.source,
      night_sequence_position: a.night_sequence_position,
    }));

    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('roster_assignments').insert(rows);
      if (insErr) throw insErr;
    }

    if (balances.length > 0) {
      const { error: bErr } = await supabase
        .from('duty_balance_ledgers')
        .upsert(balances, { onConflict: 'employee_id,year,month' });
      if (bErr) throw bErr;
    }

    if (roster.roster_type === 'running') {
      const { data: maxVer } = await supabase
        .from('roster_versions')
        .select('version_number')
        .eq('roster_id', rosterId)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();
      const nextVer = (maxVer?.version_number ?? 0) + 1;
      await supabase.from('roster_versions').insert({
        roster_id: rosterId,
        version_number: nextVer,
        snapshot_json: assignments,
        change_summary: actionSummary,
        created_by: actorEmail,
      });
    }
  }

  async approveMasterRoster(
    rosterId: string,
    actorEmail: string
  ): Promise<{ approvedMaster: Roster; runningRoster: Roster }> {
    const supabase = await createSupabaseServerClient();
    const draft = await this.getRosterById(rosterId, true);
    if (!draft || draft.roster_type !== 'master' || draft.status !== 'draft') {
      throw new Error('Only a Draft Master Roster can be approved.');
    }
    if (!draft.validation_summary.isValid) {
      throw new Error('Cannot approve Master Roster with unresolved validation errors.');
    }

    const assignments = await this.getAssignments(rosterId);

    await supabase
      .from('rosters')
      .update({ status: 'superseded', updated_at: new Date().toISOString() })
      .eq('year', draft.year)
      .eq('month', draft.month)
      .eq('roster_type', 'master')
      .eq('status', 'approved');

    const { data: appData, error: appErr } = await supabase
      .from('rosters')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: actorEmail,
        updated_at: new Date().toISOString(),
      })
      .eq('id', rosterId)
      .select('*')
      .single();
    if (appErr) throw appErr;
    const approvedMaster = appData as Roster;

    await supabase
      .from('rosters')
      .update({ status: 'superseded', updated_at: new Date().toISOString() })
      .eq('year', draft.year)
      .eq('month', draft.month)
      .eq('roster_type', 'running')
      .eq('status', 'active');

    const { data: maxRun } = await supabase
      .from('rosters')
      .select('revision_number')
      .eq('year', draft.year)
      .eq('month', draft.month)
      .eq('roster_type', 'running')
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: runData, error: runErr } = await supabase
      .from('rosters')
      .insert({
        year: approvedMaster.year,
        month: approvedMaster.month,
        roster_type: 'running',
        status: 'active',
        revision_number: (maxRun?.revision_number ?? 0) + 1,
        parent_master_id: approvedMaster.id,
        morning_staffing: approvedMaster.morning_staffing,
        evening_staffing: approvedMaster.evening_staffing,
        night_staffing_selected: approvedMaster.night_staffing_selected,
        night_formula_n: approvedMaster.night_formula_n,
        eligible_night_count: approvedMaster.eligible_night_count,
        validation_summary: approvedMaster.validation_summary,
        approved_at: new Date().toISOString(),
        approved_by: actorEmail,
        created_by: actorEmail,
      })
      .select('*')
      .single();
    if (runErr) throw runErr;
    const runningRoster = runData as Roster;

    const runRows = assignments.map((a) => ({
      roster_id: runningRoster.id,
      employee_id: a.employee_id,
      duty_date: a.duty_date,
      shift_code: a.shift_code,
      is_locked: a.is_locked,
      is_double_duty: a.is_double_duty,
      secondary_shift_code: a.secondary_shift_code,
      source: a.source,
      night_sequence_position: a.night_sequence_position,
    }));
    if (runRows.length > 0) {
      const { error: rErr } = await supabase.from('roster_assignments').insert(runRows);
      if (rErr) throw rErr;
    }

    await supabase.from('roster_versions').insert({
      roster_id: runningRoster.id,
      version_number: 1,
      snapshot_json: assignments,
      change_summary: `Initial Running Roster created from Approved Master Rev ${approvedMaster.revision_number}`,
      created_by: actorEmail,
    });

    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'APPROVE_MASTER_ROSTER',
      entity_type: 'rosters',
      entity_id: approvedMaster.id,
      previous_value: { status: 'draft' },
      new_value: { status: 'approved', runningRosterId: runningRoster.id },
      reason: `Approved Master Rev ${approvedMaster.revision_number}`,
    });

    return { approvedMaster, runningRoster };
  }

  async createMasterRevision(year: number, month: number, actorEmail: string): Promise<Roster> {
    const supabase = await createSupabaseServerClient();
    const { data: existingDraft } = await supabase
      .from('rosters')
      .select('*')
      .eq('year', year)
      .eq('month', month)
      .eq('roster_type', 'master')
      .eq('status', 'draft')
      .maybeSingle();
    if (existingDraft) return existingDraft as Roster;

    const { data: baseMaster } = await supabase
      .from('rosters')
      .select('*')
      .eq('year', year)
      .eq('month', month)
      .eq('roster_type', 'master')
      .eq('status', 'approved')
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!baseMaster) throw new Error('No approved Master Roster found to revise.');

    const assignments = await this.getAssignments(baseMaster.id);
    const { data: maxRev } = await supabase
      .from('rosters')
      .select('revision_number')
      .eq('year', year)
      .eq('month', month)
      .eq('roster_type', 'master')
      .order('revision_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: newDraft, error } = await supabase
      .from('rosters')
      .insert({
        year,
        month,
        roster_type: 'master',
        status: 'draft',
        revision_number: (maxRev?.revision_number ?? 1) + 1,
        parent_master_id: baseMaster.id,
        morning_staffing: baseMaster.morning_staffing,
        evening_staffing: baseMaster.evening_staffing,
        night_staffing_selected: baseMaster.night_staffing_selected,
        night_formula_n: baseMaster.night_formula_n,
        eligible_night_count: baseMaster.eligible_night_count,
        validation_summary: baseMaster.validation_summary,
        created_by: actorEmail,
      })
      .select('*')
      .single();
    if (error) throw error;

    const rows = assignments.map((a) => ({
      roster_id: newDraft.id,
      employee_id: a.employee_id,
      duty_date: a.duty_date,
      shift_code: a.shift_code,
      is_locked: a.is_locked,
      is_double_duty: a.is_double_duty,
      secondary_shift_code: a.secondary_shift_code,
      source: a.source,
      night_sequence_position: a.night_sequence_position,
    }));
    if (rows.length > 0) {
      await supabase.from('roster_assignments').insert(rows);
    }

    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_MASTER_REVISION',
      entity_type: 'rosters',
      entity_id: newDraft.id,
      previous_value: { baseMasterId: baseMaster.id },
      new_value: { revision: newDraft.revision_number },
      reason: `Created Master Roster revision ${newDraft.revision_number}`,
    });

    return newDraft as Roster;
  }

  async listChangeHistory(rosterId: string): Promise<ChangeHistoryItem[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('duty_change_history')
      .select('*')
      .eq('roster_id', rosterId)
      .order('changed_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as ChangeHistoryItem[];
  }

  async recordChangeHistory(
    entry: Omit<ChangeHistoryItem, 'id' | 'changed_at'> & { roster_id?: string }
  ): Promise<ChangeHistoryItem> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('duty_change_history')
      .insert(entry)
      .select('*')
      .single();
    if (error) throw error;
    return data as ChangeHistoryItem;
  }

  async listRosterVersions(rosterId: string): Promise<RosterVersionItem[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('roster_versions')
      .select('*')
      .eq('roster_id', rosterId)
      .order('version_number', { ascending: false });
    if (error) throw error;
    return (data ?? []) as RosterVersionItem[];
  }

  async listBalances(year: number, month: number): Promise<DutyBalanceLedger[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('duty_balance_ledgers')
      .select('*')
      .eq('year', year)
      .eq('month', month);
    if (error) throw error;
    return (data ?? []) as DutyBalanceLedger[];
  }

  async listReservedDoLedger(employeeId?: string): Promise<PersonalReservedDoEntry[]> {
    const supabase = await createSupabaseServerClient();
    let q = supabase
      .from('personal_reserved_do_ledger')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (employeeId) q = q.eq('employee_id', employeeId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as PersonalReservedDoEntry[];
  }

  async adjustPersonalReservedDo(params: {
    employeeId: string;
    delta: number;
    entryType: 'manual_credit' | 'manual_debit' | 'adjustment';
    reason: string;
    actorEmail: string;
  }): Promise<PersonalReservedDoEntry> {
    const supabase = await createSupabaseServerClient();
    const { data: emp, error: empErr } = await supabase
      .from('employees')
      .select('personal_reserved_do_balance')
      .eq('id', params.employeeId)
      .single();
    if (empErr) throw empErr;

    const newBalance = Number(emp.personal_reserved_do_balance) + params.delta;
    const { error: updErr } = await supabase
      .from('employees')
      .update({ personal_reserved_do_balance: newBalance, updated_at: new Date().toISOString() })
      .eq('id', params.employeeId);
    if (updErr) throw updErr;

    const { data, error } = await supabase
      .from('personal_reserved_do_ledger')
      .insert({
        employee_id: params.employeeId,
        delta: params.delta,
        balance_after: newBalance,
        entry_type: params.entryType,
        reason: params.reason,
        recorded_by: params.actorEmail,
      })
      .select('*')
      .single();
    if (error) throw error;

    await this.addAuditLog({
      actor_id: params.actorEmail,
      actor_role: 'admin',
      action: 'ADJUST_PERSONAL_RESERVED_DO',
      entity_type: 'personal_reserved_do_ledger',
      entity_id: data.id,
      previous_value: { balance: emp.personal_reserved_do_balance },
      new_value: { balance: newBalance, delta: params.delta },
      reason: params.reason,
    });

    return data as PersonalReservedDoEntry;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogItem[]> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as AuditLogItem[];
  }

  async addAuditLog(entry: Omit<AuditLogItem, 'id' | 'created_at'>): Promise<void> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from('audit_logs').insert(entry);
    if (error) throw error;
  }

  async exportFullBackup(): Promise<BackupBundle> {
    const supabase = await createSupabaseServerClient();
    const [
      settings,
      employees,
      holidays,
      leaveRecords,
      rosters,
      assignRes,
      balRes,
      reservedDoLedger,
      histRes,
      auditLogs,
    ] = await Promise.all([
      this.getSettings(),
      this.listAdminEmployees(),
      this.listHolidays(),
      this.listLeaveRecords(),
      this.listRosters(undefined, undefined, true),
      supabase.from('roster_assignments').select('*'),
      supabase.from('duty_balance_ledgers').select('*'),
      this.listReservedDoLedger(),
      supabase.from('duty_change_history').select('*').order('changed_at', { ascending: false }),
      this.listAuditLogs(500),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      version: '1.0',
      organizationSettings: settings,
      employees,
      holidays,
      leaveRecords,
      rosters,
      assignments: (assignRes.data ?? []) as RosterAssignment[],
      balances: (balRes.data ?? []) as DutyBalanceLedger[],
      reservedDoLedger,
      changeHistory: (histRes.data ?? []) as ChangeHistoryItem[],
      auditLogs,
    };
  }
}
