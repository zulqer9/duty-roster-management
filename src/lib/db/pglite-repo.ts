import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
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
import {
  AuditLogItem,
  BackupBundle,
  PersonalReservedDoEntry,
  RosterRepository,
  RosterVersionItem,
} from './repository';

const globalForPg = globalThis as unknown as {
  __rosterPglite?: Promise<PGlite>;
};

async function initPglite(): Promise<PGlite> {
  const db = new PGlite();
  const schemaPath = path.join(process.cwd(), 'supabase', 'migrations', '0001_initial_schema.sql');
  const seedPath = path.join(process.cwd(), 'supabase', 'seed.sql');

  const rawSchema = fs.readFileSync(schemaPath, 'utf8');
  // PGlite doesn't need pgcrypto extension for gen_random_uuid() (built into PG13+), strip CREATE EXTENSION
  const cleanedSchema = rawSchema.replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/gi, '');
  await db.exec(cleanedSchema);

  if (fs.existsSync(seedPath)) {
    const seedSql = fs.readFileSync(seedPath, 'utf8');
    await db.exec(seedSql);
  }
  return db;
}

async function getDb(): Promise<PGlite> {
  if (!globalForPg.__rosterPglite) {
    globalForPg.__rosterPglite = initPglite();
  }
  return globalForPg.__rosterPglite;
}

function normalizeDate(v: unknown): string {
  if (v instanceof Date) {
    return v.toISOString().slice(0, 10);
  }
  return String(v).slice(0, 10);
}

function normalizeTimestamp(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v ? String(v) : '';
}

function mapRosterRow(r: Record<string, unknown>): Roster {
  return {
    id: String(r.id),
    year: Number(r.year),
    month: Number(r.month),
    roster_type: r.roster_type as Roster['roster_type'],
    status: r.status as Roster['status'],
    revision_number: Number(r.revision_number),
    parent_master_id: r.parent_master_id ? String(r.parent_master_id) : null,
    morning_staffing: Number(r.morning_staffing),
    evening_staffing: Number(r.evening_staffing),
    night_staffing_selected: Number(r.night_staffing_selected),
    night_formula_n: r.night_formula_n !== null ? Number(r.night_formula_n) : null,
    eligible_night_count: Number(r.eligible_night_count),
    validation_summary: (typeof r.validation_summary === 'string'
      ? JSON.parse(r.validation_summary)
      : r.validation_summary) as Roster['validation_summary'],
    approved_at: r.approved_at ? normalizeTimestamp(r.approved_at) : null,
    approved_by: r.approved_by ? String(r.approved_by) : null,
    created_at: r.created_at ? normalizeTimestamp(r.created_at) : undefined,
  };
}

export class PgliteRosterRepository implements RosterRepository {
  async healthCheck(): Promise<{ ok: boolean; driver: 'supabase' | 'pglite' }> {
    const db = await getDb();
    await db.query('SELECT 1');
    return { ok: true, driver: 'pglite' };
  }

  async getSettings(): Promise<OrganizationSettings> {
    const db = await getDb();
    const res = await db.query<OrganizationSettings>(
      'SELECT * FROM public.organization_settings LIMIT 1'
    );
    return res.rows[0];
  }

  async updateSettings(
    patch: Partial<OrganizationSettings>,
    actorEmail: string
  ): Promise<OrganizationSettings> {
    const db = await getDb();
    const current = await this.getSettings();
    const updated = { ...current, ...patch };
    const res = await db.query<OrganizationSettings>(
      `UPDATE public.organization_settings
       SET org_name = $1,
           default_morning_staffing = $2,
           default_evening_staffing = $3,
           default_night_staffing_baseline = $4,
           night_staffing_min = $5,
           night_staffing_max = $6,
           night_staffing_strategy = $7,
           night_block_length = $8,
           general_duty_strategy = $9,
           excess_do_policy = $10,
           double_duty_policy = $11,
           master_deadline_day = $12,
           updated_by = $13,
           updated_at = NOW()
       WHERE id = $14
       RETURNING *`,
      [
        updated.org_name,
        updated.default_morning_staffing,
        updated.default_evening_staffing,
        updated.default_night_staffing_baseline,
        updated.night_staffing_min,
        updated.night_staffing_max,
        updated.night_staffing_strategy,
        updated.night_block_length,
        updated.general_duty_strategy,
        updated.excess_do_policy,
        updated.double_duty_policy,
        updated.master_deadline_day,
        actorEmail,
        current.id,
      ]
    );
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'UPDATE_ORG_SETTINGS',
      entity_type: 'organization_settings',
      entity_id: current.id,
      previous_value: current,
      new_value: res.rows[0],
      reason: 'Admin updated organization settings',
    });
    return res.rows[0];
  }

  async listPublicEmployees(): Promise<PublicEmployeeProfile[]> {
    const db = await getDb();
    const res = await db.query<PublicEmployeeProfile>(
      `SELECT id, employee_code, name, designation, department, is_active, duty_eligible, night_eligible, night_sequence_order
       FROM public.public_employee_profiles
       ORDER BY night_sequence_order ASC, employee_code ASC`
    );
    return res.rows;
  }

  async listAdminEmployees(): Promise<Employee[]> {
    const db = await getDb();
    const res = await db.query<Employee>(
      `SELECT * FROM public.employees ORDER BY night_sequence_order ASC, employee_code ASC`
    );
    return res.rows;
  }

  async createEmployee(emp: Omit<Employee, 'id'>, actorEmail: string): Promise<Employee> {
    const db = await getDb();
    const res = await db.query<Employee>(
      `INSERT INTO public.employees (
        employee_code, name, designation, department, is_active,
        duty_eligible, night_eligible, initial_monthly_do_balance,
        personal_reserved_do_balance, night_sequence_order, admin_notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        emp.employee_code,
        emp.name,
        emp.designation,
        emp.department,
        emp.is_active,
        emp.duty_eligible,
        emp.night_eligible,
        emp.initial_monthly_do_balance,
        emp.personal_reserved_do_balance,
        emp.night_sequence_order,
        emp.admin_notes ?? '',
      ]
    );
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_EMPLOYEE',
      entity_type: 'employees',
      entity_id: res.rows[0].id,
      previous_value: null,
      new_value: res.rows[0],
      reason: 'Created employee record',
    });
    return res.rows[0];
  }

  async updateEmployee(
    id: string,
    patch: Partial<Employee>,
    actorEmail: string
  ): Promise<Employee> {
    const db = await getDb();
    const prevRes = await db.query<Employee>('SELECT * FROM public.employees WHERE id = $1', [id]);
    const prev = prevRes.rows[0];
    if (!prev) throw new Error('Employee not found.');

    const merged = { ...prev, ...patch };
    const res = await db.query<Employee>(
      `UPDATE public.employees
       SET employee_code=$1, name=$2, designation=$3, department=$4,
           is_active=$5, duty_eligible=$6, night_eligible=$7,
           initial_monthly_do_balance=$8, night_sequence_order=$9,
           admin_notes=$10, updated_at=NOW()
       WHERE id=$11 RETURNING *`,
      [
        merged.employee_code,
        merged.name,
        merged.designation,
        merged.department,
        merged.is_active,
        merged.duty_eligible,
        merged.night_eligible,
        merged.initial_monthly_do_balance,
        merged.night_sequence_order,
        merged.admin_notes ?? '',
        id,
      ]
    );
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'UPDATE_EMPLOYEE',
      entity_type: 'employees',
      entity_id: id,
      previous_value: prev,
      new_value: res.rows[0],
      reason: 'Updated employee record',
    });
    return res.rows[0];
  }

  async listHolidays(): Promise<GovernmentHoliday[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.government_holidays ORDER BY holiday_date ASC'
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      holiday_date: normalizeDate(r.holiday_date),
      title: String(r.title),
      description: String(r.description ?? ''),
    }));
  }

  async createHoliday(
    h: Omit<GovernmentHoliday, 'id'>,
    actorEmail: string
  ): Promise<GovernmentHoliday> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      `INSERT INTO public.government_holidays (holiday_date, title, description)
       VALUES ($1, $2, $3) RETURNING *`,
      [h.holiday_date, h.title, h.description]
    );
    const created = {
      id: String(res.rows[0].id),
      holiday_date: normalizeDate(res.rows[0].holiday_date),
      title: String(res.rows[0].title),
      description: String(res.rows[0].description ?? ''),
    };
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_HOLIDAY',
      entity_type: 'government_holidays',
      entity_id: created.id,
      previous_value: null,
      new_value: created,
      reason: `Added holiday ${created.title}`,
    });
    return created;
  }

  async deleteHoliday(id: string, actorEmail: string): Promise<void> {
    const db = await getDb();
    const prev = await db.query('SELECT * FROM public.government_holidays WHERE id = $1', [id]);
    await db.query('DELETE FROM public.government_holidays WHERE id = $1', [id]);
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'DELETE_HOLIDAY',
      entity_type: 'government_holidays',
      entity_id: id,
      previous_value: prev.rows[0] ?? null,
      new_value: null,
      reason: 'Removed government holiday',
    });
  }

  async listLeaveRecords(): Promise<LeaveAndTrainingRecord[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.leave_and_training_records ORDER BY start_date DESC'
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      employee_id: String(r.employee_id),
      record_type: r.record_type as LeaveAndTrainingRecord['record_type'],
      start_date: normalizeDate(r.start_date),
      end_date: normalizeDate(r.end_date),
      affects_night_eligibility: Boolean(r.affects_night_eligibility),
      affects_general_eligibility: Boolean(r.affects_general_eligibility),
      reason: String(r.reason ?? ''),
    }));
  }

  async createLeaveRecord(
    rec: Omit<LeaveAndTrainingRecord, 'id'>,
    actorEmail: string
  ): Promise<LeaveAndTrainingRecord> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      `INSERT INTO public.leave_and_training_records (
        employee_id, record_type, start_date, end_date,
        affects_night_eligibility, affects_general_eligibility, reason, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        rec.employee_id,
        rec.record_type,
        rec.start_date,
        rec.end_date,
        rec.affects_night_eligibility,
        rec.affects_general_eligibility,
        rec.reason,
        actorEmail,
      ]
    );
    const created: LeaveAndTrainingRecord = {
      id: String(res.rows[0].id),
      employee_id: String(res.rows[0].employee_id),
      record_type: res.rows[0].record_type as LeaveAndTrainingRecord['record_type'],
      start_date: normalizeDate(res.rows[0].start_date),
      end_date: normalizeDate(res.rows[0].end_date),
      affects_night_eligibility: Boolean(res.rows[0].affects_night_eligibility),
      affects_general_eligibility: Boolean(res.rows[0].affects_general_eligibility),
      reason: String(res.rows[0].reason ?? ''),
    };
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'CREATE_LEAVE_TRAINING',
      entity_type: 'leave_and_training_records',
      entity_id: created.id,
      previous_value: null,
      new_value: created,
      reason: created.reason || created.record_type,
    });
    return created;
  }

  async deleteLeaveRecord(id: string, actorEmail: string): Promise<void> {
    const db = await getDb();
    const prev = await db.query(
      'SELECT * FROM public.leave_and_training_records WHERE id = $1',
      [id]
    );
    await db.query('DELETE FROM public.leave_and_training_records WHERE id = $1', [id]);
    await this.addAuditLog({
      actor_id: actorEmail,
      actor_role: 'admin',
      action: 'DELETE_LEAVE_TRAINING',
      entity_type: 'leave_and_training_records',
      entity_id: id,
      previous_value: prev.rows[0] ?? null,
      new_value: null,
      reason: 'Deleted leave/training record',
    });
  }

  async listRosters(year?: number, month?: number, includeDrafts = false): Promise<Roster[]> {
    const db = await getDb();
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (year !== undefined) {
      params.push(year);
      clauses.push(`year = $${params.length}`);
    }
    if (month !== undefined) {
      params.push(month);
      clauses.push(`month = $${params.length}`);
    }
    if (!includeDrafts) {
      clauses.push(`status IN ('approved', 'active')`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.rosters ${where} ORDER BY year DESC, month DESC, roster_type ASC, revision_number DESC`,
      params
    );
    return res.rows.map(mapRosterRow);
  }

  async getRosterById(id: string, includeDrafts = false): Promise<Roster | null> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.rosters WHERE id = $1',
      [id]
    );
    if (res.rows.length === 0) return null;
    const roster = mapRosterRow(res.rows[0]);
    if (!includeDrafts && roster.status !== 'approved' && roster.status !== 'active') {
      return null;
    }
    return roster;
  }

  async getAssignments(rosterId: string): Promise<RosterAssignment[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.roster_assignments WHERE roster_id = $1 ORDER BY duty_date ASC, employee_id ASC',
      [rosterId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      roster_id: String(r.roster_id),
      employee_id: String(r.employee_id),
      duty_date: normalizeDate(r.duty_date),
      shift_code: r.shift_code as RosterAssignment['shift_code'],
      is_locked: Boolean(r.is_locked),
      is_double_duty: Boolean(r.is_double_duty),
      secondary_shift_code: r.secondary_shift_code
        ? (r.secondary_shift_code as 'M' | 'E')
        : null,
      source: r.source as RosterAssignment['source'],
      night_sequence_position:
        r.night_sequence_position !== null ? Number(r.night_sequence_position) : null,
    }));
  }

  async saveDraftRoster(params: {
    roster: Omit<Roster, 'id' | 'approved_at' | 'approved_by'>;
    assignments: RosterAssignment[];
    balances: DutyBalanceLedger[];
    actorEmail: string;
  }): Promise<Roster> {
    const db = await getDb();
    const { roster, assignments, balances, actorEmail } = params;

    await db.exec('BEGIN');
    try {
      // Check if an existing draft master exists for this period + revision
      const existing = await db.query<Record<string, unknown>>(
        `SELECT * FROM public.rosters
         WHERE year = $1 AND month = $2 AND roster_type = 'master' AND status = 'draft'
         ORDER BY revision_number DESC LIMIT 1`,
        [roster.year, roster.month]
      );

      let rosterId: string;
      let savedRoster: Roster;

      if (existing.rows.length > 0) {
        rosterId = String(existing.rows[0].id);
        const upd = await db.query<Record<string, unknown>>(
          `UPDATE public.rosters
           SET morning_staffing=$1, evening_staffing=$2, night_staffing_selected=$3,
               night_formula_n=$4, eligible_night_count=$5, validation_summary=$6, updated_at=NOW()
           WHERE id=$7 RETURNING *`,
          [
            roster.morning_staffing,
            roster.evening_staffing,
            roster.night_staffing_selected,
            roster.night_formula_n,
            roster.eligible_night_count,
            JSON.stringify(roster.validation_summary),
            rosterId,
          ]
        );
        savedRoster = mapRosterRow(upd.rows[0]);
        await db.query('DELETE FROM public.roster_assignments WHERE roster_id = $1', [rosterId]);
      } else {
        const revRes = await db.query<{ max_rev: number | null }>(
          `SELECT MAX(revision_number) as max_rev FROM public.rosters
           WHERE year = $1 AND month = $2 AND roster_type = 'master'`,
          [roster.year, roster.month]
        );
        const nextRev = (revRes.rows[0]?.max_rev ?? 0) + 1;
        const ins = await db.query<Record<string, unknown>>(
          `INSERT INTO public.rosters (
            year, month, roster_type, status, revision_number, parent_master_id,
            morning_staffing, evening_staffing, night_staffing_selected,
            night_formula_n, eligible_night_count, validation_summary, created_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            roster.year,
            roster.month,
            'master',
            'draft',
            nextRev,
            roster.parent_master_id,
            roster.morning_staffing,
            roster.evening_staffing,
            roster.night_staffing_selected,
            roster.night_formula_n,
            roster.eligible_night_count,
            JSON.stringify(roster.validation_summary),
            actorEmail,
          ]
        );
        savedRoster = mapRosterRow(ins.rows[0]);
        rosterId = savedRoster.id;
      }

      await this.bulkInsertAssignmentsTx(db, rosterId, assignments);
      await this.upsertBalancesTx(db, balances);
      await db.exec('COMMIT');

      await this.addAuditLog({
        actor_id: actorEmail,
        actor_role: 'admin',
        action: 'GENERATE_DRAFT_ROSTER',
        entity_type: 'rosters',
        entity_id: rosterId,
        previous_value: null,
        new_value: { year: roster.year, month: roster.month, revision: savedRoster.revision_number },
        reason: `Generated draft roster for ${roster.year}-${roster.month}`,
      });

      return savedRoster;
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  private async bulkInsertAssignmentsTx(
    db: PGlite,
    rosterId: string,
    assignments: RosterAssignment[]
  ): Promise<void> {
    if (assignments.length === 0) return;
    const chunkSize = 150;
    for (let i = 0; i < assignments.length; i += chunkSize) {
      const chunk = assignments.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders: string[] = [];
      chunk.forEach((a, idx) => {
        const base = idx * 9;
        placeholders.push(
          `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9})`
        );
        values.push(
          rosterId,
          a.employee_id,
          a.duty_date,
          a.shift_code,
          a.is_locked,
          a.is_double_duty,
          a.secondary_shift_code,
          a.source,
          a.night_sequence_position
        );
      });
      await db.query(
        `INSERT INTO public.roster_assignments (
          roster_id, employee_id, duty_date, shift_code, is_locked,
          is_double_duty, secondary_shift_code, source, night_sequence_position
        ) VALUES ${placeholders.join(',')}`,
        values
      );
    }
  }

  private async upsertBalancesTx(db: PGlite, balances: DutyBalanceLedger[]): Promise<void> {
    for (const b of balances) {
      await db.query(
        `INSERT INTO public.duty_balance_ledgers (
          employee_id, year, month, fridays_count, holidays_count,
          monthly_do_entitlement, actual_monthly_do, monthly_do_carry_forward,
          night_duty_standard, night_duty_actual, next_month_night_adjustment,
          morning_duty_count, evening_duty_count, general_duty_count
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (employee_id, year, month) DO UPDATE SET
          fridays_count=EXCLUDED.fridays_count,
          holidays_count=EXCLUDED.holidays_count,
          monthly_do_entitlement=EXCLUDED.monthly_do_entitlement,
          actual_monthly_do=EXCLUDED.actual_monthly_do,
          monthly_do_carry_forward=EXCLUDED.monthly_do_carry_forward,
          night_duty_standard=EXCLUDED.night_duty_standard,
          night_duty_actual=EXCLUDED.night_duty_actual,
          next_month_night_adjustment=EXCLUDED.next_month_night_adjustment,
          morning_duty_count=EXCLUDED.morning_duty_count,
          evening_duty_count=EXCLUDED.evening_duty_count,
          general_duty_count=EXCLUDED.general_duty_count,
          updated_at=NOW()`,
        [
          b.employee_id,
          b.year,
          b.month,
          b.fridays_count,
          b.holidays_count,
          b.monthly_do_entitlement,
          b.actual_monthly_do,
          b.monthly_do_carry_forward,
          b.night_duty_standard,
          b.night_duty_actual,
          b.next_month_night_adjustment,
          b.morning_duty_count,
          b.evening_duty_count,
          b.general_duty_count,
        ]
      );
    }
  }

  async replaceAssignments(
    rosterId: string,
    assignments: RosterAssignment[],
    balances: DutyBalanceLedger[],
    actorEmail: string,
    actionSummary: string
  ): Promise<void> {
    const db = await getDb();
    const roster = await this.getRosterById(rosterId, true);
    if (!roster) throw new Error('Roster not found.');
    if (roster.roster_type === 'master' && roster.status !== 'draft') {
      throw new Error('Approved Master Roster is immutable (MBR Sec 12.1). Create a new revision instead.');
    }

    await db.exec('BEGIN');
    try {
      await db.query('DELETE FROM public.roster_assignments WHERE roster_id = $1', [rosterId]);
      await this.bulkInsertAssignmentsTx(db, rosterId, assignments);

      await this.upsertBalancesTx(db, balances);

      if (roster.roster_type === 'running') {
        const verRes = await db.query<{ max_ver: number | null }>(
          'SELECT MAX(version_number) as max_ver FROM public.roster_versions WHERE roster_id = $1',
          [rosterId]
        );
        const nextVer = (verRes.rows[0]?.max_ver ?? 0) + 1;
        await db.query(
          `INSERT INTO public.roster_versions (roster_id, version_number, snapshot_json, change_summary, created_by)
           VALUES ($1,$2,$3,$4,$5)`,
          [rosterId, nextVer, JSON.stringify(assignments), actionSummary, actorEmail]
        );
      }

      await db.exec('COMMIT');
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  async approveMasterRoster(
    rosterId: string,
    actorEmail: string
  ): Promise<{ approvedMaster: Roster; runningRoster: Roster }> {
    const db = await getDb();
    const draft = await this.getRosterById(rosterId, true);
    if (!draft || draft.roster_type !== 'master' || draft.status !== 'draft') {
      throw new Error('Only a Draft Master Roster can be approved.');
    }
    if (!draft.validation_summary.isValid) {
      throw new Error('Cannot approve Master Roster with unresolved validation errors.');
    }

    const assignments = await this.getAssignments(rosterId);

    await db.exec('BEGIN');
    try {
      // Supersede any previously approved master for same month
      await db.query(
        `UPDATE public.rosters SET status = 'superseded', updated_at = NOW()
         WHERE year = $1 AND month = $2 AND roster_type = 'master' AND status = 'approved'`,
        [draft.year, draft.month]
      );

      const appRes = await db.query<Record<string, unknown>>(
        `UPDATE public.rosters
         SET status = 'approved', approved_at = NOW(), approved_by = $1, updated_at = NOW()
         WHERE id = $2 RETURNING *`,
        [actorEmail, rosterId]
      );
      const approvedMaster = mapRosterRow(appRes.rows[0]);

      // Supersede older active running roster if any
      await db.query(
        `UPDATE public.rosters SET status = 'superseded', updated_at = NOW()
         WHERE year = $1 AND month = $2 AND roster_type = 'running' AND status = 'active'`,
        [draft.year, draft.month]
      );

      const revRes = await db.query<{ max_rev: number | null }>(
        `SELECT MAX(revision_number) as max_rev FROM public.rosters
         WHERE year = $1 AND month = $2 AND roster_type = 'running'`,
        [draft.year, draft.month]
      );
      const runningRev = (revRes.rows[0]?.max_rev ?? 0) + 1;

      const runRes = await db.query<Record<string, unknown>>(
        `INSERT INTO public.rosters (
          year, month, roster_type, status, revision_number, parent_master_id,
          morning_staffing, evening_staffing, night_staffing_selected,
          night_formula_n, eligible_night_count, validation_summary, approved_at, approved_by, created_by
        ) VALUES ($1,$2,'running','active',$3,$4,$5,$6,$7,$8,$9,$10,NOW(),$11,$11) RETURNING *`,
        [
          approvedMaster.year,
          approvedMaster.month,
          runningRev,
          approvedMaster.id,
          approvedMaster.morning_staffing,
          approvedMaster.evening_staffing,
          approvedMaster.night_staffing_selected,
          approvedMaster.night_formula_n,
          approvedMaster.eligible_night_count,
          JSON.stringify(approvedMaster.validation_summary),
          actorEmail,
        ]
      );
      const runningRoster = mapRosterRow(runRes.rows[0]);
      await this.bulkInsertAssignmentsTx(db, runningRoster.id, assignments);

      await db.query(
        `INSERT INTO public.roster_versions (roster_id, version_number, snapshot_json, change_summary, created_by)
         VALUES ($1, 1, $2, $3, $4)`,
        [
          runningRoster.id,
          JSON.stringify(assignments),
          `Initial Running Roster created from Approved Master Rev ${approvedMaster.revision_number}`,
          actorEmail,
        ]
      );

      await db.exec('COMMIT');

      await this.addAuditLog({
        actor_id: actorEmail,
        actor_role: 'admin',
        action: 'APPROVE_MASTER_ROSTER',
        entity_type: 'rosters',
        entity_id: approvedMaster.id,
        previous_value: { status: 'draft' },
        new_value: { status: 'approved', runningRosterId: runningRoster.id },
        reason: `Approved Master Rev ${approvedMaster.revision_number} and initialized Running Roster`,
      });

      return { approvedMaster, runningRoster };
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  async createMasterRevision(year: number, month: number, actorEmail: string): Promise<Roster> {
    const db = await getDb();
    const currentApproved = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.rosters
       WHERE year = $1 AND month = $2 AND roster_type = 'master' AND status = 'approved'
       ORDER BY revision_number DESC LIMIT 1`,
      [year, month]
    );
    if (currentApproved.rows.length === 0) {
      throw new Error('No approved Master Roster found to revise.');
    }
    const baseMaster = mapRosterRow(currentApproved.rows[0]);
    const assignments = await this.getAssignments(baseMaster.id);

    const existingDraft = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.rosters
       WHERE year = $1 AND month = $2 AND roster_type = 'master' AND status = 'draft'`,
      [year, month]
    );
    if (existingDraft.rows.length > 0) {
      return mapRosterRow(existingDraft.rows[0]);
    }

    const revRes = await db.query<{ max_rev: number | null }>(
      `SELECT MAX(revision_number) as max_rev FROM public.rosters
       WHERE year = $1 AND month = $2 AND roster_type = 'master'`,
      [year, month]
    );
    const nextRev = (revRes.rows[0]?.max_rev ?? 1) + 1;

    await db.exec('BEGIN');
    try {
      const ins = await db.query<Record<string, unknown>>(
        `INSERT INTO public.rosters (
          year, month, roster_type, status, revision_number, parent_master_id,
          morning_staffing, evening_staffing, night_staffing_selected,
          night_formula_n, eligible_night_count, validation_summary, created_by
        ) VALUES ($1,$2,'master','draft',$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          year,
          month,
          nextRev,
          baseMaster.id,
          baseMaster.morning_staffing,
          baseMaster.evening_staffing,
          baseMaster.night_staffing_selected,
          baseMaster.night_formula_n,
          baseMaster.eligible_night_count,
          JSON.stringify(baseMaster.validation_summary),
          actorEmail,
        ]
      );
      const newDraft = mapRosterRow(ins.rows[0]);
      await this.bulkInsertAssignmentsTx(db, newDraft.id, assignments);

      await db.exec('COMMIT');

      await this.addAuditLog({
        actor_id: actorEmail,
        actor_role: 'admin',
        action: 'CREATE_MASTER_REVISION',
        entity_type: 'rosters',
        entity_id: newDraft.id,
        previous_value: { baseMasterId: baseMaster.id, rev: baseMaster.revision_number },
        new_value: { revision: newDraft.revision_number },
        reason: `Created new Master Roster revision ${newDraft.revision_number}`,
      });

      return newDraft;
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  async listChangeHistory(rosterId: string): Promise<ChangeHistoryItem[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.duty_change_history WHERE roster_id = $1 ORDER BY changed_at DESC',
      [rosterId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      duty_date: normalizeDate(r.duty_date),
      employee_id: String(r.employee_id),
      replacement_employee_id: r.replacement_employee_id
        ? String(r.replacement_employee_id)
        : null,
      change_type: String(r.change_type),
      original_shift: String(r.original_shift),
      updated_shift: String(r.updated_shift),
      is_same_day_emergency: Boolean(r.is_same_day_emergency),
      reason: String(r.reason),
      changed_by: String(r.changed_by),
      changed_at: normalizeTimestamp(r.changed_at),
    }));
  }

  async recordChangeHistory(
    entry: Omit<ChangeHistoryItem, 'id' | 'changed_at'> & { roster_id?: string }
  ): Promise<ChangeHistoryItem> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      `INSERT INTO public.duty_change_history (
        roster_id, duty_date, change_type, employee_id, replacement_employee_id,
        original_shift, updated_shift, is_same_day_emergency, reason, changed_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        entry.roster_id,
        entry.duty_date,
        entry.change_type,
        entry.employee_id,
        entry.replacement_employee_id,
        entry.original_shift,
        entry.updated_shift,
        entry.is_same_day_emergency,
        entry.reason,
        entry.changed_by,
      ]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      duty_date: normalizeDate(r.duty_date),
      employee_id: String(r.employee_id),
      replacement_employee_id: r.replacement_employee_id
        ? String(r.replacement_employee_id)
        : null,
      change_type: String(r.change_type),
      original_shift: String(r.original_shift),
      updated_shift: String(r.updated_shift),
      is_same_day_emergency: Boolean(r.is_same_day_emergency),
      reason: String(r.reason),
      changed_by: String(r.changed_by),
      changed_at: normalizeTimestamp(r.changed_at),
    };
  }

  async listRosterVersions(rosterId: string): Promise<RosterVersionItem[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.roster_versions WHERE roster_id = $1 ORDER BY version_number DESC',
      [rosterId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      roster_id: String(r.roster_id),
      version_number: Number(r.version_number),
      snapshot_json: r.snapshot_json,
      change_summary: String(r.change_summary),
      created_by: String(r.created_by),
      created_at: normalizeTimestamp(r.created_at),
    }));
  }

  async listBalances(year: number, month: number): Promise<DutyBalanceLedger[]> {
    const db = await getDb();
    const res = await db.query<DutyBalanceLedger>(
      'SELECT * FROM public.duty_balance_ledgers WHERE year = $1 AND month = $2',
      [year, month]
    );
    return res.rows;
  }

  async listReservedDoLedger(employeeId?: string): Promise<PersonalReservedDoEntry[]> {
    const db = await getDb();
    const res = employeeId
      ? await db.query<Record<string, unknown>>(
          'SELECT * FROM public.personal_reserved_do_ledger WHERE employee_id = $1 ORDER BY created_at DESC',
          [employeeId]
        )
      : await db.query<Record<string, unknown>>(
          'SELECT * FROM public.personal_reserved_do_ledger ORDER BY created_at DESC LIMIT 200'
        );
    return res.rows.map((r) => ({
      id: String(r.id),
      employee_id: String(r.employee_id),
      delta: Number(r.delta),
      balance_after: Number(r.balance_after),
      entry_type: r.entry_type as PersonalReservedDoEntry['entry_type'],
      reason: String(r.reason),
      recorded_by: String(r.recorded_by),
      created_at: normalizeTimestamp(r.created_at),
    }));
  }

  async adjustPersonalReservedDo(params: {
    employeeId: string;
    delta: number;
    entryType: 'manual_credit' | 'manual_debit' | 'adjustment';
    reason: string;
    actorEmail: string;
  }): Promise<PersonalReservedDoEntry> {
    const db = await getDb();
    await db.exec('BEGIN');
    try {
      const empRes = await db.query<Employee>('SELECT * FROM public.employees WHERE id = $1', [
        params.employeeId,
      ]);
      const emp = empRes.rows[0];
      if (!emp) throw new Error('Employee not found.');

      const newBalance = emp.personal_reserved_do_balance + params.delta;
      await db.query(
        'UPDATE public.employees SET personal_reserved_do_balance = $1, updated_at = NOW() WHERE id = $2',
        [newBalance, params.employeeId]
      );
      const ins = await db.query<Record<string, unknown>>(
        `INSERT INTO public.personal_reserved_do_ledger (
          employee_id, delta, balance_after, entry_type, reason, recorded_by
        ) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [
          params.employeeId,
          params.delta,
          newBalance,
          params.entryType,
          params.reason,
          params.actorEmail,
        ]
      );
      await db.exec('COMMIT');

      await this.addAuditLog({
        actor_id: params.actorEmail,
        actor_role: 'admin',
        action: 'ADJUST_PERSONAL_RESERVED_DO',
        entity_type: 'personal_reserved_do_ledger',
        entity_id: String(ins.rows[0].id),
        previous_value: { balance: emp.personal_reserved_do_balance },
        new_value: { balance: newBalance, delta: params.delta },
        reason: params.reason,
      });

      const r = ins.rows[0];
      return {
        id: String(r.id),
        employee_id: String(r.employee_id),
        delta: Number(r.delta),
        balance_after: Number(r.balance_after),
        entry_type: r.entry_type as PersonalReservedDoEntry['entry_type'],
        reason: String(r.reason),
        recorded_by: String(r.recorded_by),
        created_at: normalizeTimestamp(r.created_at),
      };
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  async listAuditLogs(limit = 100): Promise<AuditLogItem[]> {
    const db = await getDb();
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      actor_id: String(r.actor_id),
      actor_role: String(r.actor_role),
      action: String(r.action),
      entity_type: String(r.entity_type),
      entity_id: String(r.entity_id),
      previous_value: r.previous_value,
      new_value: r.new_value,
      reason: String(r.reason ?? ''),
      created_at: normalizeTimestamp(r.created_at),
    }));
  }

  async addAuditLog(entry: Omit<AuditLogItem, 'id' | 'created_at'>): Promise<void> {
    const db = await getDb();
    await db.query(
      `INSERT INTO public.audit_logs (
        actor_id, actor_role, action, entity_type, entity_id,
        previous_value, new_value, reason
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        entry.actor_id,
        entry.actor_role,
        entry.action,
        entry.entity_type,
        entry.entity_id,
        entry.previous_value ? JSON.stringify(entry.previous_value) : null,
        entry.new_value ? JSON.stringify(entry.new_value) : null,
        entry.reason,
      ]
    );
  }

  async exportFullBackup(): Promise<BackupBundle> {
    const db = await getDb();
    const settings = await this.getSettings();
    const employees = await this.listAdminEmployees();
    const holidays = await this.listHolidays();
    const leaveRecords = await this.listLeaveRecords();
    const rosters = await this.listRosters(undefined, undefined, true);
    const assignRes = await db.query<Record<string, unknown>>('SELECT * FROM public.roster_assignments');
    const balRes = await db.query<DutyBalanceLedger>('SELECT * FROM public.duty_balance_ledgers');
    const reservedDoLedger = await this.listReservedDoLedger();
    const histRes = await db.query<Record<string, unknown>>('SELECT * FROM public.duty_change_history ORDER BY changed_at DESC');
    const auditLogs = await this.listAuditLogs(500);

    return {
      exportedAt: new Date().toISOString(),
      version: '1.0',
      organizationSettings: settings,
      employees,
      holidays,
      leaveRecords,
      rosters,
      assignments: assignRes.rows.map((r) => ({
        id: String(r.id),
        roster_id: String(r.roster_id),
        employee_id: String(r.employee_id),
        duty_date: normalizeDate(r.duty_date),
        shift_code: r.shift_code as RosterAssignment['shift_code'],
        is_locked: Boolean(r.is_locked),
        is_double_duty: Boolean(r.is_double_duty),
        secondary_shift_code: r.secondary_shift_code as 'M' | 'E' | null,
        source: r.source as RosterAssignment['source'],
        night_sequence_position:
          r.night_sequence_position !== null ? Number(r.night_sequence_position) : null,
      })),
      balances: balRes.rows,
      reservedDoLedger,
      changeHistory: histRes.rows.map((r) => ({
        id: String(r.id),
        duty_date: normalizeDate(r.duty_date),
        employee_id: String(r.employee_id),
        replacement_employee_id: r.replacement_employee_id
          ? String(r.replacement_employee_id)
          : null,
        change_type: String(r.change_type),
        original_shift: String(r.original_shift),
        updated_shift: String(r.updated_shift),
        is_same_day_emergency: Boolean(r.is_same_day_emergency),
        reason: String(r.reason),
        changed_by: String(r.changed_by),
        changed_at: normalizeTimestamp(r.changed_at),
      })),
      auditLogs,
    };
  }
}
